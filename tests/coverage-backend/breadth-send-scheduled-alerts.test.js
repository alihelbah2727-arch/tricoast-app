// Functions covered: staleLadReminder, alertUnsentTradeScopes, checkStalePaymentAction,
//   weeklyEscalationSummary, weeklyDeliveryStartReminder, checkCredentialExpiry,
//   weeklyRepSummaryEmail, materialOrderReminder, sendLeadCleanupReminder,
//   alertOverdueMaterials, dailySummaryEmail, financeWeeklyDigest,
//   alertPurchasingReadiness14Days, alertUnapprovedPO10Days, alertDeliveryRisk7Days,
//   sendMaterialChangeSummary
// Findings referenced: A5 (sender domains), S10 (no caller check), NEW-send-6,
//   NEW-send-7, NEW-send-8, NEW-send-9, NEW-send-10
//
// Plain English: the scheduled reminder/alert emails. For each one the tests
// check WHO gets it (roles, districts, notification rules, global CC list),
// WHAT it says (the right jobs/leads/amounts, nothing extra), the in-app
// notifications and status flags it writes, and that it does not repeat itself
// where it promises not to.
// Synthetic data only. Date is faked to Monday 2026-06-01 10:00 Toronto.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakeBase44, loadFunction, staff, useHarness } from './_helpers.js';

useHarness();
const NOW = new Date('2026-06-01T14:00:00.000Z');
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => vi.useRealTimers());

const hoursAgo = (h) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
const dayStr = (d) => new Date(NOW.getTime() + d * 86_400_000).toISOString().slice(0, 10);
const build = async (name, { user = null, users = [], data = {}, secrets = {} } = {}) => {
  const env = createFakeBase44({ user: user || undefined, users, data, secrets: { RESEND_API_KEY: 're_test_key', DOCRAPTOR_API_KEY: 'dr_key', ...secrets } });
  return { env, fn: await loadFunction(name, env) };
};
const call = (fn, body = {}, user) => fn.call(body, user ? { user } : { anonymous: true });
const mailsTo = (env, addr) => env.emails().filter((e) => e.to.includes(addr));
const disabledRule = (key) => ({ NotificationRule: [{ notification_key: key, enabled: false }] });

// ------------------------------------------------------------- staleLadReminder
describe('staleLadReminder', () => {
  const users = [staff.rep(), staff.rep2(), staff.salesManager(), staff.admin()];
  const leads = () => [
    { id: 'l1', customer_name: 'Alpha Lead', status: 'New', assigned_to_email: 'rep@example.test', assigned_to_name: 'Test Rep', updated_date: hoursAgo(60) },
    { id: 'l2', customer_name: 'Bravo Lead', status: 'Contacted', assigned_to_email: 'rep@example.test', assigned_to_name: 'Test Rep', updated_date: hoursAgo(100) },
    { id: 'l3', customer_name: 'Fresh Lead', status: 'New', assigned_to_email: 'rep2@example.test', updated_date: hoursAgo(2) },
    { id: 'l4', customer_name: 'Sold Lead', status: 'Sold', assigned_to_email: 'rep2@example.test', updated_date: hoursAgo(500) },
    { id: 'l5', customer_name: 'Orphan Lead', status: 'New', updated_date: hoursAgo(500) },
  ];

  it('rep gets a 48h and a 3-day email for their own stale leads; managers get Monday rollup', async () => {
    const { env, fn } = await build('staleLadReminder', { users, data: { Lead: leads() } });
    const res = await call(fn);
    expect(res.json).toMatchObject({ sent: 2, tier_48h: 1, tier_3d: 1, managers_sent: 2, stale_leads: 2 });
    const repMails = mailsTo(env, 'rep@example.test');
    expect(repMails.map((m) => m.subject)).toEqual(['⚠️ 1 Lead Needs Follow-Up (48h)', '🚨 1 Lead Overdue (3+ days)']);
    expect(repMails[0].body).toContain('Alpha Lead');
    expect(repMails[0].body).toContain('2 days');
    expect(repMails[1].body).toContain('Bravo Lead');
    expect(mailsTo(env, 'rep2@example.test')).toEqual([]);
    const rollup = mailsTo(env, 'manager@example.test')[0];
    expect(rollup.subject).toBe('📋 Stale Lead Rollup: 2 leads need follow-up');
    expect(rollup.body).not.toContain('Sold Lead');
    expect(rollup.body).not.toContain('Orphan Lead');
  });

  it('no manager rollup on a Tuesday; a disabled rule silences everyone', async () => {
    vi.setSystemTime(new Date('2026-06-02T14:00:00.000Z'));
    const tue = await build('staleLadReminder', { users, data: { Lead: leads() } });
    expect((await call(tue.fn)).json.managers_sent).toBe(0);
    expect(mailsTo(tue.env, 'manager@example.test')).toEqual([]);

    const off = await build('staleLadReminder', { users, data: { Lead: leads(), ...disabledRule('stale_lad_reminder') } });
    await call(off.fn);
    expect(off.env.emails()).toEqual([]);
  });
});

