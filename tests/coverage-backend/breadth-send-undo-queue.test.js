// Functions covered: sendQuoteEmail, sendScopePDF, sendContractPDF, sendPOEmail,
//   cancelQueuedEmail, submitQueuedEmailNow, processQueuedEmails, resendEmailStatusWebhook
// Findings referenced: S17 (kill switch), A2 (scheduled runs need a user), NEW-send-1, NEW-send-2
//
// Plain English: every customer/vendor/contractor email (quote, scope of work,
// contract, purchase order) is first parked in an "Undo Send" queue
// (ScheduledEmail) for 30-60 seconds. These tests drive the real queue end to end
// with fake timers: they check what is parked (recipients, CC, subject), that
// nothing leaves before the window closes, that the email that finally goes to
// Resend has the right recipients/attachments, that the job is only stamped
// "sent" after the email really left, that Undo stops everything, and that the
// delivery webhook moves the queue row to Delivered/Failed.
//
// Harness notes (worked around in this file, no harness edits):
//   * The queue waits with setTimeout; tests use vi fake timers for setTimeout
//     and Date and advance past the window (closeUndoWindow below).
//   * Core.UploadPrivateFile / CreateFileSignedUrl keep no content in the fake,
//     so a tiny in-file "private file store" makes the scope replay read back
//     the HTML it stored.
// Synthetic data only.
import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeBase44, loadFunction, staff, useHarness } from './_helpers.js';

useHarness();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(new Date('2026-06-01T15:00:00.000Z'));
});
afterEach(() => vi.useRealTimers());

const SECRETS = { RESEND_API_KEY: 're_test_key', DOCRAPTOR_API_KEY: 'dr_test_key' };

/** Let the Undo Send window close and the queue's background hand-over finish. */
async function closeUndoWindow(env, ms = 61_000) {
  const pending = env.background.splice(0);
  await vi.advanceTimersByTimeAsync(ms);
  await Promise.all(pending);
}

/** Private-file store so a deferred replay can read back what the first call uploaded. */
function privateFiles() {
  const files = new Map();
  return {
    UploadPrivateFile: async ({ file }) => {
      const uri = `private://fake/${files.size + 1}`;
      files.set(uri, await file.text());
      return { file_uri: uri };
    },
    CreateFileSignedUrl: ({ file_uri }) => ({ signed_url: `https://fake-files.test/signed/${encodeURIComponent(file_uri)}` }),
    respond: (req) => ({ body: files.get(decodeURIComponent(req.url.split('/signed/')[1])) || '' }),
  };
}

const resendEmails = (env) => env.emails().filter((e) => e.via === 'resend');
const killSwitchRow = { setting_key: 'emergency_kill_switch', setting_value: JSON.stringify({ armed: true }) };

