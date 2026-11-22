// Breadth tests: material ETA and site-visit notifications.
//
// Functions covered: notifyETAChange, notifyMaterialETA, notifySiteVisit.
// Finding IDs: A5 (notifyETAChange sends from the typo domain tricoas.ca,
//   review A5 notifyETAChange:113,136), S10 (notifySiteVisit has no caller check
//   and trusts a caller-supplied "updated_by_email"), S20 (no-op HTML escaper).
//
// Plain English: when an online order's delivery date moves, scheduling staff
// in that job's district (and admins) should be told, with old and new dates and
// the reason. PO orderers get one in-app alert per overdue / due-in-48h online
// material, not repeats. When a site visit is booked or moved, the assigned
// consultant is emailed the date, time window and customer contact, and a note is
// written on the lead's activity timeline.
//
// Synthetic data only.
import { describe, expect, it } from 'vitest';
import { setup, staff, recipients, useHarness } from './_helpers.js';

useHarness();

const RESEND = { RESEND_API_KEY: 're_test_key' };

// ---------------------------------------------------------------- notifyETAChange
describe('notifyETAChange', () => {
  const opts = (extra = {}) => ({
    secrets: RESEND,
    user: staff.poOrderer(),
    users: [
      staff.admin(),
      staff.scheduling({ assigned_districts: ['Ottawa'] }),
      staff.scheduling({ id: 'u-sch2', email: 'sched2@example.test', assigned_districts: ['GTA'] }),
      staff.rep(),
    ],
    data: {
      Quote: [{ id: 'q1', quote_number: 'TC-9001', customer_name: 'Cust Eta', district: 'Ottawa' }],
      AppSettings: [{ key: 'notification_cc_emails', value: JSON.stringify(['cc@example.test']) }],
    },
    ...extra,
  });
  const event = (o = {}) => ({ data: { quote_id: 'q1', material: 'Vanity 36in', eta: '2026-12-15', eta_change_reason: 'Backorder', ...o }, old_data: { eta: '2026-12-01' } });

  it('refuses an anonymous caller', async () => {
    const { env, fn } = await setup('notifyETAChange', opts());
    expect((await fn.call(event(), { anonymous: true })).status).toBe(401);
    expect(env.emails()).toEqual([]);
  });

  it('skips when the ETA did not really change (first ETA or same value)', async () => {
    const { env, fn } = await setup('notifyETAChange', opts());
    expect((await fn.call({ data: { eta: '2026-12-15' }, old_data: {} })).json.skipped).toBe(true);
    expect((await fn.call({ data: { eta: '2026-12-15' }, old_data: { eta: '2026-12-15' } })).json.skipped).toBe(true);
    expect(env.records('Notification')).toEqual([]);
  });

  it('notifies admin + the scheduler for the job district (not other districts or reps), with dates and reason', async () => {
    const { env, fn } = await setup('notifyETAChange', opts());
    const res = await fn.call(event());
    expect(res.json).toEqual({ success: true, notified: 2 });
    const notes = env.records('Notification');
    expect(notes.map((n) => n.user_email).sort()).toEqual(['admin@example.test', 'scheduling@example.test']);
    expect(notes[0].message).toContain('"Vanity 36in" for quote TC-9001 (Cust Eta)');
    expect(notes[0].message).toContain('December 1, 2026');
    expect(notes[0].message).toContain('December 15, 2026');
    expect(notes[0].message).toContain('"Backorder"');
    expect(recipients(env).sort()).toEqual(['admin@example.test', 'cc@example.test', 'scheduling@example.test']);
    const direct = env.emails().find((e) => e.to.includes('scheduling@example.test'));
    expect(direct.subject).toBe('ETA Change: Vanity 36in (TC-9001)');
    expect(env.emails().find((e) => e.to.includes('cc@example.test')).subject).toMatch(/^\[CC\] ETA Change/);
  });

  it('without a Resend key it still records in-app notifications but sends no email', async () => {
    const { env, fn } = await setup('notifyETAChange', opts({ secrets: {} }));
    await fn.call(event());
    expect(env.records('Notification')).toHaveLength(2);
    expect(env.emails()).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A5: ETA emails are sent from the verified tricoast-os.com domain (uses typo tricoas.ca)', async () => {
    const { env, fn } = await setup('notifyETAChange', opts());
    await fn.call(event());
    expect(env.emails().length).toBeGreaterThan(0);
    for (const e of env.emails()) expect(e.raw.from).toMatch(/@tricoast-os\.com>?$/);
  });
});