// -------------------------------------------------------- alertUnsentTradeScopes
describe('alertUnsentTradeScopes', () => {
  const users = [
    staff.scheduling({ assigned_districts: ['GTA'] }),
    staff.scheduling({ id: 'u-sch2', email: 'sched-ottawa@example.test', assigned_districts: ['Ottawa'] }),
    staff.admin(),
  ];
  const quote = (o = {}) => ({
    id: 'q1', quote_number: 'TC-9001', customer_name: 'Sam Sample', status: 'Sold', district: 'gta',
    trade_start_dates: { Plumbing: { type: 'confirmed', date: '2026-06-10' }, Electrical: { type: 'tentative', date: '2026-06-11' } },
    ...o,
  });
  const run = async (data) => {
    const r = await build('alertUnsentTradeScopes', { user: staff.admin(), users, data });
    await r.fn.call({});
    return r;
  };

  it('alerts the district scheduler and admins about a confirmed trade with no scope sent, once per 7 days', async () => {
    const { env, fn } = await run({ Quote: [quote()] });
    const notes = env.records('Notification');
    expect(notes.map((n) => n.user_email).sort()).toEqual(['admin@example.test', 'scheduling@example.test']);
    expect(notes[0].message).toMatch(/^⚠️ Scope not sent for trade: Plumbing\. Sam Sample \(TC-9001\) has a confirmed start date of /);
    expect(notes.some((n) => /Electrical/.test(n.message))).toBe(false);
    await fn.call({});
    expect(env.records('Notification')).toHaveLength(2);
  });

  it('a scope logged as sent (legacy "success" log) suppresses the alert; unauthenticated callers are refused', async () => {
    const { env } = await run({ Quote: [quote()], EmailLog: [{ type: 'scope', status: 'success', quote_id: 'q1', details: JSON.stringify({ trade: 'Plumbing' }) }] });
    expect(env.records('Notification')).toEqual([]);
    const r = await build('alertUnsentTradeScopes', { users, data: { Quote: [quote()] } });
    expect((await r.fn.call({}, { anonymous: true })).status).toBe(401);
  });

  // NEW-send-7: alertUnsentTradeScopes/entry.ts:35 only counts EmailLog rows with
  // status 'success'. Scope emails now go through the Undo Send queue, whose log
  // row ends as 'sent' (shared/emailQueue.ts syncLinkedEmailLog), and the job is
  // stamped in Quote.scope_sent_trades. So every scope sent today is reported as
  // "no scope document has been sent" - schedulers get false alarms on every job.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-send-7: a scope sent through the Undo Send queue does not trigger an "unsent scope" alert', async () => {
    const { env } = await run({
      Quote: [quote({ scope_sent_trades: ['Plumbing'] })],
      EmailLog: [{ type: 'scope', status: 'sent', quote_id: 'q1', details: JSON.stringify({ trade: 'Plumbing', scope_uri: 'private://x' }) }],
    });
    expect(env.records('Notification')).toEqual([]);
  });
});

