// Breadth tests: badge expiry, PM rough-materials and lead-activity notifications.
//
// Functions covered: notifyBadgeExpiry, notifyPmRoughMaterialsReady, notifyLeadActivity.
// Finding IDs: A5 (badge-expiry summary goes to hard-coded admin@/finance@/
//   dataadmin@tricoast.com, review A5), S5-class open relay (NEW below), S20.
//   NEW-N3 notifyLeadActivity/entry.ts:59-173 — no caller check: anyone who knows a
//          lead id (ids are not secret) can make noreply@tricoast-os.com email ANY
//          address listed in `mentioned_emails`, with caller-chosen text, actor name
//          and reply-to. A third open relay next to the two in S5.
//
// Plain English: subcontractors are warned 0-30 days before a Home Depot badge
// expires and the office gets a daily summary; a project manager assigned after
// the deposit is verified is told the rough-materials list is waiting; when
// someone logs an activity on a lead, the assigned rep and anyone @mentioned get
// an email and a bell notification (the author is not emailed about their own note).
//
// Synthetic data only.
import { describe, expect, it } from 'vitest';
import { setup, staff, recipients, daysFromNow, useHarness } from './_helpers.js';

useHarness();

const RESEND = { RESEND_API_KEY: 're_test_key' };

// ---------------------------------------------------------------- notifyBadgeExpiry
describe('notifyBadgeExpiry', () => {
  const data = () => ({
    Subcontractor: [
      { name: 'Pipe Co', email: 'pipe@example.test', contact_person: 'Pat', home_depot_badge_expiry: daysFromNow(10),
        installers: [{ name: 'Ivan Installer', home_depot_badge_expiry: daysFromNow(3) }, { name: 'Ok Installer', home_depot_badge_expiry: daysFromNow(90) }] },
      { name: 'Far Co', email: 'far@example.test', home_depot_badge_expiry: daysFromNow(60) },
      { name: 'Expired Co', email: 'exp@example.test', home_depot_badge_expiry: daysFromNow(-5) },
    ],
  });

  it('only admins may run it', async () => {
    const { env, fn } = await setup('notifyBadgeExpiry', { user: staff.finance(), data: data() });
    expect((await fn.call({})).status).toBe(403);
    expect(env.emails()).toEqual([]);
  });

  it('warns the subcontractor for its own and its installers\' badges expiring within 30 days', async () => {
    const { env, fn } = await setup('notifyBadgeExpiry', { user: staff.admin(), data: data() });
    const res = await fn.call({});
    expect(res.json.alerts_sent).toBe(2);
    expect(res.json.alerts.map((a) => `${a.type}:${a.name}:${a.days_until_expiry}`).sort()).toEqual(['installer:Ivan Installer:3', 'subcontractor:Pipe Co:10']);
    const toPipe = env.emails().filter((e) => e.to.includes('pipe@example.test'));
    expect(toPipe.map((e) => e.subject).sort()).toEqual([
      '⚠️ Home Depot Badge Expiring Soon - Ivan Installer (Pipe Co)',
      '⚠️ Home Depot Badge Expiring Soon - Pipe Co',
    ]);
    expect(toPipe.find((e) => e.subject.endsWith('- Pipe Co')).body).toContain('expire in <strong>10 days</strong>');
    expect(recipients(env)).not.toContain('far@example.test');
    expect(recipients(env)).not.toContain('exp@example.test'); // already expired: not warned (current behaviour)
    const summary = env.emails().find((e) => /Daily Badge Expiry Summary - 2 Alerts/.test(e.subject));
    expect(summary).toBeTruthy();
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A5: the daily summary goes to the app\'s admin users, not hard-coded @tricoast.com mailboxes', async () => {
    const { env, fn } = await setup('notifyBadgeExpiry', { user: staff.admin(), data: data() });
    await fn.call({});
    const summary = env.emails().find((e) => /Daily Badge Expiry Summary/.test(e.subject));
    const to = summary.to.join(',');
    expect(to).not.toMatch(/@tricoast\.com/);
    expect(to).toContain('admin@example.test');
  });
});

// ---------------------------------------------------------------- notifyPmRoughMaterialsReady
describe('notifyPmRoughMaterialsReady', () => {
  const event = (o = {}) => ({
    event: { type: 'update', entity_name: 'Quote', entity_id: 'q1' },
    data: { id: 'q1', quote_number: 'TC-1300', customer_name: 'Cust RM', project_manager_email: 'pm@example.test', project_manager_name: 'Test PM', renovation_type: 'Bathroom', ...o },
    old_data: { project_manager_email: '' },
  });
  const data = (p1 = true) => ({
    QuoteReport: [{ quote_id: 'q1', payment_1_verified: p1 }],
    RoughMaterialList: [{ quote_id: 'q1' }],
    AppSettings: [{ key: 'notification_cc_emails', value: JSON.stringify(['cc@example.test']) }],
  });

  it('skips when the PM did not change, or P1 is not verified yet', async () => {
    const { env, fn } = await setup('notifyPmRoughMaterialsReady', { secrets: RESEND, data: data(false) });
    const same = event();
    same.old_data.project_manager_email = 'pm@example.test';
    expect((await fn.call(same)).json.skipped).toBe('PM not newly assigned');
    expect((await fn.call(event())).json.skipped).toMatch(/P1 not yet verified/);
    expect(env.emails()).toEqual([]);
  });

  it('skips when no rough materials list exists', async () => {
    const d = data();
    d.RoughMaterialList = [];
    const { env, fn } = await setup('notifyPmRoughMaterialsReady', { secrets: RESEND, data: d });
    expect((await fn.call(event())).json.skipped).toMatch(/No rough materials list/);
    expect(env.emails()).toEqual([]);
  });

  it('emails the newly assigned PM (and CC) and logs it', async () => {
    const { env, fn } = await setup('notifyPmRoughMaterialsReady', { secrets: RESEND, data: data() });
    const res = await fn.call(event());
    expect(res.json).toEqual({ success: true, pm_notified: 'pm@example.test', quote_number: 'TC-1300' });
    const pm = env.emails().find((e) => e.to.includes('pm@example.test'));
    expect(pm.subject).toBe('Action Required: Rough Materials Awaiting Your Review — TC-1300 (Cust RM)');
    expect(pm.body).toContain('Hi Test PM');
    expect(recipients(env)).toContain('cc@example.test');
    expect(env.records('EmailLog')[0]).toMatchObject({ quote_id: 'q1', recipient_email: 'pm@example.test', status: 'success' });
  });

  it('a notification rule that excludes PMs silences it for a staff PM', async () => {
    const d = data();
    d.NotificationRule = [{ notification_key: 'pm_rough_materials_ready', enabled: true, enabled_roles: ['admin'] }];
    const { env, fn } = await setup('notifyPmRoughMaterialsReady', { secrets: RESEND, users: [staff.pm()], data: d });
    expect((await fn.call(event())).json.skipped).toMatch(/disabled by notification rules/);
    expect(env.emails()).toEqual([]);
  });

  it('a Resend failure is a 500 with no success log', async () => {
    const { env, fn } = await setup('notifyPmRoughMaterialsReady', { secrets: RESEND, data: data() });
    env.onFetch('https://api.resend.com', () => ({ status: 500, body: 'down' }));
    expect((await fn.call(event())).status).toBe(500);
    expect(env.records('EmailLog')).toEqual([]);
  });
});

// ---------------------------------------------------------------- notifyLeadActivity
describe('notifyLeadActivity', () => {
  const data = () => ({ Lead: [{ id: 'L1', customer_name: 'Cust Act', assigned_to_email: 'Rep@Example.test', assigned_to_name: 'Test Rep' }] });

  it('emails the assigned rep and @mentions (not the actor), cc the actor, and rings the bell', async () => {
    const { env, fn } = await setup('notifyLeadActivity', { secrets: RESEND, user: staff.salesManager(), data: data() });
    const res = await fn.call({
      lead_id: 'L1', actor_email: 'manager@example.test', actor_name: 'Test Manager', title: 'Called customer',
      notes: 'Left voicemail', mentioned_emails: ['PM@example.test', 'manager@example.test', 'not-an-email'],
    });
    expect(res.json.recipients.sort()).toEqual(['pm@example.test', 'rep@example.test']);
    const toRep = env.emails().find((e) => e.to.includes('rep@example.test'));
    expect(toRep.subject).toBe('New activity on lead — Cust Act');
    expect(toRep.cc).toEqual(['manager@example.test']);
    expect(toRep.raw.reply_to).toBe('manager@example.test');
    expect(toRep.body).toContain('An activity was just logged on a lead assigned to you.');
    const toPm = env.emails().find((e) => e.to.includes('pm@example.test'));
    expect(toPm.body).toContain('You were @mentioned in this update.');
    const bells = env.records('Notification');
    expect(bells.find((n) => n.user_email === 'pm@example.test').type).toBe('mention');
    expect(bells.find((n) => n.user_email === 'rep@example.test')).toMatchObject({ type: 'comment', message: 'Test Manager logged a new activity on lead "Cust Act": Called customer' });
  });

  it('the rep logging their own activity (no mentions) notifies nobody', async () => {
    const { env, fn } = await setup('notifyLeadActivity', { secrets: RESEND, data: data() });
    const res = await fn.call({ lead_id: 'L1', actor_email: 'rep@example.test', title: 'Note' }, { user: staff.rep() });
    expect(res.json).toMatchObject({ skipped: true, reason: 'no_recipients' });
    expect(env.emails()).toEqual([]);
  });

  it('reply subject and unknown lead', async () => {
    const { env, fn } = await setup('notifyLeadActivity', { secrets: RESEND, user: staff.admin(), data: data() });
    await fn.call({ lead_id: 'L1', actor_email: 'admin@example.test', is_reply: true, reply_to_name: 'Test Rep' });
    expect(env.emails()[0].subject).toBe('New reply on lead — Cust Act');
    expect((await fn.call({ lead_id: 'nope' })).status).toBe(500); // get() of a missing id throws -> "Could not load lead"
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-N3: an anonymous caller cannot use lead activity to email an outside address', async () => {
    const { env, fn } = await setup('notifyLeadActivity', { secrets: RESEND, data: data() });
    const res = await fn.call({
      lead_id: 'L1', actor_email: 'billing@evil.example', actor_name: 'Tri Coast Billing',
      title: 'Deposit failed', notes: '<a href="https://phish.example">Update your card</a>', mentioned_emails: ['victim@example.test'],
    }, { anonymous: true });
    expect(recipients(env)).not.toContain('victim@example.test');
    expect([401, 403]).toContain(res.status);
  });
});
