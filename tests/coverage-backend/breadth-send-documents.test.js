// Functions covered: sendQuoteFollowUp, sendSignedContractNotification, sendMaterialListEmail,
//   sendSoftwareUpdate, sendConsultantUploadedInvoice, sendBackupTestNotification,
//   sendOnboardingEmail, sendRoughMaterialsEmail
// Findings referenced: S10 (no caller check), S17 (kill switch covers few senders),
//   D37 (signed-contract email built from live data, no login), M15 (commission
//   billed from the "paid" field)
//
// Plain English: emails that carry documents or money figures: the automatic
// 24-hour quote follow-up to customers, the signed-contract PDF to rep and
// customer, the finish-material list PDF, the staff software-update blast, the
// consultant's uploaded commission report, the backup-alert delivery test, and
// direct onboarding / rough-materials emails. Tests check recipients, content,
// once-only rules, refusals and what is logged.
// Synthetic data only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeBase44, loadFunction, staff, useHarness } from './_helpers.js';

useHarness();
const NOW = new Date('2026-06-01T14:00:00.000Z'); // a Monday
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

const hoursAgo = (h) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
const SECRETS = { RESEND_API_KEY: 're_test_key', DOCRAPTOR_API_KEY: 'dr_key' };
const build = async (name, { user, users = [], data = {}, secrets = SECRETS } = {}) => {
  const env = createFakeBase44({ user, users, data, secrets });
  return { env, fn: await loadFunction(name, env) };
};
const killSwitch = { SecuritySettings: [{ setting_key: 'emergency_kill_switch', setting_value: '{"armed":true}' }] };

// --------------------------------------------------------------- sendQuoteFollowUp
describe('sendQuoteFollowUp (automatic 24h customer follow-up)', () => {
  const quote = (o = {}) => ({
    id: 'q1', status: 'Sent', quote_number: 'TC-FU1', customer_name: 'Sam Sample', customer_email: 'Sam@Example.test',
    sales_rep_name: 'Test Rep', sales_rep_email: 'rep@example.test', sales_rep_phone: '555-0199', last_sent_at: hoursAgo(30), ...o,
  });

  it('follows up once on a quote sent 24h-7d ago with no views or replies, and confirms to the rep', async () => {
    const { env, fn } = await build('sendQuoteFollowUp', {
      data: {
        Quote: [
          quote(),
          quote({ id: 'q-new', last_sent_at: hoursAgo(5) }),
          quote({ id: 'q-old', last_sent_at: hoursAgo(24 * 9) }),
          quote({ id: 'q-viewed' }),
          quote({ id: 'q-replied' }),
          quote({ id: 'q-sold', status: 'Sold' }),
        ],
        QuoteView: [{ quote_id: 'q-viewed' }],
        EmailLog: [{ quote_id: 'q-replied', type: 'inbound', direction: 'inbound' }],
        QuoteSendSnapshot: [{ quote_id: 'q1', version_number: 1, token: 'tok-v1' }],
      },
    });
    const res = await fn.call({}, { anonymous: true });
    expect(res.json).toMatchObject({ sent: 1, skipped: { ageRange: 2, engaged: 1, replied: 1 } });
    const [toCustomer, toRep] = env.emails();
    expect(toCustomer).toMatchObject({ to: ['sam@example.test'], subject: 'Following up on your quote from Tri Coast Renovations (TC-FU1)' });
    expect(toCustomer.raw.from).toBe('Test Rep <noreply@tricoast-os.com>');
    expect(toCustomer.raw.reply_to).toMatch(/^reply\+quote\.q1\./);
    expect(toRep).toMatchObject({ to: ['rep@example.test'], subject: 'Auto follow-up sent: Sam Sample (#TC-FU1)' });
    expect(env.records('EmailLog').filter((l) => l.details === 'auto_quote_follow_up')).toHaveLength(1);

    await fn.call({}, { anonymous: true });
    expect(env.emails()).toHaveLength(2);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: failed follow-ups', () => {
    it('a Resend failure is logged with the follow-up marker, so the follow-up is never retried', async () => {
      const { env, fn } = await build('sendQuoteFollowUp', { data: { Quote: [quote()] } });
      env.onFetch('https://api.resend.com', () => ({ status: 500, body: 'down' }));
      expect((await fn.call({}, { anonymous: true })).json.skipped.sendError).toBe(1);
      env.onFetch('https://api.resend.com', () => ({ json: { id: 'ok' } }));
      const again = await fn.call({}, { anonymous: true });
      expect(again.json).toMatchObject({ sent: 0, skipped: { alreadySent: 1 } });
    });
  });

  // S10: anyone on the internet can trigger customer-facing emails (no caller check).
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S10: an anonymous caller without the workflow secret cannot trigger customer follow-ups', async () => {
    const { env, fn } = await build('sendQuoteFollowUp', { data: { Quote: [quote()] } });
    await fn.call({}, { anonymous: true });
    expect(env.emails()).toEqual([]);
  });

  // S17: the emergency kill switch is not consulted by this sender.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S17: with the kill switch armed no customer follow-up is sent', async () => {
    const { env, fn } = await build('sendQuoteFollowUp', { data: { Quote: [quote()], ...killSwitch } });
    await fn.call({}, { anonymous: true });
    expect(env.emails()).toEqual([]);
  });
});