// ---------------------------------------------------------------- sendScopePDF
describe('sendScopePDF (scope of work to a trade, behind Undo Send)', () => {
  const quote = {
    id: 'q-scope', quote_number: 'TC-5001', customer_name: 'Pat Example',
    customer_address: '1 Test Street', customer_city: 'Testville', customer_postal_code: 'A1A 1A1',
  };
  const build = async (extra = {}) => {
    const pf = privateFiles();
    const env = createFakeBase44({
      user: staff.scheduling(),
      secrets: SECRETS,
      data: { Quote: [quote], ...(extra.data || {}) },
      integrations: { UploadPrivateFile: pf.UploadPrivateFile, CreateFileSignedUrl: pf.CreateFileSignedUrl },
      functions: { sendScopePDF: 'real' },
    });
    env.onFetch('https://fake-files.test/signed/', pf.respond);
    const fn = await loadFunction('sendScopePDF', env);
    return { env, fn };
  };
  const body = {
    quoteId: 'q-scope',
    trade: 'Plumbing',
    toEmail: 'Plumber@Example.test; helper@example.test, not-an-email',
    ccEmails: 'office@example.test',
    htmlContent: '<h1>Plumbing scope</h1><div class="meta-value">Issued: JAN 01, 2026</div><p>Move toilet flange</p>',
    post_send: { scope: { quote_id: 'q-scope', trade: 'Plumbing', sent_to: 'plumber@example.test' } },
  };

  it('parks the scope in the queue: nothing is emailed or stamped until the window closes', async () => {
    const { env, fn } = await build();
    const res = await fn.call(body, { awaitBackground: false });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ success: true, queued: true, delay_seconds: 45 });

    const [queued] = env.records('ScheduledEmail');
    expect(queued).toMatchObject({
      status: 'pending',
      defer_function: 'sendScopePDF',
      to_emails: 'plumber@example.test, helper@example.test',
      subject: 'Plumbing Scope – TC-5001 – Example',
    });
    expect(queued.cc_emails.split(', ')).toEqual(['office@example.test', 'scheduling@example.test']);
    // The big HTML document is stored as a private file, not inside the queue row.
    expect(queued.defer_payload.htmlContent).toBeUndefined();
    expect(queued.defer_payload.scope_html_uri).toMatch(/^private:\/\//);
    expect(env.records('EmailLog')[0]).toMatchObject({ type: 'scope', status: 'pending', scheduled_email_id: queued.id });

    expect(resendEmails(env)).toEqual([]);
    expect(env.records('Quote')[0].scope_sent_trades).toBeUndefined();
  });

  it('after the window: emails both trades with the PDF built from the stored scope (stamped "Sent:") and stamps the trade', async () => {
    const { env, fn } = await build();
    await fn.call(body, { awaitBackground: false });
    await closeUndoWindow(env);

    const [mail] = resendEmails(env);
    expect(mail.to).toEqual(['plumber@example.test', 'helper@example.test']);
    expect(mail.cc).toEqual(['office@example.test', 'scheduling@example.test']);
    expect(mail.subject).toBe('Plumbing Scope – TC-5001 – Example');
    expect(mail.raw.from).toBe('Test Scheduler <noreply@tricoast-os.com>');
    expect(mail.raw.attachments.map((a) => a.filename)).toEqual(['scope-Plumbing-TC-5001.pdf']);
    expect(mail.body).toContain('1 Test Street, Testville, A1A 1A1');

    const [pdfReq] = env.fetchCalls('https://docraptor.com/docs');
    expect(pdfReq.json.user_credentials).toBe('dr_test_key');
    expect(pdfReq.json.doc.document_content).toContain('Move toilet flange');
    expect(pdfReq.json.doc.document_content).toMatch(/<div class="meta-value">Sent: [^<]+<\/div>/);
    expect(pdfReq.json.doc.document_content).not.toContain('Issued:');

    const q = env.records('Quote')[0];
    expect(q.scope_sent_trades).toEqual(['Plumbing']);
    expect(q.scope_sent_versions.Plumbing[0]).toMatchObject({ sent_to: 'plumber@example.test', sent_at: expect.any(String) });
    expect(env.records('ScheduledEmail')[0]).toMatchObject({ status: 'sent', resend_email_id: 'fake-email-id' });
    expect(env.records('EmailLog')[0]).toMatchObject({ status: 'sent', resend_email_id: 'fake-email-id' });
  });

  // NEW-send-3: the replayed sender applies post_send marks (sendScopePDF/entry.ts:331)
  // and the queue applies them again (shared/emailQueue.ts submitDeferredSend,
  // "re-applying its marks is a no-op"). For scopes it is not a no-op:
  // applyPostSendMarks appends to scope_sent_versions (shared/postSendMarks.ts:52-60),
  // so every scope send is recorded twice in the job's scope history.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-send-3: one scope send records exactly one scope_sent_versions entry', async () => {
    const { env, fn } = await build();
    await fn.call(body, { awaitBackground: false });
    await closeUndoWindow(env);
    expect(env.records('Quote')[0].scope_sent_versions.Plumbing).toHaveLength(1);
  });

  // NEW-send-4: on the deferred replay the senders pass base44.asServiceRole into
  // helpers that themselves call `.asServiceRole.entities` (sendScopePDF/entry.ts:131
  // getUserSignatureHtml(db,...) with db = asServiceRole; same in sendContractPDF:132,
  // sendPOEmail:70/75). The real SDK's service-role object has no asServiceRole, so
  // the lookup throws, is swallowed, and the sender's saved email signature is
  // silently dropped from every scope, contract and PO email.
  // When fixed, change it.fails to it
  it.fails("KNOWN BUG NEW-send-4: the sender's saved email signature appears on the delivered scope email", async () => {
    const { env, fn } = await build({ data: { EmailSignature: [{ user_email: 'scheduling@example.test', signature_html: '<p>SIG-MARKER Test Scheduler</p>' }] } });
    await fn.call(body, { awaitBackground: false });
    await closeUndoWindow(env);
    expect(resendEmails(env)[0].body).toContain('SIG-MARKER');
  });

  it('attaches the quote PDF (only non-optional, non-hidden lines) and photo links when asked', async () => {
    const { env, fn } = await build({
      data: {
        ServiceLineItem: [
          { quote_id: 'q-scope', service_type: 'Plumbing', line_item_name: 'Rough-in vanity', quantity: 2 },
          { quote_id: 'q-scope', service_type: 'Plumbing', line_item_name: 'Optional bidet', is_optional: true },
          { quote_id: 'q-scope', service_type: 'Labour', line_item_name: 'Hidden margin line', is_hidden_from_subcontractor: true },
        ],
        MaterialLineItem: [{ quote_id: 'q-scope', material: 'Vanity allowance', material_allowance: 800 }],
      },
    });
    await fn.call({ ...body, attachQuotePdf: true, photoAttachments: [{ url: 'https://fake-files.test/p1.jpg', name: 'site.jpg' }, { name: 'no-url' }] }, { awaitBackground: false });
    await closeUndoWindow(env);

    const [mail] = resendEmails(env);
    expect(mail.raw.attachments.map((a) => a.filename)).toEqual(['scope-Plumbing-TC-5001.pdf', 'site.jpg', 'quote-TC-5001.pdf']);
    expect(mail.raw.attachments[1]).toEqual({ filename: 'site.jpg', path: 'https://fake-files.test/p1.jpg' });
    const quoteHtml = env.fetchCalls('https://docraptor.com/docs')[1].json.doc.document_content;
    expect(quoteHtml).toContain('Rough-in vanity (×2)');
    expect(quoteHtml).toContain('$800.00');
    expect(quoteHtml).not.toContain('Optional bidet');
    expect(quoteHtml).not.toContain('Hidden margin line');
  });

  // NEW-send-6: escapeHtml in shared/pdfEmail.ts:6 is a no-op
  // (.replace(/&/g, '&').replace(/</g, '<').replace(/>/g, '>') - the entity
  // names were lost), so every "escaped" value (customer name, address, line
  // names, descriptions) goes raw into scope/quote PDFs and emails. The same
  // no-op copy exists in shared/contractBuilders.ts, shared/qaEmail.ts,
  // shared/poOrdererAlert.ts and 6 functions (notifySiteVisit, notifyLead*, ...).
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-send-6: a customer name with markup is HTML-escaped in the scope email and quote PDF', async () => {
    const { env, fn } = await build();
    env.store.patch('Quote', 'q-scope', { customer_name: 'Pat <img src=x onerror=alert(1)> Example' });
    await fn.call({ ...body, attachQuotePdf: true }, { awaitBackground: false });
    await closeUndoWindow(env);
    expect(resendEmails(env)[0].body).not.toContain('<img src=x');
    expect(env.fetchCalls('https://docraptor.com/docs')[1].json.doc.document_content).not.toContain('<img src=x');
  });

  it('Undo (cancelQueuedEmail by the sender) stops the email and the "scope sent" stamp', async () => {
    const { env, fn } = await build();
    const queued = await fn.call(body, { awaitBackground: false });
    const cancel = await loadFunction('cancelQueuedEmail', env);
    const res = await cancel.call({ id: queued.json.id, reason: 'Wrong trade' }, { awaitBackground: false });
    expect(res.json).toMatchObject({ cancelled: true, status: 'cancelled' });
    expect(res.json.draft).toMatchObject({ to: 'plumber@example.test, helper@example.test', subject: 'Plumbing Scope – TC-5001 – Example' });
    await closeUndoWindow(env);

    expect(resendEmails(env)).toEqual([]);
    expect(env.fetchCalls('https://docraptor.com')).toEqual([]);
    expect(env.records('Quote')[0].scope_sent_trades).toBeUndefined();
    expect(env.records('ScheduledEmail')[0]).toMatchObject({ status: 'cancelled', cancelled_by: 'scheduling@example.test', cancelled_reason: 'Wrong trade' });
    expect(env.records('EmailLog')[0]).toMatchObject({ status: 'cancelled', cancelled_reason: 'Wrong trade' });
  });

  it('refuses: anonymous (401), missing fields named (400), only invalid addresses (400 + failed log), unknown quote (404), kill switch (423)', async () => {
    const { env, fn } = await build({ data: { SecuritySettings: [] } });
    expect((await fn.call(body, { anonymous: true })).status).toBe(401);

    const missing = await fn.call({ quoteId: 'q-scope' });
    expect(missing.status).toBe(400);
    expect(missing.json.error).toBe('Missing trade, recipient email, scope content (nothing was selected to send)');

    const bad = await fn.call({ ...body, toEmail: 'nobody, also-bad@' });
    expect(bad.status).toBe(400);
    expect(env.records('EmailLog')[0]).toMatchObject({ status: 'failed', type: 'scope' });

    expect((await fn.call({ ...body, quoteId: 'q-none' })).status).toBe(404);
    expect(env.records('ScheduledEmail')).toEqual([]);

    const armed = await build({ data: { SecuritySettings: [killSwitchRow] } });
    const ks = await armed.fn.call(body, { awaitBackground: false });
    expect(ks.status).toBe(423);
    expect(armed.env.records('ScheduledEmail')).toEqual([]);
  });

  it('a forged replay (__undo_submit pointing at a row whose window is still open) does not send', async () => {
    const { env, fn } = await build({
      data: {
        ScheduledEmail: [{ id: 'se-open', defer_function: 'sendScopePDF', status: 'pending', scheduled_for: '2026-06-01T15:10:00.000Z', sent_by_email: 'scheduling@example.test' }],
      },
    });
    const res = await fn.call({ ...body, __undo_submit: true, __scheduled_email_id: 'se-open' }, { anonymous: true });
    expect(res.status).toBe(401);
    expect(resendEmails(env)).toEqual([]);
  });
});

