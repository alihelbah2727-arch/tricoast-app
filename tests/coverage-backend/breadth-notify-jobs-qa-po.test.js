// Breadth tests: job / QA / purchasing notifications.
//
// Functions covered: notifyUnacceptedJobs, notifyQABug, notifyPOOrderers,
//   notifyUpcomingTaskDue, notifyPaymentMilestones.
// Finding IDs: A5 (sender domains that differ from the verified tricoast-os.com),
//   S10 (automation targets with no caller check).
//
// Plain English: these tests check who gets each reminder email (contractors,
// scheduling staff scoped by district, IT managers, PO orderers, finance), what
// the email says (job numbers, amounts, dates), that "already sent" markers are
// written so a reminder isn't repeated, and that switches in settings (QA
// settings, notification rules) actually stop the email.
//
// Synthetic data only.
import { describe, expect, it } from 'vitest';
import { setup, staff, recipients, useHarness } from './_helpers.js';

useHarness();

const RESEND = { RESEND_API_KEY: 're_test_key' };
const localDate = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
// Local noon as an ISO string: timezone-safe for code that does new Date(x).setHours(0).
const localNoonIso = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setHours(12, 0, 0, 0);
  return d.toISOString();
};

// ---------------------------------------------------------------- notifyUnacceptedJobs
describe('notifyUnacceptedJobs', () => {
  const data = () => ({
    Quote: [
      { id: 'q1', quote_number: 'TC-5001', status: 'Sold', customer_name: 'Cust One', district: 'Ottawa', trade_contractors: { plumbing: 'Pipe Co', electrical: '' } },
      { id: 'q2', quote_number: 'TC-5002', status: 'Sold Paid in Full', customer_name: 'Cust Two', district: 'GTA', trade_contractors: { labour: 'Pipe Co', tile: 'Tile Pros' } },
      { id: 'q3', quote_number: 'TC-5003', status: 'Sold', customer_name: 'Cust Three', job_accepted_by_contractor: true, trade_contractors: { labour: 'Pipe Co' } },
      { id: 'q4', quote_number: 'TC-5004', status: 'Sent', customer_name: 'Cust Four', trade_contractors: { labour: 'Pipe Co' } },
      { id: 'q5', quote_number: 'TC-5005', status: 'Sold', customer_name: 'Cust Five', trade_contractors: {} },
    ],
    Subcontractor: [
      { name: 'Pipe Co', email: 'pipe@example.test' },
      { name: 'Tile Pros', contacts: [{ email: 'tile@example.test' }] },
    ],
  });

  it('refuses an anonymous caller', async () => {
    const { env, fn } = await setup('notifyUnacceptedJobs', { secrets: RESEND, data: data() });
    const res = await fn.call({}, { anonymous: true });
    expect(res.status).toBe(401);
    expect(env.emails()).toEqual([]);
  });

  it('emails each contractor only their own unaccepted sold jobs, and scheduling only their district', async () => {
    const { env, fn } = await setup('notifyUnacceptedJobs', {
      secrets: RESEND,
      user: staff.admin(),
      users: [
        staff.scheduling({ assigned_districts: ['Ottawa'] }),
        staff.scheduling({ id: 'u-sch2', email: 'sched2@example.test', assigned_districts: ['Calgary'] }),
      ],
      data: data(),
    });
    const res = await fn.call({});
    expect(res.status).toBe(200);
    expect(res.json.count).toBe(2); // q1 and q2 only (q3 accepted, q4 not sold, q5 no contractor)

    const emails = env.emails();
    const pipe = emails.find((e) => e.to.includes('pipe@example.test'));
    expect(pipe.subject).toContain('2 Unaccepted Jobs');
    expect(pipe.body).toContain('TC-5001');
    expect(pipe.body).toContain('TC-5002');
    expect(pipe.body).not.toContain('TC-5003');
    const tile = emails.find((e) => e.to.includes('tile@example.test'));
    expect(tile.subject).toContain('1 Unaccepted Job ');
    expect(tile.body).toContain('TC-5002');
    expect(tile.body).not.toContain('TC-5001');

    // Admin sees the full list; Ottawa scheduler sees only the Ottawa job; Calgary scheduler gets nothing.
    const admin = emails.find((e) => e.to.includes('admin@example.test'));
    expect(admin.body).toContain('TC-5001');
    expect(admin.body).toContain('TC-5002');
    const sched = emails.find((e) => e.to.includes('scheduling@example.test'));
    expect(sched.body).toContain('TC-5001');
    expect(sched.body).not.toContain('TC-5002');
    expect(recipients(env)).not.toContain('sched2@example.test');
    expect(res.json.emailsSent).toBe(4);
  });

  it('CC addresses from AppSettings get the full digest once', async () => {
    const { env, fn } = await setup('notifyUnacceptedJobs', {
      secrets: RESEND,
      user: staff.scheduling({ assigned_districts: [] }),
      data: { ...data(), AppSettings: [{ key: 'notification_cc_emails', value: JSON.stringify(['cc@example.test']) }] },
    });
    await fn.call({});
    const ccEmails = env.emails().filter((e) => e.to.includes('cc@example.test'));
    // cc is copied on each contractor email and receives one full digest
    expect(ccEmails.some((e) => /Weekly Report: 2 Unaccepted Jobs/.test(e.subject))).toBe(true);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A5: sends from the verified tricoast-os.com domain (uses tricoastos.com)', async () => {
    const { env, fn } = await setup('notifyUnacceptedJobs', { secrets: RESEND, user: staff.admin(), data: data() });
    await fn.call({});
    const froms = env.emails().map((e) => e.raw.from);
    expect(froms.length).toBeGreaterThan(0);
    for (const f of froms) expect(f).toMatch(/@tricoast-os\.com>?$/);
  });
});

