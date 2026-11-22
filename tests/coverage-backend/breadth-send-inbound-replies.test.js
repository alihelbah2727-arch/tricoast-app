// Functions covered: inboundEmail, fetchInboundReplyBody, sendJobReply, replySupportTicket
// Findings referenced: S17 (kill switch), NEW-send-5 (inbound forward relay)
//
// Plain English: customers reply to emails the app sent; Resend posts those
// replies to inboundEmail, which files them against the right quote (from the
// reply+quote.<id>.<sender> address or a TC- number in the subject), notifies
// the rep and forwards the reply to them. Staff answer from the job thread
// (sendJobReply) and admins answer support tickets (replySupportTicket).
// These tests check signature checks, matching, de-duplication, who gets the
// forward/notification, role refusals and what is logged.
// Synthetic data only.
import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createFakeBase44, loadFunction, staff, useHarness } from './_helpers.js';

useHarness();

const QID = 'a1b2c3d4e5f6a1b2c3d4e5f6'; // 24-hex like a real Base44 id
const SECRET_BYTES = Buffer.from('synthetic-inbound-secret-32bytes');
const SECRET = `whsec_${SECRET_BYTES.toString('base64')}`;
const b64url = (s) => Buffer.from(s).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const signed = (raw, ts = Math.floor(Date.now() / 1000)) => ({
  'svix-id': 'msg_in_1',
  'svix-timestamp': String(ts),
  'svix-signature': `v1,${crypto.createHmac('sha256', SECRET_BYTES).update(`msg_in_1.${ts}.${raw}`).digest('base64')}`,
});