// --------------------------------------------------------------- sendQuoteEmail
describe('sendQuoteEmail (quote to customer)', () => {
  const quote = (o = {}) => ({
    id: 'q-1', quote_number: 'TC-6001', customer_name: 'Sam Sample', customer_phone: '416 555 0100',
    sales_rep_name: 'Test Rep', sales_rep_phone: '555-0199', total: 11300, status: 'Draft', ...o,
  });
  const build = async (o = {}) => {
    const env = createFakeBase44({
      user: o.user || staff.rep(),
      secrets: { ...SECRETS, ...(o.secrets || {}) },
      data: { Quote: [quote(o.quote)], QuoteView: [{ quote_id: 'q-1' }, { quote_id: 'q-other' }], ...(o.data || {}) },
    });
    return { env, fn: await loadFunction('sendQuoteEmail', env) };
  };
  const body = {
    recipients: ['Sam.Sample@Example.test'],
    subject: 'Your bathroom quote',
    body: '<p>See https://tricoast-os.base44.app/public-quote/q-1 for details</p><hr/><div>huge embedded quote</div>',
    quote_id: 'q-1', quote_number: 'TC-6001', customer_name: 'Sam Sample',
  };

  it('freezes a sent version, pins the link to it and queues the email; the customer gets it after the window', async () => {
    const { env, fn } = await build();
    const res = await fn.call(body, { awaitBackground: false });
    expect(res.status).toBe(200);
    const [snap] = env.records('QuoteSendSnapshot');
    expect(snap).toMatchObject({ quote_id: 'q-1', version_number: 1, total: 11300, channel: 'email', recipients: ['sam.sample@example.test'], sent_by_email: 'rep@example.test' });
    expect(res.json.body_text).toContain(`/public-quote/q-1/${snap.token}`);

    const [queued] = env.records('ScheduledEmail');
    expect(queued).toMatchObject({ kind: 'quote', status: 'pending', to_emails: 'sam.sample@example.test', cc_emails: 'rep@example.test', quote_number: 'TC-6001' });
    // Everything after the first <hr> (the embedded quote) is stripped from the email body.
    expect(queued.html).not.toContain('huge embedded quote');
    expect(resendEmails(env).filter((e) => e.to.includes('sam.sample@example.test'))).toEqual([]);

    await closeUndoWindow(env);
    const toCustomer = resendEmails(env).find((e) => e.to.includes('sam.sample@example.test'));
    expect(toCustomer).toMatchObject({ subject: 'Your bathroom quote', cc: ['rep@example.test'] });
    expect(toCustomer.body).toContain(`/public-quote/q-1/${snap.token}`);
    expect(toCustomer.raw.reply_to).toMatch(/^reply\+quote\.q-1\..+@inbound\.tricoast-os\.com$/);
    expect(env.records('ScheduledEmail')[0].status).toBe('sent');
  });

  it('a second send becomes version 2 and an already-versioned link is not double-tokened', async () => {
    const { env, fn } = await build({ data: { QuoteSendSnapshot: [{ quote_id: 'q-1', version_number: 1, token: 'oldtok' }] } });
    const res = await fn.call({ ...body, body: '<p>/public-quote/q-1/oldtok</p>' }, { awaitBackground: false });
    const v2 = env.records('QuoteSendSnapshot').find((s) => s.version_number === 2);
    expect(v2).toBeTruthy();
    expect(res.json.body_text).toBe('<p>/public-quote/q-1/oldtok</p>');
  });

  it('a quote pending approval cannot be sent by a rep (403) but can by a sales manager', async () => {
    const rep = await build({ quote: { approval_status: 'pending_approval' } });
    const res = await rep.fn.call(body, { awaitBackground: false });
    expect(res.status).toBe(403);
    expect(rep.env.records('ScheduledEmail')).toEqual([]);
    expect(rep.env.records('QuoteSendSnapshot')).toEqual([]);

    const mgr = await build({ user: staff.salesManager(), quote: { approval_status: 'pending_approval' } });
    expect((await mgr.fn.call(body, { awaitBackground: false })).status).toBe(200);
    expect(mgr.env.records('ScheduledEmail')).toHaveLength(1);
  });

  it('rejects an empty recipient list (400) and anonymous callers', async () => {
    const { env, fn } = await build();
    expect((await fn.call({ ...body, recipients: [] })).status).toBe(400);
    const anon = await fn.call(body, { anonymous: true });
    expect(anon.status).toBe(500); // auth.me() throws for anonymous; caught as 500
    expect(env.records('ScheduledEmail')).toEqual([]);
  });

  it('texts the quote link to the customer phone via Twilio and logs it on the job feed', async () => {
    const { env, fn } = await build({ secrets: { TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 'tok', TWILIO_FROM_NUMBER: '+15555550000' } });
    const res = await fn.call({ ...body, send_sms: true, sms_link: 'https://example.test/q' }, { awaitBackground: false });
    expect(res.json.sms_results).toEqual([{ to: '416 555 0100', success: true }]);
    const [sms] = env.fetchCalls('https://api.twilio.com');
    const params = new URLSearchParams(sms.body);
    expect(params.get('To')).toBe('+14165550100');
    expect(params.get('Body')).toBe('Hi Sam Sample, your quote TC-6001 from Tri Coast Renovations is ready to view: https://example.test/q');
    expect(env.records('QuoteActivityLog')[0]).toMatchObject({ quote_id: 'q-1', action: 'sms_sent' });
  });

  it('a missing SMS link or Twilio config is reported per phone, never fails the email', async () => {
    const { env, fn } = await build();
    const noLink = await fn.call({ ...body, send_sms: true }, { awaitBackground: false });
    expect(noLink.json.sms_results).toEqual([{ to: '416 555 0100', success: false, error: 'No SMS link provided' }]);
    const noCreds = await fn.call({ ...body, send_sms: true, sms_link: 'https://example.test/q' }, { awaitBackground: false });
    expect(noCreds.status).toBe(200);
    expect(noCreds.json.sms_results[0]).toMatchObject({ success: false, error: expect.stringMatching(/Twilio credentials not configured/) });
    expect(env.records('QuoteActivityLog').map((l) => l.action)).toEqual(['sms_failed', 'sms_failed']);
  });

  // NEW-send-1: sendQuoteEmail does the irreversible side effects at queue time
  // (sendQuoteEmail/entry.ts:163-176 sender "[Sent]" copy, view reset, last_sent_at;
  // :182-216 SMS), so Undo Send recalls only the email: the customer still gets
  // the text with the link, the rep's inbox says "You sent ... to <customer>",
  // and the quote's view history is wiped. sendContractPDF does these only after
  // the window (deferred replay), which is the intended Undo contract.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-send-1: an undone quote email sends no SMS, no "[Sent]" copy and keeps the view history', async () => {
    const { env, fn } = await build({ secrets: { TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 'tok', TWILIO_FROM_NUMBER: '+15555550000' } });
    const queued = await fn.call({ ...body, send_sms: true, sms_link: 'https://example.test/q' }, { awaitBackground: false });
    const cancel = await loadFunction('cancelQueuedEmail', env);
    expect((await cancel.call({ id: queued.json.scheduled_email_id }, { awaitBackground: false })).json.cancelled).toBe(true);
    await closeUndoWindow(env);
    expect(env.fetchCalls('https://api.twilio.com')).toEqual([]);
    expect(resendEmails(env)).toEqual([]);
    expect(env.records('QuoteView').filter((v) => v.quote_id === 'q-1')).toHaveLength(1);
  });
});