// ------------------------------------------------------- checkStalePaymentAction
describe('checkStalePaymentAction', () => {
  const users = [staff.scheduling({ assigned_districts: ['gta'] }), staff.admin()];
  const data = () => ({
    QuoteReport: [
      { quote_id: 'q10', payment_1_verified: true, payment_1_email_sent_at: hoursAgo(24 * 10) },
      { quote_id: 'q35', payment_1_verified: true, payment_1_email_sent_at: hoursAgo(24 * 35) },
      { quote_id: 'q65', payment_1_verified: true, payment_1_email_sent_at: hoursAgo(24 * 65) },
      { quote_id: 'q3', payment_1_verified: true, payment_1_email_sent_at: hoursAgo(24 * 3) },
    ],
    Quote: [
      { id: 'q10', status: 'Sold', district: 'GTA', quote_number: 'TC-10', customer_name: 'Ten Days' },
      { id: 'q35', status: 'Sold', district: 'GTA', quote_number: 'TC-35', customer_name: 'Has Start', trade_start_dates: { Labour: '2026-06-20' } },
      { id: 'q65', status: 'Sold', district: 'GTA', quote_number: 'TC-65', customer_name: 'Sixty Five' },
      { id: 'q3', status: 'Sold', district: 'GTA', quote_number: 'TC-3', customer_name: 'Three Days' },
    ],
  });

  it('flags Overdue (5d) and CRITICAL (60d) jobs to the district scheduler; a start date clears the 30/60-day tiers', async () => {
    const { env, fn } = await build('checkStalePaymentAction', { users, data: data() });
    const res = await call(fn);
    expect(res.json).toMatchObject({ emailsSent: 1, notificationsCreated: 2, alertCount: 2 });
    const [mail] = env.emails();
    expect(mail.to).toEqual(['scheduling@example.test']);
    expect(mail.subject).toBe('🚨 CRITICAL Scheduling Alert — 2 job(s) unscheduled');
    expect(mail.body).toContain('TC-65');
    expect(mail.body).toContain('TC-10');
    expect(mail.body).not.toContain('TC-35');
    expect(mail.body).not.toContain('TC-3<');
    expect(env.records('Notification').map((n) => n.message)).toEqual([
      '🚨 CRITICAL: Quote TC-65 (Sixty Five) — 1st payment verified 65 days ago with no scheduling action taken.',
      '⚠️ Overdue: Quote TC-10 (Ten Days) — 1st payment verified 10 days ago with no scheduling action taken.',
    ]);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: jobs with no district', () => {
    it('a job with no district alerts nobody (only district-matched schedulers are notified)', async () => {
      const d = data();
      d.Quote = d.Quote.map((q) => ({ ...q, district: '' }));
      const { env, fn } = await build('checkStalePaymentAction', { users, data: d });
      expect((await call(fn)).json).toMatchObject({ emailsSent: 0, alertCount: 2 });
      expect(env.emails()).toEqual([]);
    });
  });
});

// ------------------------------------------------------- weeklyEscalationSummary
describe('weeklyEscalationSummary', () => {
  const data = () => ({
    Escalation: [
      { status: 'Open', priority: 'Critical', date_raised: '2026-05-30', title: 'Leak' },
      { status: 'Resolved', priority: 'Low', resolved_date: '2026-05-29', date_raised: '2026-05-01' },
    ],
  });

  it('renders the report to PDF and sends the EscalationSummary template with counts to admins', async () => {
    const { env, fn } = await build('weeklyEscalationSummary', { user: staff.admin(), data: data() });
    const res = await fn.call({});
    expect(res.json.success).toBe(true);
    expect(res.json.sent_to).toContain('admin@example.test');
    const send = env.integrationCalls('SendEmail').find((c) => c.args.to === 'admin@example.test').args;
    expect(send).toMatchObject({ template_name: 'EscalationSummary', variables: { open_count: '1', critical_count: '1' } });
    expect(send.attachments[0].filename).toBe('Escalation-Summary-2026-06-01.pdf');
    expect(env.fetchCalls('https://docraptor.com')[0].json.user_credentials).toBe('dr_key');
  });

  it('non-admin 403; DocRaptor failure 502 and nothing sent; disabled rule sends nothing', async () => {
    const pm = await build('weeklyEscalationSummary', { user: staff.pm(), data: data() });
    expect((await pm.fn.call({})).status).toBe(403);
    const bad = await build('weeklyEscalationSummary', { user: staff.admin(), data: data() });
    bad.env.onFetch('https://docraptor.com', () => ({ status: 401, body: 'bad key' }));
    expect((await bad.fn.call({})).status).toBe(502);
    expect(bad.env.emails()).toEqual([]);
    const off = await build('weeklyEscalationSummary', { user: staff.admin(), data: { ...data(), ...disabledRule('escalation_weekly_summary') } });
    expect((await off.fn.call({})).json.message).toMatch(/No recipients/);
    expect(off.env.emails()).toEqual([]);
  });
});