describe('inboundEmail (customer replies captured from Resend)', () => {
  const build = async (o = {}) => {
    const env = createFakeBase44({
      secrets: { RESEND_API_KEY: 're_test_key', RESEND_WEBHOOK_SECRET: SECRET },
      users: [staff.rep()],
      data: {
        Quote: [{ id: QID, quote_number: 'TC-20260101-0001', customer_name: 'Sam Sample', sales_rep_email: 'rep@example.test' }],
        ...(o.data || {}),
      },
    });
    env.onFetch('https://api.resend.com/emails/receiving/', () => ({ json: { data: { text: 'Yes, Tuesday works.\nThanks', html: o.html ?? '' } } }));
    return { env, fn: await loadFunction('inboundEmail', env) };
  };
  const event = (o = {}) => ({
    type: 'email.received',
    data: {
      email_id: 'in_1', message_id: '<m1@example.test>', from: 'Sam Sample <sam@example.test>',
      to: [`reply+quote.${QID}.${b64url('rep@example.test')}@inbound.tricoast-os.com`],
      subject: 'Re: Your bathroom quote', ...o,
    },
  });
  const post = (fn, evt, headers) => {
    const raw = JSON.stringify(evt);
    return fn.call(undefined, { anonymous: true, rawBody: raw, headers: headers || signed(raw) });
  };

  it('files the reply against the quote, notifies the rep in-app and forwards it to them', async () => {
    const { env, fn } = await build();
    const res = await post(fn, event());
    expect(res.json).toEqual({ ok: true });

    const [log] = env.records('EmailLog');
    expect(log).toMatchObject({
      type: 'inbound', direction: 'inbound', quote_id: QID, quote_number: 'TC-20260101-0001',
      customer_name: 'Sam Sample', reply_from: 'sam@example.test', recipient_email: 'rep@example.test',
      matched_entity_type: 'quote', matched_entity_id: QID, body_text: 'Yes, Tuesday works.\nThanks', resend_email_id: 'in_1',
    });
    expect(env.records('Notification')[0]).toMatchObject({
      user_email: 'rep@example.test', type: 'customer_reply', quote_id: QID, read: false,
      message: 'Customer sam@example.test replied to your email — Quote TC-20260101-0001: "Your bathroom quote"',
    });
    const [fwd] = env.emails();
    expect(fwd).toMatchObject({ via: 'resend', to: ['rep@example.test'], subject: 'FW: Re: Your bathroom quote' });
    expect(fwd.raw.reply_to).toBe('sam@example.test');
    expect(fwd.body).toContain('Yes, Tuesday works.<br/>Thanks');
  });

  it('falls back to the TC- number in the subject when the address carries no quote id', async () => {
    const { env, fn } = await build();
    await post(fn, event({ to: ['reply+quote@inbound.tricoast-os.com'], subject: 'Re: Quote TC-20260101-0001' }));
    expect(env.records('EmailLog')[0]).toMatchObject({ quote_id: QID, recipient_email: 'rep@example.test' });
    // No sender in the address -> the quote's rep gets the forward.
    expect(env.emails()[0].to).toEqual(['rep@example.test']);
  });

  it('is idempotent: the same message from the same sender is logged once', async () => {
    const { env, fn } = await build();
    await post(fn, event());
    const again = await post(fn, event());
    expect(again.json).toEqual({ ok: true, duplicate: true });
    expect(env.records('EmailLog')).toHaveLength(1);
    expect(env.emails()).toHaveLength(1);
  });

  it('rejects a bad or stale signature (400) and ignores non-received events', async () => {
    const { env, fn } = await build();
    const raw = JSON.stringify(event());
    expect((await fn.call(undefined, { anonymous: true, rawBody: raw, headers: { ...signed(raw), 'svix-signature': 'v1,AAAA' } })).status).toBe(400);
    const stale = Math.floor(Date.now() / 1000) - 3600;
    expect((await fn.call(undefined, { anonymous: true, rawBody: raw, headers: signed(raw, stale) })).status).toBe(400);
    expect((await fn.call(undefined, { anonymous: true, rawBody: raw })).status).toBe(400);
    expect((await post(fn, { type: 'email.sent', data: {} })).json).toEqual({ ok: true, ignored: 'email.sent' });
    expect(env.writes()).toEqual([]);
  });

  it('an unmatched address is still logged, with no forward or notification', async () => {
    const { env, fn } = await build();
    await post(fn, event({ to: ['someone@elsewhere.example.test'], subject: 'Hello' }));
    expect(env.records('EmailLog')[0]).toMatchObject({ matched_entity_type: '', quote_id: '' });
    expect(env.records('Notification')).toEqual([]);
    expect(env.emails()).toEqual([]);
  });

  // NEW-send-5: inboundEmail/entry.ts:198-199 forwards to whatever address is
  // base64-encoded in the reply+ local part (match.sender), with no check that it
  // is a staff user. Anyone can email reply+x.<b64(any address)>@inbound... and the
  // app relays their HTML body (:207, unescaped) from the verified
  // noreply@tricoast-os.com domain to that address: an open relay for phishing.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-send-5: a reply address encoding a non-staff address is not forwarded there', async () => {
    const { env, fn } = await build({ html: '<a href="https://phish.example.test">Pay your invoice</a>' });
    await post(fn, event({ to: [`reply+x.${b64url('victim@outside.example.test')}@inbound.tricoast-os.com`], from: 'attacker@evil.example.test' }));
    expect(env.emails().flatMap((e) => e.to)).not.toContain('victim@outside.example.test');
  });
});

