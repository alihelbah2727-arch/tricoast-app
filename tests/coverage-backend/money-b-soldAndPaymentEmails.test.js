// Functions covered: notifyQuoteSold, sendPaymentVerificationEmail
//   (+ shared getNotificationCCEmails, districtRecipients, pdfEmail.htmlToPdfBase64,
//    contractBuilders.buildContractHTMLForQuote through notifyQuoteSold)
// Finding IDs: S6 (see tests/harness/findings-backend.test.js for the forged-event
//   case), D6 (sold_date stamped in UTC), D14 (customer + staff in one To field;
//   "sent" flag never checked), S10 (no caller check), NEW-B7 (no saved
//   NotificationRule = no staff notified), NEW-B8 (coordinator named in the
//   letter is not copied), NEW-B9 (test_email redirect), NEW-B10 (large PDF crash).
//
// Plain English: when a quote becomes Sold, the customer gets a "Contract
// Signed" email (with the signed contract PDF), the rep gets the PDF, and the
// scheduling / finance / contract-admin / sales-manager / admin teams and the
// global CC list each get their notice; the sale date is stamped. When the
// deposit (P1) is verified, the customer and the district's coordinator get a
// verification letter PDF plus the start guide. Tests check recipients,
// content, attachments, the stamped dates and the refusal / failure paths.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setup, staff, useHarness } from './_helpers.js';

useHarness();
afterEach(() => vi.useRealTimers());

const RESEND = { RESEND_API_KEY: 're_test_key', DOCRAPTOR_API_KEY: 'dr_test_key' };

// --------------------------------------------------------------- notifyQuoteSold
const team = () => [
  staff.scheduling({ id: 'u-sch1', email: 'sched-d1@example.test', assigned_districts: ['D1'] }),
  staff.scheduling({ id: 'u-sch2', email: 'sched-d2@example.test', assigned_districts: ['D2'] }),
  staff.finance(),
  staff.contractAdmin(),
  staff.salesManager({ id: 'u-sm1', email: 'sm-on@example.test', managed_regions: ['Ontario'] }),
  staff.salesManager({ id: 'u-sm2', email: 'sm-bc@example.test', region: 'British Columbia' }),
  staff.admin(),
  staff.rep({ region: 'Ontario' }),
];
const soldData = (o = {}) => ({
  id: 'q1', quote_number: 'TC-8001', status: 'Sold', customer_name: 'Test Customer',
  customer_email: 'customer@example.test', sales_rep_email: 'rep@example.test', sales_rep_name: 'Test Rep',
  region: 'Ontario', district: 'D1', renovation_type: '3PC Bathroom', subtotal: 10000, tax_rate: 13, tax_amount: 1300, total: 11300,
  customer_signature: 'data:image/png;base64,AAAA', customer_signature_date: '2026-11-02', ...o,
});
const rule = (o = {}) => ({ notification_key: 'quote_sold', enabled: true, ...o });

const sell = async ({ data = soldData(), old = { status: 'Sent' }, rules = [rule()], users = team(), extra = {}, secrets = RESEND, callOpts = {} } = {}) => {
  const { env, fn } = await setup('notifyQuoteSold', {
    secrets, users,
    data: { Quote: [{ ...data, status: old.status, sold_date: undefined }], NotificationRule: rules, ServiceLineItem: [{ quote_id: 'q1', line_item_name: 'Demolition', service_type: 'Demolition', total_price: 10000, unit_price: 10000, quantity: 1 }], ...extra },
  });
  const res = await fn.call({ event: { type: 'update', entity_name: 'Quote', entity_id: data.id }, data, old_data: old }, callOpts);
  const bySubject = (re) => env.emails().filter((m) => re.test(m.subject));
  return { env, res, bySubject };
};

describe('notifyQuoteSold — when it fires', () => {
  it('ignores non-Quote events, other statuses and quotes that were already Sold', async () => {
    for (const [event, data, old] of [
      [{ type: 'create', entity_name: 'Quote' }, soldData(), {}],
      [{ type: 'update', entity_name: 'Lead' }, soldData(), {}],
      [{ type: 'update', entity_name: 'Quote' }, soldData({ status: 'Sent' }), { status: 'Draft' }],
      [{ type: 'update', entity_name: 'Quote' }, soldData(), { status: 'Sold' }],
    ]) {
      const { env, fn } = await setup('notifyQuoteSold', { secrets: RESEND, users: team(), data: { Quote: [soldData()] } });
      const res = await fn.call({ event, data, old_data: old });
      expect(res.json.skipped).toBeTruthy();
      expect(env.emails()).toEqual([]);
      expect(env.writes()).toEqual([]);
    }
  });
});