// -------------------------------------------------------------- sendContractPDF
describe('sendContractPDF (contract for signing)', () => {
  const build = async (quotes, o = {}) => {
    const env = createFakeBase44({
      user: staff.rep(),
      secrets: { ...SECRETS, TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 'tok', TWILIO_FROM_NUMBER: '+15555550000', ...(o.secrets || {}) },
      data: { Quote: quotes, ...(o.data || {}) },
      functions: { sendContractPDF: 'real' },
    });
    return { env, fn: await loadFunction('sendContractPDF', env) };
  };
  const body = {
    to: 'Sam.Sample@Example.test', verbiage: '<p>Please sign</p>', quoteNumber: 'TC-7001', quote_id: 'q-c',
    customer_name: 'Sam Sample', send_sms: true, sms_link: 'https://example.test/sign',
  };

  it('queues with the default subject; on replay emails the customer, texts them, logs it and moves Draft -> Sent', async () => {
    const { env, fn } = await build([{ id: 'q-c', status: 'Draft', customer_phone: '5555550100', sales_rep_name: 'Test Rep' }]);
    const res = await fn.call(body, { awaitBackground: false });
    expect(res.json).toMatchObject({ queued: true });
    expect(env.records('ScheduledEmail')[0]).toMatchObject({ kind: 'contract', subject: 'Contract for Signing – TC-7001', to_emails: 'sam.sample@example.test' });
    // Nothing irreversible before the window.
    expect(env.fetchCalls('https://api.twilio.com')).toEqual([]);
    expect(env.records('Quote')[0].status).toBe('Draft');

    await closeUndoWindow(env);
    const toCustomer = resendEmails(env).find((e) => e.to.includes('sam.sample@example.test'));
    expect(toCustomer).toMatchObject({ subject: 'Contract for Signing – TC-7001', cc: ['rep@example.test'] });
    expect(toCustomer.body).toContain('Please sign');
    const senderCopy = resendEmails(env).find((e) => e.to.includes('rep@example.test'));
    expect(senderCopy.subject).toBe('[Sent] Contract for Signing – TC-7001');
    expect(new URLSearchParams(env.fetchCalls('https://api.twilio.com')[0].body).get('Body'))
      .toBe('Hi Sam Sample, your contract TC-7001 from Tri Coast Renovations is ready to sign: https://example.test/sign');
    expect(env.records('Quote')[0]).toMatchObject({ status: 'Sent', last_sent_at: expect.any(String) });
    expect(env.records('EmailLog').find((l) => l.type === 'contract' && l.status === 'success')).toBeTruthy();
    expect(env.records('ScheduledEmail')[0]).toMatchObject({ status: 'sent', resend_email_id: 'fake-email-id' });
  });

  it('never moves a Sold quote back to Sent', async () => {
    const { env, fn } = await build([{ id: 'q-c', status: 'Sold' }]);
    await fn.call({ ...body, send_sms: false }, { awaitBackground: false });
    await closeUndoWindow(env);
    expect(resendEmails(env).length).toBeGreaterThan(0);
    expect(env.records('Quote')[0].status).toBe('Sold');
  });

  it('a merged quote is redirected to its parent: the parent is stamped, not the merged child', async () => {
    const { env, fn } = await build([
      { id: 'q-c', status: 'Merged' },
      { id: 'q-parent', status: 'Draft', merged_from_quote_ids: ['q-c'], customer_phone: '' },
    ]);
    await fn.call({ ...body, send_sms: false }, { awaitBackground: false });
    await closeUndoWindow(env);
    const byId = Object.fromEntries(env.records('Quote').map((q) => [q.id, q]));
    expect(byId['q-parent']).toMatchObject({ status: 'Sent', last_sent_at: expect.any(String) });
    expect(byId['q-c'].status).toBe('Merged');
    expect(env.records('EmailLog').find((l) => l.status === 'success').quote_id).toBe('q-parent');
  });

  it('a Resend rejection on replay leaves the queue row pending for retry and the quote unstamped', async () => {
    const { env, fn } = await build([{ id: 'q-c', status: 'Draft' }]);
    env.onFetch('https://api.resend.com/emails', () => ({ status: 422, json: { message: 'invalid to' } }));
    await fn.call({ ...body, send_sms: false }, { awaitBackground: false });
    await closeUndoWindow(env);
    const row = env.records('ScheduledEmail')[0];
    expect(row).toMatchObject({ status: 'pending', attempt_count: 1 });
    expect(row.error).toMatch(/invalid to/);
    expect(env.records('Quote')[0].status).toBe('Draft');
  });

  it('refuses an empty recipient (400) and anonymous (401)', async () => {
    const { env, fn } = await build([{ id: 'q-c', status: 'Draft' }]);
    expect((await fn.call({ ...body, to: '' })).status).toBe(400);
    expect((await fn.call(body, { anonymous: true })).status).toBe(401);
    expect(env.records('ScheduledEmail')).toEqual([]);
  });
});