// ---------------------------------------------------------------- notifyQABug
describe('notifyQABug', () => {
  const bug = (o = {}) => ({ id: 'bug1', bug_id: 'QA-7', title: 'Totals <wrong>', severity: 'Critical', module: 'Quotes', reported_by_email: 'Tester@Example.test', reported_by_name: 'Tess', ...o });

  it('requires login and a bug id; unknown bug is 404', async () => {
    const { fn } = await setup('notifyQABug', { user: staff.admin(), data: { QABug: [bug()] } });
    // anonymous: auth.me() rejects and the catch turns it into a 500 (still refused)
    expect((await fn.call({ bug_id: 'bug1' }, { anonymous: true })).status).toBe(500);
    expect((await fn.call({})).status).toBe(400);
    expect((await fn.call({ bug_id: 'nope' })).status).toBe(404);
  });

  it('critical: alerts configured IT managers + developer, records the alert, and does not alert twice', async () => {
    const { env, fn } = await setup('notifyQABug', {
      user: staff.admin(),
      data: {
        QABug: [bug({ assigned_developer_email: 'Dev@Example.test' })],
        QASettings: [{ it_manager_emails: ['IT@example.test', 'it@example.test'] }],
      },
    });
    const res = await fn.call({ bug_id: 'bug1' });
    expect(res.json).toMatchObject({ sent: true, kind: 'critical', source: 'settings' });
    expect(res.json.recipients.sort()).toEqual(['dev@example.test', 'it@example.test']);
    const [mail] = env.emails();
    expect(mail.subject).toBe('Critical QA bug [QA-7] Totals <wrong>');
    expect(env.records('Notification').map((n) => n.user_email).sort()).toEqual(['dev@example.test', 'it@example.test']);
    const saved = env.records('QABug')[0];
    expect(saved.critical_alert_sent_at).toEqual(expect.any(String));
    expect(saved.activity.at(-1).action).toBe('Critical alert sent');

    const again = await fn.call({ bug_id: 'bug1' });
    expect(again.json).toMatchObject({ sent: false, reason: 'already alerted' });
    expect(env.emails()).toHaveLength(1);
  });

  // escapeHtml in base44/shared/qaEmail.ts:16-22 replaces each character with itself.
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S20: a bug title is HTML-escaped in the critical alert (qaEmail.escapeHtml is a no-op)', async () => {
    const { env, fn } = await setup('notifyQABug', { user: staff.admin(), data: { QABug: [bug({ reproduction_steps: '<img src=x onerror=alert(1)>' })], QASettings: [{ it_manager_emails: ['it@example.test'] }] } });
    await fn.call({ bug_id: 'bug1' });
    const body = env.emails()[0].body;
    expect(body).toContain('Totals &lt;wrong&gt;');
    expect(body).not.toContain('<img src=x');
  });

  it('critical: falls back to admin users when no IT managers are configured', async () => {
    const { env, fn } = await setup('notifyQABug', {
      user: staff.pm(),
      users: [staff.admin(), staff.finance()],
      data: { QABug: [bug()] },
    });
    const res = await fn.call({ bug_id: 'bug1' });
    expect(res.json.source).toBe('admins');
    expect(recipients(env)).toEqual(['admin@example.test']);
  });

  it('critical alerts switched off in QA settings send nothing', async () => {
    const { env, fn } = await setup('notifyQABug', { user: staff.admin(), data: { QABug: [bug()], QASettings: [{ notify_critical: false }] } });
    const res = await fn.call({ bug_id: 'bug1' });
    expect(res.json.sent).toBe(false);
    expect(env.emails()).toEqual([]);
  });

  it('retest: alerts reporter and tester, increments the counter', async () => {
    const { env, fn } = await setup('notifyQABug', {
      user: staff.admin(),
      data: { QABug: [bug({ assigned_tester_email: 'qa@example.test', retest_notify_count: 2, release: 'R9' })] },
    });
    const res = await fn.call({ bug_id: 'bug1', kind: 'retest' });
    expect(res.json.recipients.sort()).toEqual(['qa@example.test', 'tester@example.test']);
    expect(env.emails()[0].subject).toBe('Ready for retest — [QA-7] Totals <wrong>');
    expect(env.records('Notification')[0].message).toContain('release R9');
    expect(env.records('QABug')[0].retest_notify_count).toBe(3);
  });

  it('retest with nobody on the bug sends nothing', async () => {
    const { env, fn } = await setup('notifyQABug', { user: staff.admin(), data: { QABug: [bug({ reported_by_email: '' })] } });
    const res = await fn.call({ bug_id: 'bug1', kind: 'retest' });
    expect(res.json.sent).toBe(false);
    expect(env.emails()).toEqual([]);
  });
});