// --------------------------------------------- weeklyDeliveryStartReminder / materialOrderReminder
describe('purchasing reminders (weeklyDeliveryStartReminder, materialOrderReminder)', () => {
  const users = [staff.poOrderer(), staff.admin(), staff.rep()];
  const quotes = () => [
    { id: 'a', status: 'Sold', quote_number: 'TC-A', customer_name: 'Upcoming', customer_delivery_date: dayStr(5), job_start_date: dayStr(3), trade_start_dates: { Labour: { date: dayStr(3) } } },
    { id: 'b', status: 'Sold', quote_number: 'TC-B', customer_name: 'Past', customer_delivery_date: dayStr(-5), job_start_date: dayStr(-2) },
    { id: 'c', status: 'Sent', quote_number: 'TC-C', customer_name: 'Unsold', job_start_date: dayStr(3), trade_start_dates: { Labour: dayStr(3) } },
  ];

  it('weekly reminder: purchasing + admins + global CC get the sold upcoming jobs only, with an order-by date', async () => {
    const { env, fn } = await build('weeklyDeliveryStartReminder', { users, data: { Quote: quotes(), AppSettings: [{ key: 'notification_cc_emails', value: JSON.stringify(['office@example.test']) }] } });
    await call(fn);
    expect(env.emails().map((e) => e.to[0]).sort()).toEqual(['admin@example.test', 'office@example.test', 'po@example.test']);
    const mail = env.emails()[0];
    expect(mail.subject).toBe('[Weekly Reminder] 1 job(s) with upcoming delivery/start dates — Purchasing');
    expect(mail.body).toContain('TC-A');
    expect(mail.body).not.toContain('TC-B');
    expect(mail.body).not.toContain('TC-C');
    expect(env.records('Notification')).toHaveLength(3);
  });

  it('materialOrderReminder: only sold jobs with a trade starting exactly in 3 days, naming the trade', async () => {
    const { env, fn } = await build('materialOrderReminder', { users, data: { Quote: quotes() } });
    const res = await call(fn);
    expect(res.json.message).toBe(`Reminded 2 recipient(s) about 1 project(s) starting on ${dayStr(3)}.`);
    const mail = env.emails()[0];
    expect(mail.subject).toBe(`[Materials Reminder] 1 project starting ${dayStr(3)} — Order materials now`);
    expect(mail.body).toContain('TC-A');
    expect(mail.body).toContain('Labour');
    expect(mail.body).not.toContain('TC-C');
    const off = await build('materialOrderReminder', { users, data: { Quote: quotes(), ...disabledRule('material_order_reminder') } });
    await call(off.fn);
    expect(off.env.emails()).toEqual([]);
  });
});