// ------------------------------------------------------------------ sendPOEmail
describe('sendPOEmail (purchase order to vendor)', () => {
  const build = async (o = {}) => {
    const env = createFakeBase44({
      user: staff.poOrderer(),
      users: [staff.poOrderer({ id: 'u-po2', email: 'po2@example.test', full_name: 'Other PO' })],
      secrets: SECRETS,
      data: {
        MaterialLineItem: [{ id: 'm1', quote_id: 'q-po', material: 'Tile' }, { id: 'm2', quote_id: 'q-po', material: 'Grout' }],
        MaterialOrder: [{ id: 'mo1', quote_id: 'q-po' }],
      },
      functions: { sendPOEmail: 'real' },
    });
    if (o.pdfBytes) env.onFetch('https://docraptor.com', () => ({ body: new Uint8Array(o.pdfBytes), headers: { 'content-type': 'application/pdf' } }));
    return { env, fn: await loadFunction('sendPOEmail', env) };
  };
  const body = {
    to: 'Orders@Vendor.example.test', subject: 'PO TC-8001', body: '<p>Please supply</p>',
    po_html: '<table><tr><td>Tile x 40</td></tr></table>', po_filename: 'PO-TC-8001.html',
    quote_id: 'q-po', quote_number: 'TC-8001', brand: 'Cerastone',
    post_send: { material_ids: ['m1', 'm2'], order_ids: ['mo1'], recipient: 'orders@vendor.example.test' },
  };

  it('after the window: vendor gets the PO PDF, purchasing is CC\'d, Cera Stone branding, lines + order stamped', async () => {
    const { env, fn } = await build();
    await fn.call(body, { awaitBackground: false });
    expect(env.records('MaterialLineItem').every((m) => !m.po_sent_date)).toBe(true);
    await closeUndoWindow(env);

    const [mail] = resendEmails(env);
    expect(mail.to).toEqual(['orders@vendor.example.test']);
    expect(mail.cc).toContain('po@example.test'); // the sender is CC'd
    expect(mail.raw.attachments).toEqual([expect.objectContaining({ filename: 'PO-TC-8001.pdf', content_type: 'application/pdf' })]);
    expect(mail.body).toContain('alt="Cera Stone"');
    expect(env.fetchCalls('https://docraptor.com')[0].json.doc.document_content).toContain('Tile x 40');
    for (const m of env.records('MaterialLineItem')) expect(m).toMatchObject({ po_sent_to: 'orders@vendor.example.test', po_sent_date: expect.any(String) });
    expect(env.records('MaterialOrder')[0].po_email_sent_date).toBe('2026-06-01');
  });

  // NEW-send-4 (PO side): getPurchasingRoleCCEmails(base44.asServiceRole) at
  // sendPOEmail/entry.ts:70 calls .asServiceRole on the service object, throws,
  // and falls back to the hard-coded always-include address only, so the other
  // purchasing (po_orderer) users are never CC'd on vendor POs.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-send-4: every po_orderer user is CCd on the vendor PO', async () => {
    const { env, fn } = await build();
    await fn.call(body, { awaitBackground: false });
    await closeUndoWindow(env);
    expect(resendEmails(env)[0].cc).toContain('po2@example.test');
  });

  it('missing subject/body (400) or no valid address (400) queue nothing', async () => {
    const { env, fn } = await build();
    expect((await fn.call({ to: 'a@example.test' })).status).toBe(400);
    expect((await fn.call({ ...body, to: ' , ' })).status).toBe(400);
    expect(env.records('ScheduledEmail')).toEqual([]);
  });

  // NEW-send-2: sendPOEmail/entry.ts:120 encodes the PDF with
  // btoa(String.fromCharCode(...new Uint8Array(pdfBuffer))). Spreading a large
  // buffer into one call exceeds the JS argument limit, so a PO PDF of a few
  // hundred KB (many lines / logos) throws RangeError and the PO is never sent
  // (the queue row ends failed/retrying). sendScopePDF uses the chunked toBase64.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-send-2: a 1 MB PO PDF is attached and sent (no stack overflow)', async () => {
    const { env, fn } = await build({ pdfBytes: 1_000_000 });
    await fn.call(body, { awaitBackground: false });
    await closeUndoWindow(env);
    expect(resendEmails(env)).toHaveLength(1);
    expect(env.records('ScheduledEmail')[0].status).toBe('sent');
  });
});