// ---------------------------------------------------------------- notifyPOOrderers
describe('notifyPOOrderers', () => {
  const base = () => ({
    users: [staff.poOrderer(), staff.poOrderer({ id: 'u-po2', email: 'po2@example.test' }), staff.rep()],
    data: {
      Quote: [
        { id: 'parent', quote_number: 'TC-6000', status: 'Sold', customer_name: 'Cust P', region: 'Ontario', sales_rep_name: 'Test Rep' },
        { id: 'addon', quote_number: 'TC-6000-A1', status: 'Pending', parent_quote_id: 'parent', renovation_type: 'Bathroom' },
        { id: 'draft', quote_number: 'TC-6001', status: 'Draft' },
      ],
    },
  });

  it('skips system-generated material changes', async () => {
    const { env, fn } = await setup('notifyPOOrderers', base());
    const res = await fn.call({ event: { type: 'create' }, data: { quote_id: 'parent', material: 'Tile', created_by: 'system' } });
    expect(res.json.status).toBe('skipped');
    expect(env.records('Notification')).toEqual([]);
  });

  it('material added to a sold quote: in-app notice to every PO orderer, no email', async () => {
    const { env, fn } = await setup('notifyPOOrderers', base());
    const res = await fn.call({ event: { type: 'create' }, data: { quote_id: 'parent', material: 'Grout', created_by: 'rep@example.test' } });
    expect(res.json.status).toBe('success');
    const notes = env.records('Notification');
    expect(notes.map((n) => n.user_email).sort()).toEqual(['po2@example.test', 'po@example.test']);
    expect(notes[0]).toMatchObject({ type: 'po_message', quote_id: 'parent', message: 'New material added to sold quote TC-6000 (Cust P): "Grout"' });
    expect(env.emails()).toEqual([]);
  });

  it('material on an unsold quote is skipped', async () => {
    const { env, fn } = await setup('notifyPOOrderers', base());
    const res = await fn.call({ event: { type: 'update' }, data: { quote_id: 'draft', material: 'Grout', updated_by: 'rep@example.test' } });
    expect(res.json.status).toBe('skipped');
    expect(env.records('Notification')).toEqual([]);
  });

  it('add-on material: in-app + email to PO orderers (with parent details) and CC copy', async () => {
    const b = base();
    b.data.AppSettings = [{ key: 'notification_cc_emails', value: JSON.stringify(['cc@example.test']) }];
    const { env, fn } = await setup('notifyPOOrderers', b);
    await fn.call({ event: { type: 'delete' }, data: { quote_id: 'addon', material: 'Vanity', created_by: 'rep@example.test' } });
    expect(env.records('Notification')[0].message).toBe('Material "Vanity" removed from add-on TC-6000-A1 (parent TC-6000, Cust P)');
    const emails = env.emails();
    expect(recipients(env).sort()).toEqual(['cc@example.test', 'po2@example.test', 'po@example.test']);
    const po = emails.find((e) => e.to.includes('po@example.test'));
    expect(po.subject).toBe('[Material Add-on] Parent TC-6000 → Add-on TC-6000-A1 — material delete');
    expect(po.body).toContain('Cust P');
    expect(emails.find((e) => e.to.includes('cc@example.test')).subject).toMatch(/^\[CC\] /);
  });

  it('add-on update with no meaningful field change is skipped (no spam on cosmetic saves)', async () => {
    const { env, fn } = await setup('notifyPOOrderers', base());
    const row = { quote_id: 'addon', material: 'Vanity', quantity: 1, updated_by: 'rep@example.test', notes: 'a' };
    const res = await fn.call({ event: { type: 'update' }, data: { ...row, notes: 'b' }, old_data: row });
    expect(res.json.status).toBe('skipped');
    expect(env.emails()).toEqual([]);
  });
});