// --------------------------------------------------------- checkCredentialExpiry
describe('checkCredentialExpiry', () => {
  const users = [staff.dataAdmin(), staff.finance(), staff.admin()];
  const creds = () => [
    { id: 'soon', vendor_name: 'Soon Plumbing', credential_type: 'WSIB', status: 'Active', expiry_date: dayStr(10) },
    { id: 'gone', vendor_name: 'Gone Electric', credential_type: 'Insurance', status: 'Expiring Soon', expiry_date: dayStr(-1) },
    { id: 'none', vendor_name: 'No Expiry Co', status: 'No Expiry', expiry_date: dayStr(-100) },
    { id: 'fine', vendor_name: 'Fine HVAC', status: 'Active', expiry_date: dayStr(200) },
  ];

  it('recomputes statuses, alerts data_admin + finance once, and marks the alerted credentials', async () => {
    const { env, fn } = await build('checkCredentialExpiry', { users, data: { VendorCredential: creds() } });
    const res = await call(fn);
    expect(res.json).toMatchObject({ checked: 4, expiringSoon: 1, expired: 1, alertsSent: 2 });
    const byId = Object.fromEntries(env.records('VendorCredential').map((c) => [c.id, c]));
    expect(byId.soon).toMatchObject({ status: 'Expiring Soon', alert_sent: true });
    expect(byId.gone).toMatchObject({ status: 'Expired', alert_sent: true });
    expect(byId.none.status).toBe('No Expiry');
    expect(byId.fine).toMatchObject({ status: 'Active' });
    expect(byId.fine.alert_sent).toBeUndefined();
    expect(env.emails().map((e) => e.to[0]).sort()).toEqual(['dataadmin@example.test', 'finance@example.test']);
    expect(env.emails()[0].subject).toBe('⚠️ 2 Vendor Credential(s) Expiring or Expired');

    await call(fn);
    expect(env.emails()).toHaveLength(2);
  });

  // A5: sent from Resend's sandbox sender, which only delivers to the Resend
  // account owner - these alerts never reach data_admin/finance.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A5: the credential alert is sent from the verified tricoast-os.com domain', async () => {
    const { env, fn } = await build('checkCredentialExpiry', { users, data: { VendorCredential: creds() } });
    await call(fn);
    expect(env.emails()[0].raw.from).toMatch(/@tricoast-os\.com>$/);
  });

  // NEW-send-8: checkCredentialExpiry/entry.ts:103 sets alert_sent: true even when
  // Resend rejected every send (:96 only logs sendError). With the sandbox sender
  // (A5) every send fails, yet each credential is marked alerted and never
  // alerted again.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-send-8: a rejected alert email does not mark the credential as alerted', async () => {
    const { env, fn } = await build('checkCredentialExpiry', { users, data: { VendorCredential: creds() } });
    env.onFetch('https://api.resend.com', () => ({ status: 403, json: { message: 'You can only send testing emails to your own email address' } }));
    await call(fn);
    expect(env.records('VendorCredential').find((c) => c.id === 'soon').alert_sent).not.toBe(true);
  });

  // NEW-send-9: the row label (checkCredentialExpiry/entry.ts:59) reads the
  // credential's OLD status, so a credential that expired since the last run is
  // listed as "Expiring in <=30 days" instead of "EXPIRED".
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-send-9: a credential that has just expired is labelled EXPIRED in the alert', async () => {
    const { env, fn } = await build('checkCredentialExpiry', { users, data: { VendorCredential: [creds()[1]] } });
    await call(fn);
    expect(env.emails()[0].body).toContain('EXPIRED');
  });
});

// ---------------------------------------------- weeklyRepSummaryEmail / sendLeadCleanupReminder
describe('rep summaries (weeklyRepSummaryEmail, sendLeadCleanupReminder)', () => {
  const users = [staff.rep(), staff.rep2()];
  const quotes = () => [
    { sales_rep_email: 'rep@example.test', status: 'Pending', quote_number: 'TC-P1', customer_name: 'Old Pending', quote_date: dayStr(-10), total: 5000 },
    { sales_rep_email: 'rep@example.test', status: 'Pending', quote_number: 'TC-P2', customer_name: 'New Pending', quote_date: dayStr(-1), total: 3000 },
    { sales_rep_email: 'rep@example.test', status: 'Sent', quote_number: 'TC-S1', customer_name: 'Old Sent', quote_date: dayStr(-10) },
  ];

  it('weeklyRepSummaryEmail: each rep with quotes gets their own pending list; global CC gets a count', async () => {
    const { env, fn } = await build('weeklyRepSummaryEmail', { users, data: { Quote: quotes(), AppSettings: [{ key: 'notification_cc_emails', value: '["office@example.test"]' }] } });
    const res = await call(fn);
    expect(res.json.results).toEqual([{ rep: 'rep@example.test', status: 'sent', pendingCount: 2 }]);
    const [mail] = mailsTo(env, 'rep@example.test');
    expect(mail.subject).toBe('Weekly Summary: 2 Pending Quotes');
    expect(mail.body).toContain('TC-P1');
    expect(mail.body).not.toContain('TC-S1');
    expect(mailsTo(env, 'office@example.test')[0].subject).toBe('[CC] Weekly Rep Summary — 1 reps processed');
  });

  // NEW-send-10: weeklyRepSummaryEmail/entry.ts:34-35 builds the "pending 7+ days"
  // alert from quotes already filtered to status 'Pending' and then requires
  // status 'Sent', so the "Action Required" block can never appear.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-send-10: a quote pending for 10 days produces the "Pending 7+ Days" action block', async () => {
    const { env, fn } = await build('weeklyRepSummaryEmail', { users, data: { Quote: quotes() } });
    await call(fn);
    expect(mailsTo(env, 'rep@example.test')[0].body).toContain('Pending 7+ Days');
  });

  it('sendLeadCleanupReminder: counts open leads per status for each rep, skips reps with none', async () => {
    const { env, fn } = await build('sendLeadCleanupReminder', {
      users,
      data: { Lead: [
        { assigned_to_email: 'rep@example.test', status: 'New' }, { assigned_to_email: 'rep@example.test', status: 'New' },
        { assigned_to_email: 'rep@example.test', status: 'On Hold' }, { assigned_to_email: 'rep@example.test', status: 'Lost' },
        { assigned_to_email: 'rep2@example.test', status: 'Sold' },
      ] },
    });
    const res = await call(fn);
    expect(res.json).toMatchObject({ sent: 1, results: [{ rep: 'rep@example.test', openLeads: 3 }] });
    expect(env.emails()[0].subject).toBe('Monthly Reminder: Clean Up Your Lead Flow (3 open leads)');
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: notification rule switched off', () => {
    it('sendLeadCleanupReminder still emails reps when its notification rule is disabled', async () => {
      const { env, fn } = await build('sendLeadCleanupReminder', { users, data: { Lead: [{ assigned_to_email: 'rep@example.test', status: 'New' }], ...disabledRule('lead_cleanup_reminder') } });
      await call(fn);
      expect(env.emails()).toHaveLength(1);
    });
  });
});

