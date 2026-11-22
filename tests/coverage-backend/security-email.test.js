// Security: outbound email relays and the inbound reply webhook.
//
// Functions covered: sendEmail, queueEmail (+ shared/emailQueue.ts submit path),
//   notifyApprovalDecision, resendInboundWebhook.
// Findings: S5 (anonymous sendEmail is already in tests/harness/findings-backend.test.js),
//   S10, S17, S19, S20, S26.
//
// Plain English: who can make the system send email, what address it goes to,
// what it says, how the Undo-Send queue delivers (or does not deliver) a message,
// and whether forged inbound-email events are accepted. Synthetic data only.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setup, staff, useHarness, recipients } from './_helpers.js';

useHarness();
afterEach(() => vi.useRealTimers());

const KEY = { RESEND_API_KEY: 're_test_key' };
const armed = { SecuritySettings: [{ setting_key: 'emergency_kill_switch', setting_value: JSON.stringify({ armed: true }) }] };
const b64 = (s) => Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

describe('sendEmail', () => {
  it('sends to normalised recipients, CCs the sender, threads replies to the sender and logs success', async () => {
    const { env, fn } = await setup('sendEmail', { user: staff.rep(), secrets: KEY });
    const res = await fn.call({
      to: [' Customer@Example.TEST ', 'second@example.test'],
      cc: 'customer@example.test',
      subject: 'Your quote',
      body: 'Line one\nLine two',
      from_name: 'Test Rep',
      sent_by_email: 'Rep@Example.test',
    });
    expect(res.json).toEqual({ success: true });
    const [mail] = env.emails();
    expect(mail.to).toEqual(['customer@example.test', 'second@example.test']);
    // A CC that duplicates a "to" is dropped; the sender is CC'd instead.
    expect(mail.cc).toEqual(['rep@example.test']);
    expect(mail.raw.from).toBe('Test Rep <noreply@tricoast-os.com>');
    expect(mail.raw.reply_to).toBe(`reply+g.${b64('rep@example.test')}@inbound.tricoast-os.com`);
    expect(mail.body).toBe('Line one<br/>Line two');
    expect(env.records('EmailLog')).toEqual([expect.objectContaining({
      recipients: 'customer@example.test, second@example.test', subject: 'Your quote', sent_by_email: 'rep@example.test', status: 'success',
    })]);
  });

  it('defaults the from-name and leaves reply_to out when no sender is given', async () => {
    const { env, fn } = await setup('sendEmail', { user: staff.rep(), secrets: KEY });
    await fn.call({ to: 'c@example.test', subject: 'S', body: 'B' });
    const [mail] = env.emails();
    expect(mail.raw.from).toBe('Tri Coast OS <noreply@tricoast-os.com>');
    expect(mail.raw).not.toHaveProperty('reply_to');
    expect(mail.cc).toBeUndefined();
    expect(env.records('EmailLog')[0].sent_by_email).toBe('system');
  });

  it('appends the sender\'s saved signature and branded image, unless the body already contains it', async () => {
    const data = { EmailSignature: [{ user_email: 'rep@example.test', email: 'rep@example.test', signature_html: '<p>SIG-BLOCK</p>' }] };
    const users = [];
    const { env, fn } = await setup('sendEmail', { user: staff.rep({ signature_image_url: 'https://fake-files.test/qr.png' }), users, data, secrets: KEY });
    await fn.call({ to: 'c@example.test', subject: 'S', body: 'Hello', sent_by_email: 'rep@example.test' });
    expect(env.emails()[0].body).toContain('<p>SIG-BLOCK</p>');
    expect(env.emails()[0].body).toContain('https://fake-files.test/qr.png');
    await fn.call({ to: 'c@example.test', subject: 'S2', body: 'Hello\n-- rep@example.test', sent_by_email: 'rep@example.test' });
    expect(env.emails()[1].body).not.toContain('SIG-BLOCK');
    expect(env.emails()[1].body).not.toContain('qr.png');
  });

  it('prefers a signature stored as a file (signature_html_url) over the legacy field', async () => {
    const data = { EmailSignature: [{ user_email: 'rep@example.test', signature_html_url: 'https://fake-files.test/sig.html', signature_html: '<p>OLD</p>' }] };
    const { env, fn } = await setup('sendEmail', {
      user: staff.rep(), data, secrets: KEY,
      fetch: [{ match: 'https://fake-files.test/sig.html', respond: () => ({ body: '<p>NEW-SIG</p>', headers: { 'content-type': 'text/html' } }) }],
    });
    await fn.call({ to: 'c@example.test', subject: 'S', body: 'B', sent_by_email: 'rep@example.test' });
    expect(env.emails()[0].body).toContain('<p>NEW-SIG</p>');
    expect(env.emails()[0].body).not.toContain('OLD');
  });

  it('inline base64 attachments are passed through; URL attachments are downloaded and base64-encoded', async () => {
    const { env, fn } = await setup('sendEmail', {
      user: staff.rep(), secrets: KEY,
      fetch: [{ match: 'https://fake-files.test/contract.pdf', respond: () => ({ body: '%PDF-1', headers: { 'content-type': 'application/pdf' } }) }],
    });
    await fn.call({ to: 'c@example.test', subject: 'A', body: 'B', attachment_base64: 'QUJD', attachment_name: 'a.pdf', attachment_url: 'https://fake-files.test/contract.pdf' });
    expect(env.emails()[0].raw.attachments).toEqual([{ filename: 'a.pdf', content: 'QUJD' }]);
    expect(env.fetchCalls('https://fake-files.test/contract.pdf')).toEqual([]);
    await fn.call({ to: 'c@example.test', subject: 'A2', body: 'B', attachment_url: 'https://fake-files.test/contract.pdf', attachment_name: 'c.pdf' });
    expect(env.emails()[1].raw.attachments).toEqual([{ filename: 'c.pdf', content: Buffer.from('%PDF-1').toString('base64') }]);
  });

  it('refuses when the kill switch is armed (423) and sends nothing', async () => {
    const { env, fn } = await setup('sendEmail', { user: staff.rep(), secrets: KEY, data: armed });
    const res = await fn.call({ to: 'c@example.test', subject: 'S', body: 'B' });
    expect(res.status).toBe(423);
    expect(res.json.kill_switch).toBe(true);
    expect(env.fetchCalls()).toEqual([]);
    expect(env.records('EmailLog')).toEqual([]);
  });

  it('400 when to/subject/body is missing; 500 when the Resend key is not configured', async () => {
    const { env, fn } = await setup('sendEmail', { user: staff.rep(), secrets: KEY });
    expect((await fn.call({ to: 'c@example.test', subject: 'S' })).status).toBe(400);
    const noKey = await setup('sendEmail', { user: staff.rep() });
    const res = await noKey.fn.call({ to: 'c@example.test', subject: 'S', body: 'B' });
    expect(res.status).toBe(500);
    expect(res.json.error).toMatch(/RESEND_API_KEY/);
    expect(env.emails()).toEqual([]);
    expect(noKey.env.emails()).toEqual([]);
  });
});