// ---------------------------------------------------------------- notifyUpcomingTaskDue
describe('notifyUpcomingTaskDue', () => {
  const data = () => ({
    Quote: [{ id: 'q1', quote_number: 'TC-7001', customer_name: 'Cust Gantt' }],
    Subcontractor: [{ name: 'Tile Pros', contacts: [{ email: 'tile@example.test' }, { email: 'not-an-email' }] }],
    ScheduleTask: [
      { id: 't1', name: 'Tile floor', trade: 'Tile', quote_id: 'q1', assigned_contractor_name: 'Tile Pros', status: 'In Progress', start_date: localDate(-1), end_date: localDate(1) },
      { id: 't2', name: 'Grout', trade: 'Tile', quote_id: 'q1', assigned_contractor_name: 'Tile Pros', status: 'Scheduled', end_date: localDate(0) },
      { id: 't3', name: 'Too far', quote_id: 'q1', assigned_contractor_name: 'Tile Pros', status: 'Scheduled', end_date: localDate(5) },
      { id: 't4', name: 'Done', quote_id: 'q1', assigned_contractor_name: 'Tile Pros', status: 'Completed', end_date: localDate(1) },
      { id: 't5', name: 'Already reminded', quote_id: 'q1', assigned_contractor_name: 'Tile Pros', status: 'Scheduled', end_date: localDate(1), due_reminder_end_date: localDate(1) },
    ],
  });

  it('a sales rep is forbidden', async () => {
    const { env, fn } = await setup('notifyUpcomingTaskDue', { user: staff.rep(), data: data() });
    expect((await fn.call({})).status).toBe(403);
    expect(env.emails()).toEqual([]);
  });

  it('sends one summary per job to the contractor, marks tasks reminded, and does not repeat', async () => {
    const { env, fn } = await setup('notifyUpcomingTaskDue', { data: data() });
    const res = await fn.call({}, { anonymous: true });
    expect(res.json).toEqual({ sent: 1, candidates: 2, updated: 2 });
    const [mail] = env.emails();
    expect(mail.to).toEqual(['tile@example.test']);
    expect(mail.subject).toBe('Task reminder: 2 tasks due within 2 days — Cust Gantt');
    expect(mail.body).toContain('Tomorrow');
    expect(mail.body).toContain('Today');
    expect(mail.body).not.toContain('Too far');
    const byId = Object.fromEntries(env.records('ScheduleTask').map((t) => [t.id, t]));
    expect(byId.t1.due_reminder_end_date).toBe(localDate(1));
    expect(byId.t2.due_reminder_end_date).toBe(localDate(0));
    expect(byId.t3.due_reminder_end_date).toBeUndefined();

    const again = await fn.call({}, { anonymous: true });
    expect(again.json).toEqual({ sent: 0, candidates: 0 });
  });

  it('an assignee with no resolvable email is left unmarked so it can be sent later', async () => {
    const d = data();
    d.Subcontractor = [];
    const { env, fn } = await setup('notifyUpcomingTaskDue', { data: d });
    const res = await fn.call({ windowDays: 7 }, { anonymous: true });
    expect(res.json.sent).toBe(0);
    expect(env.records('ScheduleTask').every((t) => t.id === 't5' || !t.due_reminder_end_date)).toBe(true);
  });
});