describe('notifyQuoteSold — who is told', () => {
  it('stamps the sold date and emails customer, rep, district scheduler, finance+contract admin, region manager, admins and CC list', async () => {
    const { env, res, bySubject } = await sell({ extra: { AppSettings: [{ key: 'notification_cc_emails', value: JSON.stringify(['cc@example.test']) }] } });
    expect(res.json).toMatchObject({ success: true, emails_sent: { customer: true, scheduling: true, finance: true, sales_manager: true, admin: true } });
    expect(env.records('Quote')[0].sold_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const customer = bySubject(/^Contract Signed – TC-8001$/);
    expect(customer).toHaveLength(1);
    expect(customer[0].to).toEqual(['customer@example.test']);
    expect(customer[0].body).toContain('Dear Test Customer');
    expect(customer[0].body).toContain('$11300.00');
    expect(customer[0].raw.from).toBe('Tri Coast Renovations <noreply@tricoast-os.com>');
    expect(customer[0].raw.attachments).toEqual([expect.objectContaining({ filename: 'signed-contract-TC-8001.pdf', content: expect.any(String) })]);

    const rep = bySubject(/Contract Signed – Test Customer – TC-8001/);
    expect(rep[0].to).toEqual(['rep@example.test']);
    expect(rep[0].body).toContain('2026-11-02');
    expect(rep[0].raw.attachments).toHaveLength(1);

    expect(bySubject(/^NEW SOLD PROJECT/)[0].to).toEqual(['sched-d1@example.test']);
    expect(bySubject(/^SOLD QUOTE FOR PROCESSING/)[0].to).toEqual(['finance@example.test', 'contracts@example.test']);
    const managers = bySubject(/^🏆 Quote Sold/);
    expect(managers.map((m) => m.to)).toEqual([['sm-on@example.test'], ['admin@example.test']]);
    expect(bySubject(/^\[CC\]/)[0].to).toEqual(['cc@example.test']);

    // The contract PDF was rendered once by DocRaptor from the quote's real line items.
    const [pdf] = env.fetchCalls('docraptor.com');
    expect(pdf.json.user_credentials).toBe('dr_test_key');
    expect(pdf.json.doc.document_content).toContain('Demolition');
    expect(env.fetchCalls('docraptor.com')).toHaveLength(1);
  });

  it('keeps an existing sold date and only emails the roles enabled on the rule', async () => {
    const { env, bySubject } = await sell({ data: soldData({ sold_date: '2026-10-01' }), rules: [rule({ enabled_roles: ['finance'] })] });
    expect(env.writes('Quote')).toEqual([]);
    expect(bySubject(/SOLD QUOTE FOR PROCESSING/)[0].to).toEqual(['finance@example.test']);
    expect(bySubject(/NEW SOLD PROJECT|🏆/)).toEqual([]);
  });

  it('a disabled rule silences every team; the customer is still told', async () => {
    const { env } = await sell({ rules: [rule({ enabled: false })] });
    expect(env.emails().map((m) => m.to[0]).sort()).toEqual(['customer@example.test', 'rep@example.test']);
  });

  it('without a customer signature there is no contract PDF and the rep gets no email', async () => {
    const { env, bySubject } = await sell({ data: soldData({ customer_signature: null }) });
    expect(env.fetchCalls('docraptor.com')).toEqual([]);
    expect(bySubject(/^Contract Signed/)[0].raw.attachments).toBeUndefined();
    expect(env.emails().flatMap((m) => m.to)).not.toContain('rep@example.test');
  });

  it('a DocRaptor failure still sends the customer email, without the attachment', async () => {
    const { env, fn } = await setup('notifyQuoteSold', { secrets: RESEND, users: team(), data: { Quote: [soldData({ status: 'Sent' })], NotificationRule: [rule()] } });
    env.onFetch('docraptor.com', () => ({ status: 422, body: 'bad html' }));
    await fn.call({ event: { type: 'update', entity_name: 'Quote' }, data: soldData(), old_data: { status: 'Sent' } });
    const customer = env.emails().find((m) => m.to[0] === 'customer@example.test');
    expect(customer.raw.attachments).toBeUndefined();
  });

  it('sales managers are matched by the rep\'s region when the quote has none; no RESEND key sends nothing', async () => {
    const { bySubject } = await sell({ data: soldData({ region: '' }) });
    expect(bySubject(/^🏆 Quote Sold/)[0].to).toEqual(['sm-on@example.test']);
    const silent = await sell({ secrets: { DOCRAPTOR_API_KEY: 'dr' } });
    expect(silent.res.json.success).toBe(true);
    expect(silent.env.emails()).toEqual([]);
  });

  // NEW-B7: the comment at notifyQuoteSold/entry.ts:89 says "Default roles if no
  // rule saved yet", but with no NotificationRule row enabledRoles is [] (:90-92),
  // so on a fresh install nobody in the office hears about a sale.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-B7: with no saved quote_sold rule the default teams (finance, scheduling, admin…) are notified', async () => {
    const { env } = await sell({ rules: [] });
    expect(env.emails().flatMap((m) => m.to)).toContain('finance@example.test');
  });

  // D6: a sale at 8 pm Eastern on Oct 31 is stamped Nov 1 (UTC date).
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D6: a sale at 8 pm Toronto time on Oct 31 is stamped sold_date 2026-10-31', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-01T00:00:00Z')); // 2026-10-31 20:00 EDT
    const { env } = await sell();
    expect(env.records('Quote')[0].sold_date).toBe('2026-10-31');
  });
});

