// Breadth tests: lead follow-up, lead reassignment, payment-verified and
// stale custom-line-item notifications.
//
// Functions covered: notifyLeadNudge, notifyLeadReassigned,
//   notifyPaymentVerification, notifyCustomLineItemStaleApproval.
// Finding IDs: S10 (no caller check), S20 (no-op HTML escaper), plus NEW items
//   found here (see the it.fails tests):
//   NEW-N1 notifyLeadNudge/entry.ts:73-85 — an anonymous {dry_run:true} call returns
//          every "New" lead's customer name, assigned rep email and assignment time.
//   NEW-N2 notifyPaymentVerification/entry.ts:6-201 — no caller check and no
//          idempotency: anyone with a QuoteReport id makes the system email the
//          customer a "deposit verified" confirmation, and every call creates
//          another pair of ActionPins and another set of emails.
//
// Plain English: reps get one reminder per untouched lead (never twice); a
// reassigned lead's new rep is emailed only if they are still the assignee and
// did not assign it to themselves; when a deposit is verified the customer,
// scheduling and purchasing (only in the job's district) are told and to-do pins
// are created; managers hear about custom prices waiting over 48 hours once a day.
//
// Synthetic data only.
import { describe, expect, it } from 'vitest';
import { setup, staff, recipients, daysAgo, useHarness } from './_helpers.js';

useHarness();

const RESEND = { RESEND_API_KEY: 're_test_key' };
const hoursAgo = (h) => new Date(Date.now() - h * 3_600_000).toISOString();

// ---------------------------------------------------------------- notifyLeadNudge
describe('notifyLeadNudge', () => {
  const data = () => ({
    Lead: [
      { id: 'L1', status: 'New', customer_name: 'Cust Stale', assigned_to_email: ' Rep@Example.test ', assigned_to_name: 'Test Rep', assigned_at: hoursAgo(30), phone: '555-0101', store_number: '7001' },
      { id: 'L2', status: 'New', customer_name: 'Cust Fresh', assigned_to_email: 'rep@example.test', assigned_at: hoursAgo(2) },
      { id: 'L3', status: 'New', customer_name: 'Cust Nudged', assigned_to_email: 'rep@example.test', assigned_at: hoursAgo(50), lead_nudge_sent_at: hoursAgo(26) },
      { id: 'L4', status: 'Contacted', customer_name: 'Cust Contacted', assigned_to_email: 'rep@example.test', assigned_at: hoursAgo(50) },
      { id: 'L5', status: 'New', customer_name: 'Cust Unassigned', assigned_at: hoursAgo(50) },
    ],
  });

  it('nudges the rep once per lead still New 24h+ after assignment, logs it, and never again', async () => {
    const { env, fn } = await setup('notifyLeadNudge', { secrets: RESEND, data: data() });
    const res = await fn.call({}, { anonymous: true });
    expect(res.json).toEqual({ success: true, considered: 1, nudged: 1, failed: 0 });
    const [mail] = env.emails();
    expect(mail.to).toEqual(['rep@example.test']);
    expect(mail.subject).toBe('Reminder: Follow up with Cust Stale');
    expect(mail.body).toContain('assigned about 30 hours ago');
    expect(mail.body).toContain('#7001');
    expect(mail.raw.from).toBe('Tri Coast OS <noreply@tricoast-os.com>');
    expect(env.records('Lead').find((l) => l.id === 'L1').lead_nudge_sent_at).toEqual(expect.any(String));
    expect(env.records('EmailLog')[0]).toMatchObject({ status: 'success', details: 'lead_assignment_nudge|lead_id=L1' });

    const again = await fn.call({}, { anonymous: true });
    expect(again.json.nudged).toBe(0);
    expect(env.emails()).toHaveLength(1);
  });

  it('a Resend failure is logged as failed and the lead is NOT marked (so it retries tomorrow)', async () => {
    const { env, fn } = await setup('notifyLeadNudge', { secrets: RESEND, data: data() });
    env.onFetch('https://api.resend.com', () => ({ status: 500, json: { message: 'down' } }));
    const res = await fn.call({}, { anonymous: true });
    expect(res.json).toMatchObject({ nudged: 0, failed: 1 });
    expect(env.records('Lead').find((l) => l.id === 'L1').lead_nudge_sent_at).toBeUndefined();
    expect(env.records('EmailLog')[0]).toMatchObject({ status: 'failed' });
  });

  it('dry run sends nothing and writes nothing', async () => {
    const { env, fn } = await setup('notifyLeadNudge', { secrets: RESEND, user: staff.admin(), data: data() });
    const res = await fn.call({ dry_run: true });
    expect(res.json.considered).toBe(1);
    expect(env.emails()).toEqual([]);
    expect(env.writes()).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-N1: an anonymous dry run does not reveal customer names or rep emails', async () => {
    const { fn } = await setup('notifyLeadNudge', { secrets: RESEND, data: data() });
    const res = await fn.call({ dry_run: true }, { anonymous: true });
    expect(JSON.stringify(res.json ?? {})).not.toContain('Cust Stale');
    expect([401, 403]).toContain(res.status);
  });
});