// ---------------------------------------------------------------- notifyPaymentMilestones
describe('notifyPaymentMilestones', () => {
  const data = (report = {}, quote = {}) => ({
    Quote: [{ id: 'q1', quote_number: 'TC-8001', status: 'Sold', customer_name: 'Cust Pay', sales_rep_name: 'Test Rep', job_start_date: localNoonIso(1), ...quote }],
    QuoteReport: [{ quote_id: 'q1', payment_1_amount: 4000, payment_2_amount: 4000.5, payment_3_amount: 2000, site_visit_date: localNoonIso(-10), ...report }],
  });

  it('flags the 2nd payment the day before labour starts and overdue 1st/3rd payments, to admin/finance/contract_admin only', async () => {
    const { env, fn } = await setup('notifyPaymentMilestones', {
      secrets: RESEND,
      users: [staff.admin(), staff.finance(), staff.contractAdmin(), staff.rep(), staff.scheduling()],
      data: data(),
    });
    const res = await fn.call({}, { anonymous: true });
    expect(res.json).toMatchObject({ success: true, notified: 3, alertCount: 3 });
    expect(recipients(env).sort()).toEqual(['admin@example.test', 'contracts@example.test', 'finance@example.test']);
    const body = env.emails()[0].body;
    expect(body).toContain('$4,000.50');
    expect(body).toContain('Due Tomorrow');
    expect(body).toContain('Overdue (10d)');
  });

  it('a payment that already has a date is treated as received and not flagged', async () => {
    const { env, fn } = await setup('notifyPaymentMilestones', {
      secrets: RESEND,
      users: [staff.finance()],
      data: data({ payment_1_date: '2026-01-01', payment_3_date: '2026-01-02' }, { job_start_date: localNoonIso(5) }),
    });
    const res = await fn.call({}, { anonymous: true });
    expect(res.json.notified).toBe(0);
    expect(env.emails()).toEqual([]);
  });

  it('a disabled NotificationRule silences the alert', async () => {
    const d = data();
    d.NotificationRule = [{ notification_key: 'payment_milestone', enabled: false }];
    const { env, fn } = await setup('notifyPaymentMilestones', { secrets: RESEND, users: [staff.finance()], data: d });
    const res = await fn.call({}, { anonymous: true });
    expect(res.json.notified).toBe(0);
    expect(env.emails()).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A5: sends from the verified tricoast-os.com domain (uses tricoastrenovations.com)', async () => {
    const { env, fn } = await setup('notifyPaymentMilestones', { secrets: RESEND, users: [staff.finance()], data: data() });
    await fn.call({}, { anonymous: true });
    expect(env.emails().length).toBeGreaterThan(0);
    for (const e of env.emails()) expect(e.raw.from).toMatch(/@tricoast-os\.com>?$/);
  });
});