// ---------------------------------------------------------- alertOverdueMaterials
describe('alertOverdueMaterials', () => {
  const data = (extra = {}) => ({
    Quote: [
      { id: 'q1', status: 'Sold', is_active: true, quote_number: 'TC-M1', customer_name: 'Soon Start', job_start_date: new Date(NOW.getTime() + 20 * 3_600_000).toISOString(), project_manager_email: 'PM@example.test' },
      { id: 'q2', status: 'Sold', is_active: true, quote_number: 'TC-M2', job_start_date: dayStr(10), project_manager_email: 'pm@example.test' },
    ],
    MaterialLineItem: [
      { quote_id: 'q1', material: 'Vanity', description: '36in', is_required: true, received_on_site: false },
      { quote_id: 'q1', material: 'Tile', is_required: true, received_on_site: true },
      { quote_id: 'q1', material: 'Optional mirror', is_required: false },
      { quote_id: 'q2', material: 'Tub', is_required: true },
    ],
    ...extra,
  });

  it('emails the PM about required, unreceived materials for jobs starting within 48h only', async () => {
    const { env, fn } = await build('alertOverdueMaterials', { users: [staff.pm()], data: data() });
    const res = await call(fn);
    expect(res.json).toMatchObject({ alerts_sent: 1, alerts: [{ quote_number: 'TC-M1', overdue_count: 1 }] });
    const [mail] = env.emails();
    expect(mail.to).toEqual(['PM@example.test']);
    expect(mail.subject).toBe('⚠️ Required Materials Not Received — Soon Start (TC-M1)');
    expect(mail.body).toContain('Vanity — 36in');
    expect(mail.body).not.toContain('Tile');
    expect(mail.body).not.toContain('Optional mirror');
  });

  it('no alert when the PM is not a user or their role is disabled by the rule', async () => {
    const none = await build('alertOverdueMaterials', { users: [], data: data() });
    expect((await call(none.fn)).json.alerts_sent).toBe(0);
    const off = await build('alertOverdueMaterials', { users: [staff.pm()], data: data({ NotificationRule: [{ notification_key: 'overdue_materials', enabled: true, enabled_roles: ['admin'] }] }) });
    expect((await call(off.fn)).json.alerts_sent).toBe(0);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: repeat alerts', () => {
    it('re-sends the same alert on every run (no "already alerted" record)', async () => {
      const { env, fn } = await build('alertOverdueMaterials', { users: [staff.pm()], data: data() });
      await call(fn);
      await call(fn);
      expect(env.emails()).toHaveLength(2);
    });
  });
});