describe('queueEmail (Undo Send queue)', () => {
  const jobReply = { kind: 'job_reply', quote_id: 'abcdefabcdefabcdefabcdef', quote_number: 'TC-5001', customer_name: 'Test Customer', to: 'Customer@Example.test', subject: 'Install date', body: 'Hi\nSee you Monday' };

  it('refuses anonymous (401) and roles outside the allow-list (sales rep, subcontractor: 403)', async () => {
    const { env, fn } = await setup('queueEmail', { user: staff.rep(), secrets: KEY });
    expect((await fn.call(jobReply, { anonymous: true })).status).toBe(401);
    expect((await fn.call(jobReply)).status).toBe(403);
    env.addUser(staff.subcontractor());
    expect((await fn.call(jobReply, { user: staff.subcontractor() })).status).toBe(403);
    expect(env.writes()).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S19: a logged-in user with an empty role is refused (no email queued)', async () => {
    const { env, fn } = await setup('queueEmail', { user: { id: 'u-norole', email: 'norole@example.test', role: '' }, secrets: KEY });
    const res = await fn.call(jobReply, { awaitBackground: false });
    expect(res.status).toBe(403);
    expect(env.records('ScheduledEmail')).toEqual([]);
  });

  it('400 for an unsupported kind or missing job-reply fields; 423 when the kill switch is armed', async () => {
    const { env, fn } = await setup('queueEmail', { user: staff.scheduling(), secrets: KEY });
    expect((await fn.call({ ...jobReply, kind: 'sms' })).status).toBe(400);
    expect((await fn.call({ ...jobReply, subject: '' })).status).toBe(400);
    expect((await fn.call({ ...jobReply, to: '  ' })).status).toBe(400);
    expect(env.records('ScheduledEmail')).toEqual([]);
    const k = await setup('queueEmail', { user: staff.scheduling(), secrets: KEY, data: armed });
    expect((await k.fn.call(jobReply)).status).toBe(423);
    expect(k.env.records('ScheduledEmail')).toEqual([]);
  });

  it('stores a pending email with a clamped undo window and a linked Pending log row; nothing sent yet', async () => {
    const { env, fn } = await setup('queueEmail', {
      user: staff.scheduling(), secrets: KEY,
      data: { AppSettings: [{ key: 'email_undo_delay_seconds', value: '5' }] },
    });
    const res = await fn.call(jobReply, { awaitBackground: false });
    expect(res.json).toMatchObject({ success: true, status: 'pending', delay_seconds: 30 });
    const [rec] = env.records('ScheduledEmail');
    expect(rec).toMatchObject({
      kind: 'job_reply', status: 'pending', to_emails: 'customer@example.test', cc_emails: 'scheduling@example.test',
      from_name: 'Test Scheduler', quote_id: jobReply.quote_id, html: 'Hi<br/>See you Monday', sent_by_email: 'scheduling@example.test',
      // Sender-encoded form would exceed the 64-char local-part limit, so only the quote id is kept.
      reply_to: `reply+quote.${jobReply.quote_id}@inbound.tricoast-os.com`,
      email_log_id: res.json.email_log_id,
    });
    expect(Date.parse(rec.scheduled_for) - Date.now()).toBeGreaterThan(25_000);
    expect(env.records('EmailLog')).toEqual([expect.objectContaining({ id: res.json.email_log_id, status: 'pending', scheduled_email_id: rec.id, quote_number: 'TC-5001' })]);
    expect(env.emails()).toEqual([]);
  });

  it('after the window closes the background worker submits it once and marks queue + log as sent', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const { env, fn } = await setup('queueEmail', { user: staff.scheduling(), secrets: KEY });
    const res = await fn.call(jobReply, { awaitBackground: false });
    expect(env.emails()).toEqual([]);
    await vi.advanceTimersByTimeAsync(46_000);
    await env.flush();
    expect(recipients(env)).toEqual(['customer@example.test']);
    expect(env.emails()[0]).toMatchObject({ subject: 'Install date', cc: ['scheduling@example.test'] });
    const [rec] = env.records('ScheduledEmail');
    expect(rec).toMatchObject({ status: 'sent', resend_email_id: 'fake-email-id' });
    expect(rec.audit_events.map((e) => e.action)).toEqual(['queued', 'submitted']);
    expect(env.records('EmailLog').find((l) => l.id === res.json.email_log_id)).toMatchObject({ status: 'sent', resend_email_id: 'fake-email-id' });
  });

  it('a cancellation that lands inside the window means nothing is ever sent', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const { env, fn } = await setup('queueEmail', { user: staff.scheduling(), secrets: KEY });
    const res = await fn.call(jobReply, { awaitBackground: false });
    await env.store.patch('ScheduledEmail', res.json.id, { status: 'cancelled' });
    await vi.advanceTimersByTimeAsync(61_000);
    await env.flush();
    expect(env.emails()).toEqual([]);
    expect(env.records('ScheduledEmail')[0].status).toBe('cancelled');
  });

  it('if the kill switch is armed during the window, the queued email is failed, not sent', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const { env, fn } = await setup('queueEmail', { user: staff.scheduling(), secrets: KEY });
    await fn.call(jobReply, { awaitBackground: false });
    await env.store.insert('SecuritySettings', armed.SecuritySettings[0]);
    await vi.advanceTimersByTimeAsync(61_000);
    await env.flush();
    expect(env.emails()).toEqual([]);
    expect(env.records('ScheduledEmail')[0]).toMatchObject({ status: 'failed', attempt_count: 1 });
    expect(env.records('EmailLog')[0]).toMatchObject({ status: 'failed' });
  });

  it('a Resend rejection reopens the window for a retry instead of marking it sent', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const { env, fn } = await setup('queueEmail', { user: staff.scheduling(), secrets: KEY });
    env.onFetch('https://api.resend.com/emails', () => ({ status: 422, json: { message: 'invalid to' } }));
    await fn.call(jobReply, { awaitBackground: false });
    await vi.advanceTimersByTimeAsync(61_000);
    await env.flush();
    expect(env.records('ScheduledEmail')[0]).toMatchObject({ status: 'pending', attempt_count: 1 });
    expect(env.records('ScheduledEmail')[0].error).toMatch(/Resend rejected/);
  });

  it('raw kind: requires recipients and subject, keeps at most 5 attachments', async () => {
    const { env, fn } = await setup('queueEmail', { user: staff.finance(), secrets: KEY });
    expect((await fn.call({ kind: 'raw', subject: 'S' }, { awaitBackground: false })).status).toBe(400);
    expect((await fn.call({ kind: 'raw', to: 'v@example.test' }, { awaitBackground: false })).status).toBe(400);
    const attachments = Array.from({ length: 7 }, (_, i) => ({ filename: `f${i}.pdf`, url: `https://fake-files.test/f${i}.pdf` }));
    await fn.call({ kind: 'raw', recipients: ['V@example.test'], cc: ['acct@example.test'], subject: 'PO', html: '<b>PO</b>', attachments, log_type: 'po' }, { awaitBackground: false });
    const [rec] = env.records('ScheduledEmail');
    expect(rec).toMatchObject({ to_emails: 'v@example.test', cc_emails: 'acct@example.test', html: '<b>PO</b>', from_name: 'Test Finance' });
    expect(rec.attachments).toHaveLength(5);
    expect(env.records('EmailLog')[0].type).toBe('po');
  });

  // Review S19: the "raw" kind lets the caller choose the display name and reply-to.
  it('S19: raw kind sends under any caller-chosen from-name and reply-to address', async () => {
    const { env, fn } = await setup('queueEmail', { user: staff.finance(), secrets: KEY });
    await fn.call({ kind: 'raw', to: 'c@example.test', subject: 'Deposit failed', body: 'x', from_name: 'Tri Coast Billing', reply_to: 'billing@attacker.example' }, { awaitBackground: false });
    expect(env.records('ScheduledEmail')[0]).toMatchObject({ from_name: 'Tri Coast Billing', reply_to: 'billing@attacker.example' });
  });
});