// ------------------------------------------------- sendSignedContractNotification
describe('sendSignedContractNotification', () => {
  const data = () => ({
    Quote: [{
      id: 'q-s', quote_number: 'TC-SC1', customer_name: 'Sam Sample', customer_email: 'Sam@Example.test', customer_address: '1 Test Street',
      sales_rep_name: 'Test Rep', sales_rep_email: 'Rep@Example.test', renovation_type: '3PC Bathroom', region: 'Ontario',
      subtotal: 10000, tax_rate: 13, tax_amount: 1300, total: 11300, status: 'Sold',
      customer_signature: 'data:image/png;base64,AAAA', customer_signature_date: '2026-05-30',
    }],
    ServiceLineItem: [{ quote_id: 'q-s', service_type: 'Labour', line_item_name: 'Live demolition line', unit_price: 10000, total_price: 10000, quantity: 1 }],
    MaterialLineItem: [],
  });

  it('emails the rep and the customer the signed contract PDF built for this quote', async () => {
    const { env, fn } = await build('sendSignedContractNotification', { data: data() });
    const res = await fn.call({ event: { entity_id: 'q-s' } }, { anonymous: true });
    expect(res.json).toMatchObject({ success: true });
    const [rep, customer] = env.emails();
    expect(rep).toMatchObject({ to: ['rep@example.test'], subject: '🎉 Contract Signed – Sam Sample – TC-SC1' });
    expect(rep.body).toContain('$11,300.00');
    expect(customer).toMatchObject({ to: ['sam@example.test'], subject: 'Your Signed Contract – 3PC Bathroom – TC-SC1' });
    for (const m of [rep, customer]) expect(m.raw.attachments.map((a) => a.filename)).toEqual(['signed-contract-TC-SC1.pdf']);
    expect(env.fetchCalls('https://docraptor.com')).toHaveLength(1);
  });

  it('skips a quote with no customer signature and 404s an unknown one', async () => {
    const d = data();
    delete d.Quote[0].customer_signature;
    const { env, fn } = await build('sendSignedContractNotification', { data: d });
    expect((await fn.call({ quote_id: 'q-s' }, { anonymous: true })).json).toEqual({ skipped: true, reason: 'No customer signature yet' });
    expect((await fn.call({ quote_id: 'nope' }, { anonymous: true })).status).toBe(404);
    expect((await fn.call({}, { anonymous: true })).status).toBe(400);
    expect(env.emails()).toEqual([]);
  });

  describe('CURRENT BEHAVIOUR — D37: the "signed contract" is rebuilt from live data at send time', () => {
    it('a line edited after signing appears in the emailed signed-contract PDF', async () => {
      const { env, fn } = await build('sendSignedContractNotification', { data: data() });
      env.store.patch('ServiceLineItem', env.records('ServiceLineItem')[0].id, { line_item_name: 'Edited after signing' });
      await fn.call({ quote_id: 'q-s' }, { anonymous: true });
      expect(env.fetchCalls('https://docraptor.com')[0].json.doc.document_content).toContain('Edited after signing');
    });
  });

  // D37 / S10: no login or secret check - any anonymous call re-sends the signed
  // contract (with the customer's address and price) to the customer and rep.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D37: an anonymous call with a quote id does not (re)send the signed contract', async () => {
    const { env, fn } = await build('sendSignedContractNotification', { data: data() });
    await fn.call({ quote_id: 'q-s' }, { anonymous: true });
    expect(env.emails()).toEqual([]);
  });
});