// ------------------------------------------------- queue management functions
describe('cancelQueuedEmail / submitQueuedEmailNow / processQueuedEmails', () => {
  const rawRow = (o = {}) => ({
    id: 'se1', kind: 'raw', status: 'pending', scheduled_for: '2026-06-01T14:59:00.000Z', delay_seconds: 45,
    to_emails: 'customer@example.test', subject: 'Hello', body_text: 'Body', from_name: 'Test Rep',
    sent_by_email: 'rep@example.test', email_log_id: 'log1', attempt_count: 0, ...o,
  });
  const build = async (name, rows, user = staff.rep(), extra = {}) => {
    const env = createFakeBase44({
      user, users: [staff.rep2()], secrets: SECRETS,
      data: { ScheduledEmail: rows, EmailLog: [{ id: 'log1', status: 'pending' }], ...extra },
    });
    return { env, fn: await loadFunction(name, env) };
  };

  it('cancelQueuedEmail: another rep cannot cancel my email; a sent one cannot be recalled', async () => {
    const { env, fn } = await build('cancelQueuedEmail', [rawRow(), rawRow({ id: 'se2', status: 'sent' })], staff.rep2());
    expect((await fn.call({ id: 'se1' })).json).toMatchObject({ cancelled: false, reason: 'forbidden' });
    const admin = await build('cancelQueuedEmail', [rawRow({ status: 'sent' })], staff.admin());
    expect((await admin.fn.call({ id: 'se1' })).json).toMatchObject({ cancelled: false, reason: 'not_cancellable', status: 'sent' });
    expect((await fn.call({})).status).toBe(400);
    expect((await fn.call({ id: 'nope' })).json.reason).toBe('not_found');
    expect(env.records('ScheduledEmail')[0].status).toBe('pending');
  });

  it('submitQueuedEmailNow: refuses while the window is open, then sends exactly once', async () => {
    const { env, fn } = await build('submitQueuedEmailNow', [rawRow({ scheduled_for: '2026-06-01T15:00:30.000Z' })]);
    expect((await fn.call({ id: 'se1' })).json).toMatchObject({ submitted: false, reason: 'undo_window_open' });
    expect(resendEmails(env)).toEqual([]);

    vi.setSystemTime(new Date('2026-06-01T15:01:00.000Z'));
    const res = await fn.call({ id: 'se1' });
    expect(res.json).toMatchObject({ submitted: true, status: 'sent' });
    expect(resendEmails(env)).toEqual([expect.objectContaining({ to: ['customer@example.test'], subject: 'Hello' })]);
    expect(resendEmails(env)[0].raw).toMatchObject({ from: 'Test Rep <noreply@tricoast-os.com>', text: 'Body' });
    expect(env.records('EmailLog')[0]).toMatchObject({ status: 'sent', resend_email_id: 'fake-email-id' });

    const again = await fn.call({ id: 'se1' });
    expect(again.json.submitted).toBe(false);
    expect(resendEmails(env)).toHaveLength(1);
  });

  it('submitQueuedEmailNow: another user cannot submit my email (403); kill switch fails it without sending', async () => {
    const other = await build('submitQueuedEmailNow', [rawRow()], staff.rep2());
    expect((await other.fn.call({ id: 'se1' })).status).toBe(403);
    expect((await other.fn.call({ id: 'se1' }, { anonymous: true })).status).toBe(401);

    const ks = await build('submitQueuedEmailNow', [rawRow()], staff.rep(), { SecuritySettings: [killSwitchRow] });
    const res = await ks.fn.call({ id: 'se1' });
    expect(res.json).toMatchObject({ submitted: false, status: 'failed' });
    expect(resendEmails(ks.env)).toEqual([]);
  });

  it('processQueuedEmails (admin sweep): sends due rows, skips future ones, closes stale claims as failed (not resent)', async () => {
    const { env, fn } = await build('processQueuedEmails', [
      rawRow(),
      rawRow({ id: 'se-future', scheduled_for: '2026-06-01T15:05:00.000Z', email_log_id: '' }),
      rawRow({ id: 'se-stale', status: 'sending', claimed_at: '2026-06-01T14:50:00.000Z', email_log_id: '' }),
    ], staff.admin());
    const res = await fn.call({});
    expect(res.json).toMatchObject({ ok: true, due: 1, sent: 1, stale_claims_closed: 1 });
    const byId = Object.fromEntries(env.records('ScheduledEmail').map((r) => [r.id, r]));
    expect(byId.se1.status).toBe('sent');
    expect(byId['se-future'].status).toBe('pending');
    expect(byId['se-stale'].status).toBe('failed');
    expect(resendEmails(env)).toHaveLength(1);
  });

  it('processQueuedEmails: non-admin 403; kill switch halts the sweep', async () => {
    const rep = await build('processQueuedEmails', [rawRow()]);
    expect((await rep.fn.call({})).status).toBe(403);
    const ks = await build('processQueuedEmails', [rawRow()], staff.admin(), { SecuritySettings: [killSwitchRow] });
    expect((await ks.fn.call({})).json).toEqual({ ok: true, halted: 'kill_switch_armed' });
    expect(resendEmails(ks.env)).toEqual([]);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: scheduled sweep identity (A2)', () => {
    // The 5-minute workflow must run as an admin; a run with no user gets 401
    // and the safety-net never fires.
    it('an anonymous (no-user) scheduled run is refused with 401 and nothing is sent', async () => {
      const { env, fn } = await build('processQueuedEmails', [rawRow()]);
      expect((await fn.call({}, { anonymous: true })).status).toBe(401);
      expect(env.records('ScheduledEmail')[0].status).toBe('pending');
    });
  });
});