// ---------------------------------------------------------------- notifyLeadReassigned
describe('notifyLeadReassigned', () => {
  const lead = (o = {}) => ({ id: 'L1', customer_name: 'Cust Moved', assigned_to_email: 'rep2@example.test', assigned_to_name: 'Other Rep', phone: '555-0102', notes: 'Back door', ...o });

  it('validates input: lead_id required; no assignee is a skip', async () => {
    const { env, fn } = await setup('notifyLeadReassigned', { secrets: RESEND, data: { Lead: [lead()] } });
    expect((await fn.call({})).status).toBe(400);
    expect((await fn.call({ lead_id: 'L1' })).json).toMatchObject({ skipped: true, reason: 'no_assignee' });
    expect(env.emails()).toEqual([]);
  });

  it('a stale call for a rep who is no longer the assignee sends nothing', async () => {
    const { env, fn } = await setup('notifyLeadReassigned', { secrets: RESEND, data: { Lead: [lead()] } });
    const res = await fn.call({ lead_id: 'L1', assigned_to_email: 'rep@example.test' });
    expect(res.json.reason).toBe('assignee_changed');
    expect(env.emails()).toEqual([]);
  });

  it('self-assignment sends nothing', async () => {
    const { env, fn } = await setup('notifyLeadReassigned', { secrets: RESEND, data: { Lead: [lead()] } });
    const res = await fn.call({ lead_id: 'L1', assigned_to_email: 'REP2@example.test', assigned_by_email: 'rep2@example.test' });
    expect(res.json.reason).toBe('self_assignment');
    expect(env.emails()).toEqual([]);
  });

  it('emails the new rep with the assigner on CC and as reply-to, stamps assigned_at and the sent marker', async () => {
    const { env, fn } = await setup('notifyLeadReassigned', {
      secrets: RESEND,
      data: { Lead: [lead()], AppSettings: [{ key: 'notification_cc_emails', value: JSON.stringify(['cc@example.test', 'rep2@example.test']) }] },
    });
    const res = await fn.call({ lead_id: 'L1', assigned_to_email: 'Rep2@Example.test', assigned_by_email: 'manager@example.test' });
    expect(res.json).toEqual({ success: true, notified: 'rep2@example.test' });
    const [mail] = env.emails();
    expect(mail.to).toEqual(['rep2@example.test']);
    expect(mail.cc).toEqual(['manager@example.test', 'cc@example.test']);
    expect(mail.raw.reply_to).toBe('manager@example.test');
    expect(mail.subject).toBe('New Lead Assigned: Cust Moved');
    expect(mail.body).toContain('by manager@example.test');
    expect(mail.body).toContain('Back door');
    const saved = env.records('Lead')[0];
    expect(saved.assigned_at).toEqual(expect.any(String));
    expect(saved.assignment_email_sent_at).toEqual(expect.any(String));
    expect(env.records('EmailLog')[0]).toMatchObject({ status: 'success', sent_by_email: 'manager@example.test' });
  });

  it('a Resend failure returns 500, logs failed, and leaves no sent marker', async () => {
    const { env, fn } = await setup('notifyLeadReassigned', { secrets: RESEND, data: { Lead: [lead()] } });
    env.onFetch('https://api.resend.com', () => ({ status: 422, json: { message: 'bad' } }));
    const res = await fn.call({ lead_id: 'L1', assigned_to_email: 'rep2@example.test' });
    expect(res.status).toBe(500);
    expect(env.records('Lead')[0].assignment_email_sent_at).toBeUndefined();
    expect(env.records('EmailLog')[0].status).toBe('failed');
  });
});