// ------------------------------------------------------ sendPaymentVerificationEmail
const pvData = (o = {}) => ({
  Quote: [{ id: 'q1', quote_number: 'TC-8001', customer_name: 'Test Customer', customer_email: 'Customer@Example.test', district: 'D1', sales_rep_email: 'rep@example.test', ...o }],
  QuoteReport: [{ id: 'r1', quote_id: 'q1', payment_1_verified: true }],
  AppSettings: [{ key: 'payment_notification_emails', value: JSON.stringify(['payments@example.test']) }],
});
const coordinators = () => [
  staff.scheduling({ id: 'u-lori', full_name: 'lori.tester', email: 'lori@example.test', phone: '555-0144', assigned_districts: ['D1'] }),
  staff.scheduling({ id: 'u-olivia', full_name: 'Olivia Tester', email: 'olivia@example.test', phone: '555-0155', assigned_districts: ['D2'] }),
];
const verifyP1 = async ({ data = pvData(), users = coordinators(), secrets = RESEND, payload = { id: 'r1', quote_id: 'q1' }, callOpts = {} } = {}) => {
  const { env, fn } = await setup('sendPaymentVerificationEmail', { secrets, users, data });
  const res = await fn.call({ event: { type: 'update' }, data: payload }, callOpts);
  return { env, fn, res };
};