describe('fetchInboundReplyBody (re-fetch an empty captured reply)', () => {
  const build = async (log, user = staff.scheduling()) => {
    const env = createFakeBase44({ user, secrets: { RESEND_API_KEY: 're_test_key' }, data: { EmailLog: [{ id: 'l1', direction: 'inbound', resend_email_id: 'in_9', ...log }] } });
    return { env, fn: await loadFunction('fetchInboundReplyBody', env) };
  };

  it('derives plain text from an HTML-only body and saves it on the log', async () => {
    const { env, fn } = await build({});
    env.onFetch('https://api.resend.com/emails/receiving/in_9', () => ({ json: { data: { text: '', html: '<style>p{}</style><p>Line one</p><p>Two &amp; three</p>' } } }));
    const res = await fn.call({ emailLogId: 'l1' });
    expect(res.status).toBe(200);
    expect(res.json.body_text).toMatch(/^Line one\n Two .* three$/);
    expect(res.json.body_text).not.toContain('style');
    expect(env.records('EmailLog')[0].body_text).toBe(res.json.body_text);
    expect(env.fetchCalls('https://api.resend.com')[0].headers.authorization).toBe('Bearer re_test_key');
  });

  // NEW-send-6 (text side): the entity-decoding chain in
  // fetchInboundReplyBody/entry.ts:94-98 reads .replace(/&/g, '&'),
  // .replace(/</g, '<') ... (the entity names were lost), so it decodes nothing:
  // "&amp;" stays in the reply text staff read. Same root cause as the no-op
  // escapeHtml in shared/pdfEmail.ts:6 (see breadth-send-undo-queue.test.js).
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-send-6: HTML entities are decoded in the derived plain text', async () => {
    const { env, fn } = await build({});
    env.onFetch('https://api.resend.com/emails/receiving/in_9', () => ({ json: { data: { text: '', html: '<p>Two &amp; three</p>' } } }));
    expect((await fn.call({ emailLogId: 'l1' })).json.body_text).toBe('Two & three');
  });

  it('returns the cached body without calling Resend', async () => {
    const { env, fn } = await build({ body_text: 'Already here' });
    expect((await fn.call({ emailLogId: 'l1' })).json).toEqual({ body_text: 'Already here', body_html: '', cached: true });
    expect(env.fetchCalls()).toEqual([]);
  });

  it('a rep may read only logs addressed to/from them (403 otherwise); outbound logs and failures are refused', async () => {
    const rep = await build({}, staff.rep());
    expect((await rep.fn.call({ emailLogId: 'l1' })).status).toBe(403);
    const own = await build({ recipient_email: 'rep@example.test', body_text: 'mine' }, staff.rep());
    expect((await own.fn.call({ emailLogId: 'l1' })).json.body_text).toBe('mine');

    const out = await build({ direction: 'outbound' });
    expect((await out.fn.call({ emailLogId: 'l1' })).status).toBe(400);
    expect((await out.fn.call({})).status).toBe(400);
    expect((await out.fn.call({ emailLogId: 'nope' })).status).toBe(404);

    const fail = await build({});
    fail.env.onFetch('https://api.resend.com', () => ({ status: 404, body: 'gone' }));
    const r = await fail.fn.call({ emailLogId: 'l1' });
    expect(r.status).toBe(502);
    expect(fail.env.writes('EmailLog')).toEqual([]);
  });
});