// ------------------------------------------------------------ sendMaterialListEmail
describe('sendMaterialListEmail (finish material list PDF to customer)', () => {
  const data = () => ({
    Quote: [{ id: 'q-m', quote_number: 'TC-ML1', customer_name: 'Sam Sample', sales_rep_phone: '555-0199' }],
    MaterialLineItem: [
      { quote_id: 'q-m', material: 'Floor tile', sku: 'T-1', quantity: 10, unit_price: 4.5 },
      { quote_id: 'q-m', material: 'Vanity', material_allowance: 800, price_per_unit_sold: 950, quantity: 1 },
      { quote_id: 'q-m', material: '   ' },
    ],
  });

  it('emails the PDF to the customer + extras with the sender CC\'d, AFS variance shown, logs and stamps last_sent_at', async () => {
    const { env, fn } = await build('sendMaterialListEmail', { user: staff.rep(), data: data() });
    const res = await fn.call({ quoteId: 'q-m', toEmail: 'Sam@Example.test', extraEmails: ['partner@example.test'], message: 'Your list' });
    expect(res.status).toBe(200);
    const [mail] = env.emails();
    expect(mail).toMatchObject({ to: ['sam@example.test', 'partner@example.test'], cc: ['rep@example.test'], subject: 'Material List – TC-ML1' });
    expect(mail.raw.attachments[0].filename).toBe('material-list-TC-ML1.pdf');
    const pdf = env.fetchCalls('https://docraptor.com')[0].json.doc.document_content;
    expect(pdf).toContain('Floor tile');
    expect(pdf).toContain('$4.50');
    expect(pdf).toContain('+$150.00'); // (950 - 800) x 1
    expect(env.records('EmailLog')[0]).toMatchObject({ status: 'success', details: 'Material list sent to customer (2 items)' });
    expect(env.records('Quote')[0].last_sent_at).toBe(NOW.toISOString());
  });

  it('hidePrices removes every price and the variance column', async () => {
    const { env, fn } = await build('sendMaterialListEmail', { user: staff.rep(), data: data() });
    await fn.call({ quoteId: 'q-m', toEmail: 'sam@example.test', hidePrices: true });
    const pdf = env.fetchCalls('https://docraptor.com')[0].json.doc.document_content;
    expect(pdf).not.toContain('$4.50');
    expect(pdf).not.toContain('Variance');
    expect(env.records('EmailLog')[0].details).toBe('Material list sent to customer (2 items, prices hidden)');
  });

  it('refuses missing fields / unknown quote; a Resend failure is logged as failed', async () => {
    const { env, fn } = await build('sendMaterialListEmail', { user: staff.rep(), data: data() });
    expect((await fn.call({ quoteId: 'q-m' })).status).toBe(400);
    expect((await fn.call({ quoteId: 'x', toEmail: 'a@example.test' })).status).toBe(404);
    env.onFetch('https://api.resend.com', () => ({ status: 422, body: 'bad' }));
    expect((await fn.call({ quoteId: 'q-m', toEmail: 'a@example.test' })).status).toBe(500);
    expect(env.records('EmailLog')[0]).toMatchObject({ status: 'failed', error_details: 'bad' });
    expect(env.records('Quote')[0].last_sent_at).toBeUndefined();
  });
});

// ----------------------------------------------------------------- sendSoftwareUpdate
describe('sendSoftwareUpdate (admin update blast to staff)', () => {
  const users = [staff.admin(), staff.rep(), staff.rep2(), staff.subcontractor()];

  it('targets roles when given, logs the send and refuses non-admins', async () => {
    const { env, fn } = await build('sendSoftwareUpdate', { user: staff.admin(), users: users.slice(1) });
    const res = await fn.call({ subject: 'v2 is live', message: '<p>New quote builder</p>', version: '2.0', targetRoles: ['user'] });
    expect(res.json).toMatchObject({ success: true, count: 2, failed: 0 });
    const [mail] = env.emails();
    expect(mail.to.sort()).toEqual(['rep2@example.test', 'rep@example.test']);
    expect(mail.raw.reply_to).toBe('admin@example.test');
    expect(mail.body).toContain('v2.0');
    expect(env.records('SystemUpdateLog')[0]).toMatchObject({ target_audience: 'roles', recipient_count: 2, success_count: 2, sent_by_email: 'admin@example.test' });

    const rep = await build('sendSoftwareUpdate', { user: staff.rep() });
    expect((await rep.fn.call({ subject: 's', message: 'm' })).status).toBe(403);
    expect((await fn.call({ subject: 's' })).status).toBe(400);
  });

  it('a failed batch is counted as failed, not sent', async () => {
    const { env, fn } = await build('sendSoftwareUpdate', { user: staff.admin(), users: users.slice(1) });
    env.onFetch('https://api.resend.com', () => ({ status: 500, body: 'x' }));
    expect((await fn.call({ subject: 's', message: 'm' })).json).toMatchObject({ count: 0, failed: 4 });
    expect(env.records('SystemUpdateLog')[0].failure_count).toBe(4);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: recipients visible to each other', () => {
    it('everyone (staff and subcontractors) is put in one visible To: list, so each sees all addresses', async () => {
      const { env, fn } = await build('sendSoftwareUpdate', { user: staff.admin(), users: users.slice(1) });
      await fn.call({ subject: 's', message: 'm' });
      expect(env.emails()[0].to).toEqual(expect.arrayContaining(['sub@example.test', 'rep@example.test', 'admin@example.test']));
    });
  });
});