// ---------------------------------------------------------------- notifyPaymentVerification
describe('notifyPaymentVerification', () => {
  const data = (quote = {}) => ({
    Quote: [{ id: 'q1', quote_number: 'TC-1100', customer_name: 'Cust Deposit', customer_email: 'cust@example.test', district: 'Ottawa', ...quote }],
    QuoteReport: [{ id: 'r1', quote_id: 'q1', payment_1_amount: 4520.5 }],
    AppSettings: [
      { key: 'payment_notification_emails', value: JSON.stringify(['exec@example.test']) },
      { key: 'notification_cc_emails', value: JSON.stringify(['cc@example.test']) },
    ],
  });
  const users = () => [
    staff.scheduling({ full_name: 'olivia.test', assigned_districts: ['Ottawa'], data: { assigned_districts: ['Ottawa'], phone: '555-0200', cell: '555-0201' } }),
    staff.scheduling({ id: 'u-sch2', email: 'sched2@example.test', assigned_districts: ['GTA'] }),
    staff.poOrderer(),
    staff.rep(),
  ];

  it('400 without an id, 404 for an unknown report', async () => {
    const { fn } = await setup('notifyPaymentVerification', { data: data() });
    expect((await fn.call({ data: {} })).status).toBe(400);
    expect((await fn.call({ data: { id: 'nope' } })).status).toBe(404);
  });

  it('emails customer (deposit amount + district coordinator), district scheduler, PO, execs, CC; creates both action pins', async () => {
    const { env, fn } = await setup('notifyPaymentVerification', { user: staff.finance(), users: users(), data: data() });
    const res = await fn.call({ data: { id: 'r1' } });
    expect(res.json).toEqual({ success: true, notified: 2, customer_notified: true, executives_notified: 1 });
    expect(recipients(env).sort()).toEqual(['cc@example.test', 'cust@example.test', 'exec@example.test', 'po@example.test', 'scheduling@example.test']);
    const cust = env.emails().find((e) => e.to.includes('cust@example.test'));
    expect(cust.subject).toBe('Payment Confirmation: Quote TC-1100');
    expect(cust.body).toContain('$4520.50');
    expect(cust.body).toContain('Olivia');
    expect(cust.body).toContain('555-0201');
    const pins = env.records('ActionPin');
    expect(pins.map((p) => p.item_id).sort()).toEqual(['p1-purchasing-q1', 'p1-scheduling-q1']);
    expect(pins.find((p) => p.item_id === 'p1-purchasing-q1').target_roles).toEqual(['po_orderer']);
    expect(env.records('Notification').map((n) => n.user_email).sort()).toEqual(['po@example.test', 'scheduling@example.test']);
    expect(env.records('EmailLog')[0]).toMatchObject({ type: 'payment_verification', recipient_email: 'cust@example.test', quote_id: 'q1' });
  });

  it('no customer email: internal staff still told, no customer log', async () => {
    const { env, fn } = await setup('notifyPaymentVerification', { user: staff.finance(), users: users(), data: data({ customer_email: null }) });
    const res = await fn.call({ event: { entity_id: 'r1' } });
    expect(res.json.customer_notified).toBe(false);
    expect(env.records('EmailLog')).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-N2: an anonymous caller cannot make the system email the customer a deposit confirmation', async () => {
    const { env, fn } = await setup('notifyPaymentVerification', { users: users(), data: data() });
    const res = await fn.call({ data: { id: 'r1' } }, { anonymous: true });
    expect(recipients(env)).not.toContain('cust@example.test');
    expect([401, 403]).toContain(res.status);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: is a repeat verification call a no-op?', () => {
    it('a second call re-emails the customer and creates a second pair of action pins', async () => {
      const { env, fn } = await setup('notifyPaymentVerification', { user: staff.finance(), users: users(), data: data() });
      await fn.call({ data: { id: 'r1' } });
      await fn.call({ data: { id: 'r1' } });
      expect(recipients(env).filter((r) => r === 'cust@example.test')).toHaveLength(2);
      expect(env.records('ActionPin')).toHaveLength(4);
    });
  });
});

// ---------------------------------------------------------------- notifyCustomLineItemStaleApproval
describe('notifyCustomLineItemStaleApproval', () => {
  const data = () => ({
    Quote: [{ id: 'q1', quote_number: 'TC-1200', customer_name: 'Cust Custom' }],
    ServiceLineItem: [
      { id: 's1', quote_id: 'q1', line_item_name: 'Custom niche', is_custom: true, approval_status: 'Pending', created_date: daysAgo(3) },
      { id: 's2', quote_id: 'q1', line_item_name: 'Fresh custom', is_custom: true, approval_status: 'Pending', created_date: hoursAgo(5) },
      { id: 's3', quote_id: 'q1', line_item_name: 'Approved custom', is_custom: true, approval_status: 'Approved', created_date: daysAgo(5) },
    ],
  });

  it('alerts admins and sales managers (not reps) about items pending >48h, marks them, and skips the rest of the day', async () => {
    const { env, fn } = await setup('notifyCustomLineItemStaleApproval', { users: [staff.admin(), staff.salesManager(), staff.rep()], data: data() });
    const res = await fn.call({}, { anonymous: true });
    expect(res.json).toMatchObject({ success: true, staleCount: 1, notified: 2 });
    expect(recipients(env).sort()).toEqual(['admin@example.test', 'manager@example.test']);
    const [mail] = env.emails();
    expect(mail.subject).toContain('1 Item(s) Over 48 Hours');
    expect(mail.body).toContain('Custom niche');
    expect(mail.body).toContain('Quote TC-1200');
    expect(mail.body).not.toContain('Fresh custom');
    expect(env.records('ServiceLineItem').find((l) => l.id === 's1').stale_notified_at).toEqual(expect.any(String));
    expect(env.records('Notification')).toHaveLength(2);

    const again = await fn.call({}, { anonymous: true });
    expect(again.json.message).toBe('Already notified today for all stale items');
    expect(env.emails()).toHaveLength(2);
  });

  it('nothing pending: no email', async () => {
    const { env, fn } = await setup('notifyCustomLineItemStaleApproval', { users: [staff.admin()], data: { ServiceLineItem: [] } });
    expect((await fn.call({}, { anonymous: true })).json.message).toBe('No pending custom line items');
    expect(env.emails()).toEqual([]);
  });
});