describe('sendPaymentVerificationEmail', () => {
  it('rejects a payload without quote_id', async () => {
    const { res, env } = await verifyP1({ payload: { id: 'r1' } });
    expect(res.status).toBe(400);
    expect(env.fetchCalls()).toEqual([]);
  });

  it('refuses to send without a DocRaptor key or a Resend key', async () => {
    const noPdf = await verifyP1({ secrets: { RESEND_API_KEY: 'k' } });
    expect(noPdf.res.status).toBe(500);
    expect(noPdf.env.emails()).toEqual([]);
    const noMail = await verifyP1({ secrets: { DOCRAPTOR_API_KEY: 'k' } });
    expect(noMail.res.status).toBe(500);
    expect(noMail.env.emails()).toEqual([]);
    expect(noMail.env.writes('QuoteReport')).toEqual([]);
  });

  it('400 when there is no customer email and no internal recipient', async () => {
    const { res } = await verifyP1({ data: { ...pvData({ customer_email: '' }), AppSettings: [] }, users: [] });
    expect(res.status).toBe(400);
  });

  it('sends the letter + start guide to the customer, the district coordinator and the payment list; marks sent and logs', async () => {
    const { env, res } = await verifyP1();
    expect(res.status).toBe(200);
    const [mail] = env.emails();
    expect(env.emails()).toHaveLength(1);
    expect(mail.to).toEqual(['customer@example.test', 'lori@example.test', 'payments@example.test']);
    expect(mail.subject).toBe('1st Payment Verified - TC-8001 - Test Customer');
    expect(mail.raw.reply_to).toMatch(/^reply\+quote\.q1\..+@inbound\.tricoast-os\.com$/);
    expect(mail.body).toContain('Office: 555-0144');
    expect(mail.raw.attachments.map((a) => a.filename)).toEqual(['Payment_Verification_TC-8001.pdf', 'TriCoast_Customer_Start_Guide.pdf']);
    // Letter names the coordinator ("lori.tester" → "Lori") and uses Lori's "submitted" wording.
    const letter = env.fetchCalls('docraptor.com')[0].json.doc.document_content;
    expect(letter).toContain('Dear Test Customer');
    expect(letter).toContain('project coordinator Lori');
    expect(letter).toContain('deposit has been successfully submitted');
    expect(env.fetchCalls('docraptor.com')[0].headers.authorization).toBe(`Basic ${btoa('dr_test_key:')}`);
    const r = env.records('QuoteReport')[0];
    expect(r.payment_1_email_sent).toBe(true);
    expect(r.payment_1_email_sent_at).toEqual(expect.any(String));
    expect(env.records('EmailLog')[0]).toMatchObject({ type: 'payment_verification', quote_id: 'q1', recipient_email: 'Customer@Example.test', status: 'success' });
  });

  it('Olivia\'s districts get the "deposit is due" wording and her phone number', async () => {
    const { env } = await verifyP1({ data: pvData({ district: 'D2' }) });
    const letter = env.fetchCalls('docraptor.com')[0].json.doc.document_content;
    expect(letter).toContain('Your initial 40% deposit is due at The Home Depot.');
    expect(letter).toContain('555-0155');
    expect(env.emails()[0].to).toContain('olivia@example.test');
  });

  it('still sends (without the start guide) when the guide cannot be fetched', async () => {
    const { env, fn } = await setup('sendPaymentVerificationEmail', { secrets: RESEND, users: coordinators(), data: pvData() });
    env.onFetch('CustomerStartGuide', () => ({ status: 404, body: 'gone' }));
    const res = await fn.call({ data: { id: 'r1', quote_id: 'q1' } });
    expect(res.status).toBe(200);
    expect(env.emails()[0].raw.attachments.map((a) => a.filename)).toEqual(['Payment_Verification_TC-8001.pdf']);
  });

  it('a Resend failure returns 500 and does not mark the letter as sent', async () => {
    const { env, fn } = await setup('sendPaymentVerificationEmail', { secrets: RESEND, users: coordinators(), data: pvData() });
    env.onFetch('api.resend.com', () => ({ status: 422, json: { message: 'invalid to' } }));
    const res = await fn.call({ data: { id: 'r1', quote_id: 'q1' } });
    expect(res.status).toBe(500);
    expect(env.records('QuoteReport')[0].payment_1_email_sent).toBeUndefined();
    expect(env.records('EmailLog')).toEqual([]);
  });

  it('a DocRaptor failure returns 500 and emails no one', async () => {
    const { env, fn } = await setup('sendPaymentVerificationEmail', { secrets: RESEND, users: coordinators(), data: pvData() });
    env.onFetch('docraptor.com', () => ({ status: 400, json: { error: 'bad' } }));
    const res = await fn.call({ data: { id: 'r1', quote_id: 'q1' } });
    expect(res.status).toBe(500);
    expect(env.emails()).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D14: the customer is not put in the same To field as internal staff', async () => {
    const { env } = await verifyP1();
    expect(env.emails()[0].to).toEqual(['customer@example.test']);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D14: re-ticking an already-emailed payment does not resend the letter to the customer', async () => {
    const { env, fn } = await verifyP1();
    await fn.call({ data: { id: 'r1', quote_id: 'q1' } });
    expect(env.emails()).toHaveLength(1);
  });

  // NEW-B8: the coordinator is resolved with the StoreCatalog district fallback
  // (entry.ts:33-42) but the recipients use quote.district only (:26-28). The
  // letter says the coordinator "is copied on this email" while she is not.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-B8: the coordinator named in the letter (found via the store\'s district) is copied on the email', async () => {
    const data = { ...pvData({ district: '', store_number: '7001' }), StoreCatalog: [{ store_number: '7001', district: 'D2' }] };
    const { env } = await verifyP1({ data });
    expect(env.fetchCalls('docraptor.com')[0].json.doc.document_content).toContain('project coordinator Olivia');
    expect(env.emails()[0].to).toContain('olivia@example.test');
  });

  // NEW-B9 (instance of S10): an anonymous caller can pass any quote id plus
  // test_email and receive that customer's verification letter.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-B9: an anonymous caller cannot redirect a customer\'s letter with test_email', async () => {
    const { env } = await verifyP1({ payload: { id: 'r1', quote_id: 'q1', test_email: 'attacker@evil.example' }, callOpts: { anonymous: true } });
    expect(env.emails().flatMap((m) => m.to)).not.toContain('attacker@evil.example');
  });

  // NEW-B10: the letter PDF is base64-encoded with String.fromCharCode(...bytes)
  // (entry.ts:173) — the very pattern the comment at :176-177 warns about for the
  // start guide. A PDF over ~100 KB throws, and no email goes out.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-B10: a 1 MB verification-letter PDF is still emailed', async () => {
    const { env, fn } = await setup('sendPaymentVerificationEmail', { secrets: RESEND, users: coordinators(), data: pvData() });
    env.onFetch('docraptor.com', () => new Response(new Uint8Array(1_000_000).fill(65), { status: 200, headers: { 'content-type': 'application/pdf' } }));
    const res = await fn.call({ data: { id: 'r1', quote_id: 'q1' } });
    expect(res.status).toBe(200);
    expect(env.emails()).toHaveLength(1);
  });
});