describe('notifyApprovalDecision', () => {
  const approved = { requester_email: 'rep@example.test', decision: 'Approved', item_type: 'Quote', item_label: 'TC-6001', reviewed_by: 'Test Admin', notes: 'Looks good', link_url: 'https://tricoast-os.base44.app/quote/1' };

  it('approved: emails only the requester with the approval subject and creates an unread notification', async () => {
    const { env, fn } = await setup('notifyApprovalDecision', { user: staff.admin() });
    const res = await fn.call(approved);
    expect(res.json).toEqual({ success: true, notified: 1 });
    const [mail] = env.emails();
    expect(mail.to).toEqual(['rep@example.test']);
    expect(mail.subject).toBe('✅ Quote Approved — TC-6001');
    expect(mail.body).toContain('Approval Granted');
    expect(mail.body).toContain('your quote has been approved');
    expect(mail.body).toContain('Looks good');
    expect(mail.body).toContain('href="https://tricoast-os.base44.app/quote/1"');
    expect(env.records('Notification')).toEqual([expect.objectContaining({
      user_email: 'rep@example.test', type: 'approval_approved', read: false, message: 'Quote TC-6001 approved by Test Admin.',
    })]);
  });

  it('rejected: red "Rejected" email; with a customer name the subject says "Update"', async () => {
    const { env, fn } = await setup('notifyApprovalDecision', { user: staff.admin() });
    await fn.call({ requester_email: 'po@example.test', decision: 'rejected', item_type: 'Purchase Order', item_label: 'PO-7' });
    await fn.call({ requester_email: 'rep@example.test', decision: 'rejected', item_type: 'Custom Line Item', item_label: 'Niche', customer_name: 'Test Customer' });
    const [a, b] = env.emails();
    expect(a.subject).toBe('❌ Purchase Order Rejected — PO-7');
    expect(a.body).toContain('Approval Rejected');
    expect(b.subject).toBe('❌ Custom Line Item Update — Niche');
    expect(b.body).toContain('Test Customer');
    expect(env.records('Notification').map((n) => [n.type, n.message])).toEqual([
      ['approval_rejected', 'Purchase Order PO-7 rejected.'],
      ['approval_rejected', 'Custom Line Item Niche (Test Customer) rejected.'],
    ]);
  });

  it('no requester email: nothing sent, nothing written', async () => {
    const { env, fn } = await setup('notifyApprovalDecision', { user: staff.admin() });
    expect((await fn.call({ decision: 'approved', item_type: 'Quote' })).json).toMatchObject({ notified: 0 });
    expect(env.emails()).toEqual([]);
    expect(env.writes()).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S10: an anonymous caller cannot send a branded "approved" email to any address', async () => {
    const { env, fn } = await setup('notifyApprovalDecision');
    const res = await fn.call({ ...approved, requester_email: 'victim@example.test', link_url: 'https://phish.example' }, { anonymous: true });
    expect([401, 403]).toContain(res.status);
    expect(env.emails()).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S20: notes are HTML-escaped in the email body', async () => {
    const { env, fn } = await setup('notifyApprovalDecision', { user: staff.admin() });
    await fn.call({ ...approved, notes: '<img src=x onerror=alert(1)>' });
    expect(env.emails()[0].body).not.toContain('<img src=x onerror=alert(1)>');
  });
});