// --------------------------------------------------------------- dailySummaryEmail
describe('dailySummaryEmail', () => {
  const data = () => ({
    ServiceLineItem: [{ quote_id: 'q1', is_custom: true, approval_status: 'Pending', line_item_name: 'Custom niche' }],
    Quote: [
      { id: 'q1', status: 'Sold', quote_number: 'TC-D1', customer_name: 'Daily One', scope_change_for_scheduling: 'Moved wall' },
      { id: 'q2', status: 'Draft', quote_number: 'TC-D2' },
    ],
    QuoteReport: [
      { quote_id: 'q1', site_visit_date: dayStr(-3), payment_1_amount: 4000, payment_1_date: dayStr(-2), payment_2_amount: 4000, payment_3_amount: 2000 },
      { quote_id: 'q2', site_visit_date: dayStr(-3), payment_1_amount: 999 },
    ],
  });

  it('sends admins the counts: pending custom approvals, unpaid milestones of sold jobs, scope changes', async () => {
    const { env, fn } = await build('dailySummaryEmail', { users: [staff.admin(), staff.rep()], data: data() });
    const res = await call(fn);
    expect(res.json).toMatchObject({ pending_approvals: 1, overdue_payments: 2, scope_changes: 1 });
    const [mail] = env.emails();
    expect(mail.to).toEqual(['admin@example.test']);
    expect(mail.subject).toBe('Daily Summary — 1 Pending Approvals · 2 Overdue Payments · 2026-06-01');
    expect(mail.body).toContain('Custom niche');
    expect(mail.body).toContain('TC-D1');
    expect(mail.body).not.toContain('TC-D2');
  });

  // A5: sent from notifications@tricoastrenovations.ca, not the verified
  // tricoast-os.com domain, so delivery depends on an unverified domain.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A5: the daily summary is sent from the verified tricoast-os.com domain', async () => {
    const { env, fn } = await build('dailySummaryEmail', { users: [staff.admin()], data: data() });
    await call(fn);
    expect(env.emails()[0].raw.from).toMatch(/@tricoast-os\.com>$/);
  });
});

// -------------------------------------------------------------- financeWeeklyDigest
describe('financeWeeklyDigest', () => {
  it('sends finance the unsigned sold jobs and pipeline; refuses a logged-in non-admin', async () => {
    const data = {
      Quote: [
        { status: 'Sold', quote_number: 'TC-F1', customer_name: 'Unsigned Co', total: 20000 },
        { status: 'Sold', quote_number: 'TC-F2', customer_name: 'Signed Co', total: 10000, customer_signature: 'data:x' },
        { status: 'Sold', quote_number: 'TC-F3', customer_name: 'Inactive', total: 99999, is_active: false },
      ],
      VendorCredential: [{ status: 'Expired' }],
    };
    const { env, fn } = await build('financeWeeklyDigest', { users: [staff.finance(), staff.admin()], data });
    const res = await call(fn);
    expect(res.json.sent_to).toEqual(['finance@example.test']);
    const body = env.emails()[0].body;
    expect(body).toContain('TC-F1');
    expect(body).not.toContain('TC-F2');
    expect(body).toContain('$30,000');
    expect(body).not.toContain('Inactive');
    expect((await fn.call({}, { user: staff.finance() })).status).toBe(403);
  });
});