// ---------------------------------------------------------------- notifyMaterialETA
describe('notifyMaterialETA', () => {
  const hours = (h) => new Date(Date.now() + h * 3_600_000).toISOString();
  const data = () => ({
    Quote: [{ id: 'q1', quote_number: 'TC-9100', customer_name: 'Cust Online' }],
    MaterialOrder: [{ id: 'mo1', order_number: 'MO-55', customer_name: 'Cust Order' }],
    MaterialLineItem: [
      { id: 'm1', material: 'Late Tile', source: 'Online', eta: hours(-30), quote_id: 'q1' },
      { id: 'm2', material: 'Soon Faucet', source: 'Online', eta: hours(20), material_order_id: 'mo1' },
      { id: 'm3', material: 'Far Vanity', source: 'Online', eta: hours(24 * 10), quote_id: 'q1' },
      { id: 'm4', material: 'Store Grout', source: 'Store', eta: hours(-30), quote_id: 'q1' },
      { id: 'm5', material: 'Bad Date', source: 'Online', eta: 'not a date', quote_id: 'q1' },
    ],
  });

  it('creates one alert per overdue / due-in-48h online material for each PO orderer', async () => {
    const { env, fn } = await setup('notifyMaterialETA', { users: [staff.poOrderer(), staff.admin()], data: data() });
    const res = await fn.call({}, { anonymous: true });
    expect(res.json.notified).toBe(2);
    const msgs = env.records('Notification').map((n) => n.message);
    expect(msgs.find((m) => m.includes('Late Tile'))).toMatch(/^Material ETA OVERDUE: "Late Tile" \(TC-9100\) — Cust Online — ETA: /);
    expect(msgs.find((m) => m.includes('Soon Faucet'))).toMatch(/^Material ETA due within 48 hours: "Soon Faucet" \(MO-55\) — Cust Order/);
    expect(env.records('Notification').every((n) => n.user_email === 'po@example.test' && n.type === 'po_message' && n.read === false)).toBe(true);
  });

  it('does not repeat an alert that is still unread', async () => {
    const { env, fn } = await setup('notifyMaterialETA', { users: [staff.poOrderer()], data: data() });
    await fn.call({}, { anonymous: true });
    const second = await fn.call({}, { anonymous: true });
    expect(second.json.notified).toBe(0);
    expect(env.records('Notification')).toHaveLength(2);
  });

  it('with no PO orderers nobody is notified', async () => {
    const { env, fn } = await setup('notifyMaterialETA', { users: [staff.admin()], data: data() });
    const res = await fn.call({}, { anonymous: true });
    expect(res.json).toMatchObject({ notified: 0, message: 'No po_orderer users found' });
    expect(env.records('Notification')).toEqual([]);
  });
});

// ---------------------------------------------------------------- notifySiteVisit
describe('notifySiteVisit', () => {
  const lead = (o = {}) => ({
    id: 'L1', lead_number: 'LD-100', customer_name: 'Cust Visit', site_visit_date: '2026-12-03',
    site_visit_time_window: 'custom', site_visit_start_time: '10:00', site_visit_end_time: '12:00',
    address: '1 Test Street', phone: '555-0100', email: 'cust@example.test',
    assigned_to_email: 'rep@example.test', assigned_to_name: 'Test Rep', ...o,
  });
  const cc = { key: 'notification_cc_emails', value: JSON.stringify(['cc@example.test', 'rep@example.test']) };

  it('requires a lead id and skips a lead with no visit date', async () => {
    const { env, fn } = await setup('notifySiteVisit', { data: { Lead: [lead({ site_visit_date: null })] } });
    expect((await fn.call({})).status).toBe(400);
    expect((await fn.call({ lead_id: 'L1' })).json.skipped).toBe(true);
    expect(env.emails()).toEqual([]);
  });

  it('reschedule: emails the consultant (managers on CC, rep not duplicated) and logs a lead activity', async () => {
    const { env, fn } = await setup('notifySiteVisit', { data: { Lead: [lead()], AppSettings: [cc] } });
    const res = await fn.call({ lead_id: 'L1', old_site_visit_date: '2026-12-01', updated_by_email: 'manager@example.test' });
    expect(res.json.notified).toBe(1);
    const [mail] = env.emails();
    expect(mail.to).toEqual(['rep@example.test']);
    expect(mail.raw.cc).toBe('cc@example.test');
    expect(mail.subject).toBe('Site visit updated for Cust Visit — Thursday, December 3, 2026');
    expect(mail.body).toContain('10:00 – 12:00');
    expect(mail.body).toContain('555-0100 · cust@example.test');
    expect(mail.body).toContain('was Tuesday, December 1, 2026');
    const [act] = env.records('LeadActivity');
    expect(act).toMatchObject({ lead_id: 'L1', type: 'note', actor_email: 'system' });
    expect(act.title).toBe('Site visit updated: Thursday, December 3, 2026 (10:00 – 12:00)');
    expect(act.notes).toContain('changed the site visit date from Tuesday, December 1, 2026 to Thursday, December 3, 2026');
  });

  it('unassigned lead: managers on the CC list are alerted instead', async () => {
    const { env, fn } = await setup('notifySiteVisit', { data: { Lead: [lead({ assigned_to_email: null, assigned_to_name: null, site_visit_time_window: 'morning' })], AppSettings: [cc] } });
    const res = await fn.call({ lead_id: 'L1' });
    const [mail] = env.emails();
    expect(mail.to).toEqual(['cc@example.test,rep@example.test']);
    expect(mail.subject).toContain('(unassigned lead)');
    expect(res.json.notified).toBe(2);
    expect(env.records('LeadActivity')[0].notes).toContain('No consultant assigned — managers alerted.');
  });

  // Rule 4 of the brief: every function checks the caller (staff login or shared secret).
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG S10: an anonymous caller cannot trigger a site-visit email that names a forged updater', async () => {
    const { env, fn } = await setup('notifySiteVisit', { data: { Lead: [lead()] } });
    const res = await fn.call({ lead_id: 'L1', updated_by_email: 'ceo@example.test' }, { anonymous: true });
    expect([401, 403]).toContain(res.status);
    expect(env.emails()).toEqual([]);
  });
});