describe('sendJobReply (staff reply from the job thread)', () => {
  const build = async (user = staff.scheduling(), data = {}) => {
    const env = createFakeBase44({ user, secrets: { RESEND_API_KEY: 're_test_key' }, data });
    return { env, fn: await loadFunction('sendJobReply', env) };
  };
  const body = { quote_id: QID, quote_number: 'TC-1', customer_name: 'Sam Sample', to: 'Sam@Example.test', subject: 'Re: install date', body: 'We can come Monday.\nRegards' };

  it('sends to the customer with the sender CC\'d, threaded back to the quote, and logs success', async () => {
    const { env, fn } = await build();
    expect((await fn.call(body)).json).toEqual({ success: true });
    const [mail] = env.emails();
    expect(mail).toMatchObject({ to: ['sam@example.test'], cc: ['scheduling@example.test'], subject: 'Re: install date' });
    // reply+quote.<id>.<sender> would exceed 64 chars, so only the quote id is kept;
    // the customer's next reply is then forwarded to the quote's rep.
    expect(mail.raw.reply_to).toBe(`reply+quote.${QID}@inbound.tricoast-os.com`);
    expect(mail.body).toContain('We can come Monday.<br/>Regards');
    expect(env.records('EmailLog')[0]).toMatchObject({ status: 'success', quote_id: QID, recipients: 'sam@example.test', sent_by_email: 'scheduling@example.test' });
  });

  it('refuses a sales rep (403), missing fields (400), kill switch (423); logs a Resend failure', async () => {
    const rep = await build(staff.rep());
    expect((await rep.fn.call(body)).status).toBe(403);
    expect((await rep.fn.call(body, { anonymous: true })).status).toBe(401);
    const s = await build();
    expect((await s.fn.call({ ...body, subject: '' })).status).toBe(400);
    const ks = await build(staff.scheduling(), { SecuritySettings: [{ setting_key: 'emergency_kill_switch', setting_value: '{"armed":true}' }] });
    expect((await ks.fn.call(body)).status).toBe(423);
    expect(ks.env.emails()).toEqual([]);

    const bad = await build();
    bad.env.onFetch('https://api.resend.com', () => ({ status: 422, body: 'invalid' }));
    expect((await bad.fn.call(body)).status).toBe(500);
    expect(bad.env.records('EmailLog')[0]).toMatchObject({ status: 'failed', error_details: 'invalid' });
  });
});

describe('replySupportTicket (admin answers a support ticket)', () => {
  const build = async (user = staff.admin()) => {
    const env = createFakeBase44({ user, data: { SupportTicket: [{ id: 't1', status: 'open', admin_notes: 'Earlier note' }] } });
    return { env, fn: await loadFunction('replySupportTicket', env) };
  };

  it('emails the reporter and each CC, appends the reply to admin notes and moves the ticket to in_progress', async () => {
    const { env, fn } = await build();
    await fn.call({
      ticket_id: 't1', reply_message: 'Fixed in today\'s update.\nPlease retry.', reporter_email: 'rep@example.test', reporter_name: 'Test Rep',
      cc_emails: ['manager@example.test'], attachments: [{ type: 'image/png', url: 'https://fake-files.test/s.png', name: 'shot' }, { url: 'https://fake-files.test/log.txt', name: 'log.txt' }],
    });
    const mails = env.emails();
    expect(mails.map((m) => m.to[0])).toEqual(['rep@example.test', 'manager@example.test']);
    expect(mails[1].subject).toBe(`[CC] ${mails[0].subject}`);
    expect(mails[0].body).toContain('Hi Test Rep');
    expect(mails[0].body).toContain('Fixed in today\'s update.<br/>Please retry.');
    expect(mails[0].body).toContain('<img src="https://fake-files.test/s.png"');
    expect(mails[0].body).toContain('<a href="https://fake-files.test/log.txt"');
    const t = env.records('SupportTicket')[0];
    expect(t.status).toBe('in_progress');
    expect(t.admin_notes).toMatch(/^Earlier note\n\n---\nReply sent by admin@example.test on .+ \(CC: manager@example.test\):\nFixed in today's update/);
  });

  it('non-admins are refused and nothing is sent', async () => {
    const { env, fn } = await build(staff.salesManager());
    expect((await fn.call({ ticket_id: 't1', reply_message: 'x', reporter_email: 'rep@example.test' })).status).toBe(403);
    expect(env.emails()).toEqual([]);
    const a = await build();
    expect((await a.fn.call({ ticket_id: 't1' })).status).toBe(400);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: support email branding (A5-adjacent)', () => {
    it('subject and sender name read "Trico Astrenos" (looks like a mangled "tricoastrenos")', async () => {
      const { env, fn } = await build();
      await fn.call({ ticket_id: 't1', reply_message: 'x', reporter_email: 'rep@example.test' });
      expect(env.emails()[0].subject).toBe('Re: Your Support Request — Trico Astrenos Tech Support');
      expect(env.emails()[0].raw.from_name).toBe('Trico Astrenos Support');
    });
  });
});