describe('resendInboundWebhook', () => {
  const received = { type: 'email.received', data: { from: 'customer@example.test', to: ['reply+quote.abc@inbound.tricoast-os.com', 'cc@example.test'], subject: 'Re: quote', message_id: '<m1@example.test>' } };

  it('logs an inbound reply with recipient, sender, subject and message id', async () => {
    const { env, fn } = await setup('resendInboundWebhook');
    const res = await fn.call(received, { anonymous: true });
    expect(res.json).toEqual({ ok: true });
    expect(env.records('EmailLog')).toEqual([expect.objectContaining({
      recipient_email: 'reply+quote.abc@inbound.tricoast-os.com',
      recipients: 'reply+quote.abc@inbound.tricoast-os.com, cc@example.test',
      sent_by_email: 'customer@example.test', subject: 'Re: quote', status: 'success',
    })]);
    expect(env.records('EmailLog')[0].details).toContain('<m1@example.test>');
  });

  it('a single "to" string and missing subject are handled', async () => {
    const { env, fn } = await setup('resendInboundWebhook');
    await fn.call({ type: 'email.received', data: { from: 'a@example.test', to: 'x@inbound.tricoast-os.com' } }, { anonymous: true });
    expect(env.records('EmailLog')[0]).toMatchObject({ recipient_email: 'x@inbound.tricoast-os.com', recipients: 'x@inbound.tricoast-os.com', subject: '(no subject)' });
  });

  it('ignores other event types and non-POST requests', async () => {
    const { env, fn } = await setup('resendInboundWebhook');
    expect((await fn.call({ type: 'email.sent', data: {} }, { anonymous: true })).json).toEqual({ ok: true, skipped: true });
    expect((await fn.call(undefined, { anonymous: true, method: 'GET' })).status).toBe(405);
    expect(env.writes()).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S26: an unsigned (forged) inbound event is refused and nothing is logged', async () => {
    const { env, fn } = await setup('resendInboundWebhook');
    const res = await fn.call(received, { anonymous: true });
    expect(res.status).toBe(401);
    expect(env.records('EmailLog')).toEqual([]);
  });
});