// ------------------------------------------------- purchasing readiness alerts
describe('purchasing readiness alerts (14-day, 10-day PO approval, 7-day delivery risk)', () => {
  const users = [staff.poOrderer(), staff.admin(), staff.finance(), staff.contractAdmin(), staff.rep()];
  const data = (name = 'Risky Job') => ({
    Quote: [
      { id: 'q1', status: 'Sold', quote_number: 'TC-R1', customer_name: name, job_start_date: dayStr(5) },
      { id: 'q2', status: 'Sold', quote_number: 'TC-R2', customer_name: 'Far Job', job_start_date: dayStr(40) },
      { id: 'q3', status: 'Cancelled', quote_number: 'TC-R3', job_start_date: dayStr(2) },
    ],
    MaterialOrder: [{ quote_id: 'q1', approval_status: 'pending_approval', order_number: 'PO-77', total_amount: 6400 }, { quote_id: 'q2', approval_status: 'pending_approval' }],
    MaterialLineItem: [{ quote_id: 'q1', material: 'Tile', received_on_site: false }],
    RoughMaterialList: [],
    MaterialReturn: [],
  });

  it('14-day readiness alert goes to purchasing + admin with the incomplete critical items', async () => {
    const { env, fn } = await build('alertPurchasingReadiness14Days', { users, data: data() });
    await call(fn);
    expect(env.emails().map((e) => e.to[0]).sort()).toEqual(['admin@example.test', 'po@example.test']);
    const mail = env.emails()[0];
    expect(mail.subject).toBe('[Purchasing Alert] 1 job(s) starting within 14 days have incomplete critical items');
    expect(mail.body).toContain('TC-R1');
    expect(mail.body).toContain('Project manager assigned');
    expect(mail.body).not.toContain('TC-R2');
    expect(env.records('Notification')).toHaveLength(2);
  });

  it('10-day unapproved PO alert goes to finance, admin and contract admin with the PO amount', async () => {
    const { env, fn } = await build('alertUnapprovedPO10Days', { users, data: data() });
    await call(fn);
    expect(env.emails().map((e) => e.to[0]).sort()).toEqual(['admin@example.test', 'contracts@example.test', 'finance@example.test']);
    expect(env.emails()[0].body).toContain('PO-77');
    expect(env.emails()[0].body).toContain('$6,400.00');
    expect(env.emails()[0].body).not.toContain('TC-R2');
  });

  it('7-day delivery risk alert lists jobs whose materials are not received', async () => {
    const { env, fn } = await build('alertDeliveryRisk7Days', { users, data: data() });
    await call(fn);
    expect(env.emails()[0].subject).toBe('[Purchasing Alert] 1 job(s) starting within 7 days have unreceived materials');
    const ok = data();
    ok.MaterialLineItem[0].received_on_site = true;
    const r2 = await build('alertDeliveryRisk7Days', { users, data: ok });
    expect((await call(r2.fn)).json.message).toMatch(/^No jobs/);
    expect(r2.env.emails()).toEqual([]);
  });

  // NEW-send-6 (alert copies): the local esc() in alertPurchasingReadiness14Days:20,
  // alertUnapprovedPO10Days:25 and alertDeliveryRisk7Days:20 maps '<' to '<'
  // (entity names lost), so customer names are injected raw into the email.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-send-6: a customer name with markup is escaped in the readiness alert', async () => {
    const { env, fn } = await build('alertPurchasingReadiness14Days', { users, data: data('Pat <img src=x>') });
    await call(fn);
    expect(env.emails()[0].body).not.toContain('<img src=x>');
  });
});

// ------------------------------------------------------- sendMaterialChangeSummary
describe('sendMaterialChangeSummary', () => {
  it('emails purchasing one digest per sold job and clears the pending flags; unsold jobs are cleared silently', async () => {
    const { env, fn } = await build('sendMaterialChangeSummary', {
      users: [staff.poOrderer(), staff.poOrderer({ id: 'u-po2', email: 'PO2@example.test' })],
      data: {
        Quote: [{ id: 'q1', status: 'Sold', quote_number: 'TC-C1', customer_name: 'Change Co' }, { id: 'q2', status: 'Draft' }],
        MaterialLineItemLog: [
          { id: 'g1', quote_id: 'q1', email_pending: true, action: 'updated', description: 'Tile', changes: JSON.stringify({ quantity: { old: 10, new: 12 } }) },
          { id: 'g2', quote_id: 'q1', email_pending: true, action: 'deleted', description: 'Grout' },
          { id: 'g3', quote_id: 'q2', email_pending: true, action: 'created', description: 'Draft line' },
        ],
      },
    });
    const res = await call(fn);
    expect(res.json.message).toBe('Sent 1 summary email(s) covering 3 change(s).');
    expect(env.emails().map((e) => e.to[0]).sort()).toEqual(['po2@example.test', 'po@example.test']);
    const mail = env.emails()[0];
    expect(mail.subject).toBe('[Material Changes] TC-C1 — Change Co (2 updates)');
    expect(mail.body).toContain('Removed');
    expect(mail.body).toContain('12');
    expect(mail.body).not.toContain('Draft line');
    expect(env.records('MaterialLineItemLog').every((l) => l.email_pending === false && l.email_sent === true)).toBe(true);
  });
});