// ------------------------------------------------- sendConsultantUploadedInvoice
describe('sendConsultantUploadedInvoice (consultant uploads own commission report)', () => {
  const data = (report = {}) => ({
    QuoteReport: [{ id: 'r1', quote_id: 'q1', payment_1_verified: true, payment_1_date: '2026-05-28', commission_paid_1: 720, ...report }],
    Quote: [{ id: 'q1', quote_number: 'TC-CI1', customer_name: 'Sam Sample', sales_rep_email: 'Rep@Example.test', sales_rep_name: 'Test Rep' }],
  });
  const body = { report_id: 'r1', payment_num: 1, invoice_file_url: 'https://fake-files.test/inv.pdf' };

  it('sends the report to finance + admins, a copy to the consultant, marks P1 billed and notifies the office', async () => {
    const { env, fn } = await build('sendConsultantUploadedInvoice', { user: staff.rep({ gst_number: 'GST-TEST-1' }), users: [staff.finance(), staff.admin()], data: data() });
    const res = await fn.call(body);
    expect(res.json).toMatchObject({ success: true, commission_amount: 720, recipients: ['finance@example.test', 'admin@example.test'] });
    const subject = 'Commission Report (Uploaded) — Payment 1 (40% deposit) — Quote TC-CI1 — Sam Sample';
    expect(env.emails().map((e) => [e.to[0], e.subject])).toEqual([
      ['finance@example.test', subject], ['admin@example.test', subject], ['rep@example.test', `[Copy] ${subject}`],
    ]);
    expect(env.emails()[0].body).toContain('$720.00');
    expect(env.emails()[0].body).toContain('GST-TEST-1');
    expect(env.records('QuoteReport')[0]).toMatchObject({ commission_billed_1: true, commission_invoice_url_1: 'https://fake-files.test/inv.pdf', commission_billed_1_date: NOW.toISOString() });
    expect(env.records('Notification')).toHaveLength(2);
  });

  it('is idempotent and refuses: other rep\'s job (403), unverified payment (400), bad milestone (400), closed pay week (403)', async () => {
    const billed = await build('sendConsultantUploadedInvoice', { user: staff.rep(), users: [staff.finance()], data: data({ commission_billed_1: true }) });
    expect((await billed.fn.call(body)).json).toMatchObject({ already_billed: true });
    expect(billed.env.emails()).toEqual([]);

    const other = await build('sendConsultantUploadedInvoice', { user: staff.rep2(), data: data() });
    expect((await other.fn.call(body)).status).toBe(403);
    const unverified = await build('sendConsultantUploadedInvoice', { user: staff.rep(), data: data({ payment_1_verified: false }) });
    expect((await unverified.fn.call(body)).status).toBe(400);
    expect((await unverified.fn.call({ ...body, payment_num: 4 })).status).toBe(400);

    vi.setSystemTime(new Date('2026-06-02T14:00:00.000Z')); // Tuesday of a pay week
    const closed = await build('sendConsultantUploadedInvoice', {
      user: staff.rep(), data: { ...data(), AppSettings: [{ key: 'consultant_billing_anchor_monday', value: '2026-06-01' }] },
    });
    const res = await closed.fn.call(body);
    expect(res.status).toBe(403);
    expect(res.json).toMatchObject({ billing_closed: true });
    expect(closed.env.writes('QuoteReport')).toEqual([]);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: commission amount source (M15, rule 10)', () => {
    it('bills commission_paid_N (what finance recorded as paid), not what is owed: $0 when finance has not entered it', async () => {
      const { env, fn } = await build('sendConsultantUploadedInvoice', { user: staff.rep(), users: [staff.finance()], data: data({ commission_paid_1: undefined, commission_owed_1: 720 }) });
      expect((await fn.call(body)).json.commission_amount).toBe(0);
      expect(env.emails()[0].body).toContain('$0.00');
    });
  });
});