// ---------------------------------------------------- resendEmailStatusWebhook
describe('resendEmailStatusWebhook (delivery status from Resend)', () => {
  const SECRET_BYTES = Buffer.from('synthetic-webhook-secret-bytes!!');
  const SECRET = `whsec_${SECRET_BYTES.toString('base64')}`;
  const sign = (raw, id = 'msg_1', ts = '1780000000') => ({
    'svix-id': id,
    'svix-timestamp': ts,
    'svix-signature': `v1,${crypto.createHmac('sha256', SECRET_BYTES).update(`${id}.${ts}.${raw}`).digest('base64')}`,
  });
  const build = async (rows) => {
    const env = createFakeBase44({
      secrets: { RESEND_WEBHOOK_SECRET: SECRET },
      data: { ScheduledEmail: rows, EmailLog: [{ id: 'log1', status: 'sent' }] },
    });
    return { env, fn: await loadFunction('resendEmailStatusWebhook', env) };
  };
  const row = (o = {}) => ({ id: 'se1', status: 'sent', resend_email_id: 're_123', email_log_id: 'log1', ...o });

  it('a correctly signed email.delivered marks the queue row and its log Delivered', async () => {
    const { env, fn } = await build([row()]);
    const raw = JSON.stringify({ type: 'email.delivered', data: { email_id: 're_123' } });
    const res = await fn.call(undefined, { anonymous: true, rawBody: raw, headers: sign(raw) });
    expect(res.json).toMatchObject({ ok: true, matched: true, status: 'delivered' });
    expect(env.records('ScheduledEmail')[0]).toMatchObject({ status: 'delivered', delivered_at: expect.any(String) });
    expect(env.records('EmailLog')[0].status).toBe('delivered');
  });

  it('email.suppressed is a failure carrying the provider reason', async () => {
    const { env, fn } = await build([row()]);
    const raw = JSON.stringify({ type: 'email.suppressed', data: { email_id: 're_123', suppressed: { message: 'On suppression list' } } });
    await fn.call(undefined, { anonymous: true, rawBody: raw, headers: sign(raw) });
    expect(env.records('ScheduledEmail')[0]).toMatchObject({ status: 'failed', error: 'On suppression list' });
    expect(env.records('EmailLog')[0]).toMatchObject({ status: 'failed', error_details: 'On suppression list' });
  });

  it('a cancelled row is never turned into delivered; unknown types are skipped', async () => {
    const { env, fn } = await build([row({ status: 'cancelled' })]);
    const raw = JSON.stringify({ type: 'email.delivered', data: { email_id: 're_123' } });
    expect((await fn.call(undefined, { anonymous: true, rawBody: raw, headers: sign(raw) })).json).toMatchObject({ ignored: true, reason: 'cancelled_never_sent' });
    expect(env.records('ScheduledEmail')[0].status).toBe('cancelled');
    const opened = JSON.stringify({ type: 'email.opened', data: { email_id: 're_123' } });
    expect((await fn.call(undefined, { anonymous: true, rawBody: opened, headers: sign(opened) })).json).toEqual({ ok: true, skipped: 'email.opened' });
  });

  it('refuses a forged signature (401), a non-POST (405) and an unconfigured secret (500)', async () => {
    const { env, fn } = await build([row()]);
    const raw = JSON.stringify({ type: 'email.bounced', data: { email_id: 're_123' } });
    const forged = await fn.call(undefined, { anonymous: true, rawBody: raw, headers: { ...sign(raw), 'svix-signature': 'v1,AAAA' } });
    expect(forged.status).toBe(401);
    expect((await fn.call(undefined, { anonymous: true, method: 'GET' })).status).toBe(405);
    expect(env.records('ScheduledEmail')[0].status).toBe('sent');

    const unset = createFakeBase44();
    const fn2 = await loadFunction('resendEmailStatusWebhook', unset);
    expect((await fn2.call(undefined, { anonymous: true, rawBody: raw })).status).toBe(500);
  });

  it('also accepts the secret as a ?secret= query parameter (CURRENT BEHAVIOUR)', async () => {
    const { env, fn } = await build([row({ status: 'sending' })]);
    const raw = JSON.stringify({ type: 'email.sent', data: { email_id: 're_123' } });
    await fn.call(undefined, { anonymous: true, rawBody: raw, url: `https://fake-base44.test/functions/resendEmailStatusWebhook?secret=${encodeURIComponent(SECRET)}` });
    expect(env.records('ScheduledEmail')[0].status).toBe('sent');
  });
});