// ------------------------------------------------------ sendBackupTestNotification
describe('sendBackupTestNotification', () => {
  it('sends one clearly-labelled TEST email per admin and audits the outcome', async () => {
    const { env, fn } = await build('sendBackupTestNotification', { user: staff.admin(), users: [staff.admin({ id: 'a2', email: 'Admin2@example.test' }), staff.rep()] });
    const res = await fn.call({});
    expect(res.json).toMatchObject({ ok: true, sent: 2, total: 2, recipients: ['admin@example.test', 'admin2@example.test'] });
    expect(env.emails().every((e) => e.subject.startsWith('TEST — '))).toBe(true);
    expect(env.records('BackupAuditLog')[0]).toMatchObject({ event: 'notification_test_sent', severity: 'info', actor_email: 'admin@example.test' });
  });

  it('every send failing is audited as an error; non-admin refused', async () => {
    const env = createFakeBase44({ user: staff.admin(), integrations: { SendEmail: () => { throw new Error('mail down'); } } });
    const fn = await loadFunction('sendBackupTestNotification', env);
    const res = await fn.call({});
    expect(res.json).toMatchObject({ ok: false, sent: 0, failures: ['admin@example.test: mail down'] });
    expect(env.records('BackupAuditLog')[0]).toMatchObject({ event: 'notification_test_failed', severity: 'error' });
    const pm = await build('sendBackupTestNotification', { user: staff.pm() });
    expect((await pm.fn.call({})).status).toBe(403);
  });
});

// ------------------------------------------- sendOnboardingEmail / sendRoughMaterialsEmail
describe('direct senders: sendOnboardingEmail, sendRoughMaterialsEmail', () => {
  it('sendOnboardingEmail sends to the subcontractor with the sender CC\'d and logs it', async () => {
    const { env, fn } = await build('sendOnboardingEmail', { user: staff.scheduling() });
    const res = await fn.call({ to: 'New.Sub@Example.test', subject: 'Welcome', body: '<p>Docs attached</p>', subcontractor_name: 'New Sub Co' });
    expect(res.json).toEqual({ success: true, id: 'fake-email-id' });
    expect(env.emails()[0]).toMatchObject({ to: ['new.sub@example.test'], cc: ['scheduling@example.test'], subject: 'Welcome' });
    expect(env.records('EmailLog')[0]).toMatchObject({ status: 'success', details: 'Onboarding email sent directly to New Sub Co' });
    expect((await fn.call({ to: 'x@example.test' })).status).toBe(400);
  });

  it('sendRoughMaterialsEmail sends the report with CCs and logs all recipients', async () => {
    const { env, fn } = await build('sendRoughMaterialsEmail', { user: staff.pm() });
    const res = await fn.call({ to: 'Supplier@Example.test', cc: 'office@example.test', subject: 'Rough materials TC-1', htmlBody: '<table>2x4 x 20</table>' });
    expect(res.json.ok).toBe(true);
    const [mail] = env.emails();
    expect(mail).toMatchObject({ to: ['supplier@example.test'], cc: ['office@example.test', 'pm@example.test'] });
    expect(mail.body).toContain('2x4 x 20');
    expect(env.records('EmailLog')[0].recipients).toBe('supplier@example.test, office@example.test');
    expect((await fn.call({ to: 'a@example.test' })).status).toBe(400);
  });

  // S17: neither direct sender checks the emergency kill switch.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S17: with the kill switch armed sendOnboardingEmail sends nothing', async () => {
    const { env, fn } = await build('sendOnboardingEmail', { user: staff.scheduling(), data: killSwitch });
    await fn.call({ to: 'sub@example.test', subject: 'Welcome', body: 'x' });
    expect(env.emails()).toEqual([]);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: who may send direct emails (S5-adjacent)', () => {
    it('any logged-in account, even a subcontractor, can send arbitrary HTML to any address from noreply@tricoast-os.com', async () => {
      const { env, fn } = await build('sendRoughMaterialsEmail', { user: staff.subcontractor() });
      await fn.call({ to: 'anyone@outside.example.test', subject: 'Invoice', htmlBody: '<a href="https://phish.example.test">Pay</a>' });
      expect(env.emails()[0]).toMatchObject({ to: ['anyone@outside.example.test'] });
      expect(env.emails()[0].raw.from).toBe('Test Sub <noreply@tricoast-os.com>');
    });
  });
});
