// Breadth tests: custom-line approval request, QA test-case alerts, materials
// arrived, Gantt task assignment and meeting cancellation.
//
// Functions covered: notifyAdminCustomLineItemPending, notifyQATestUpdate,
//   notifyQATestAssignment, notifySchedulingMaterialsArrived, notifyTaskAssigned,
//   notifyMeetingCancelled.
// Finding IDs: S18 (login but no role check), A5-adjacent (hard-coded mailbox on
//   another domain: notifySchedulingMaterialsArrived/entry.ts:33 sends to
//   scheduling@tricoastrenovations.com).
//
// Plain English: a custom price waiting for approval alerts admins and sales
// managers once (not on every save) and is logged on the quote; QA test-case edits
// alert the tester or the tech admin depending on who edited; marking material
// orders "arrived" stamps today's date once and tells scheduling; a subcontractor
// assigned to a Gantt task gets the dates; only the organizer or an admin can send
// a meeting cancellation.
//
// Synthetic data only. (Some functions hard-code real staff mailboxes; tests
// count them rather than naming them.)
import { describe, expect, it } from 'vitest';
import { setup, staff, recipients, useHarness } from './_helpers.js';

useHarness();

const RESEND = { RESEND_API_KEY: 're_test_key' };

// ---------------------------------------------------------------- notifyAdminCustomLineItemPending
describe('notifyAdminCustomLineItemPending', () => {
  const quote = { id: 'q1', quote_number: 'TC-1900', customer_name: 'Cust Custom', sales_rep_name: 'Test Rep', renovation_type: 'Kitchen' };
  const line = (o = {}) => ({ quote_id: 'q1', is_custom: true, approval_status: 'Pending', line_item_name: 'Curved glass', description: 'Bespoke panel', unit_price: 1234.5, ...o });

  it('new pending custom line: activity log, bell + email for admins and sales managers (not reps), CC copy', async () => {
    const { env, fn } = await setup('notifyAdminCustomLineItemPending', {
      users: [staff.admin(), staff.salesManager(), staff.rep()],
      data: { Quote: [quote], AppSettings: [{ key: 'notification_cc_emails', value: JSON.stringify(['cc@example.test']) }] },
    });
    const res = await fn.call({ event: { type: 'create' }, data: line() });
    expect(res.json).toEqual({ success: true, notified: 2 });
    expect(recipients(env).sort()).toEqual(['admin@example.test', 'cc@example.test', 'manager@example.test']);
    const mail = env.emails().find((e) => e.to.includes('admin@example.test'));
    expect(mail.subject).toBe('Custom Line Item Pending Approval – TC-1900');
    expect(mail.body).toContain('$1234.50');
    expect(mail.body).toContain('Bespoke panel');
    expect(env.records('QuoteActivityLog')[0]).toMatchObject({ quote_id: 'q1', action: 'custom_item_pending', description: 'Custom line item "Curved glass" submitted for approval' });
    expect(env.records('Notification').every((n) => n.type === 'pending_approval')).toBe(true);
  });

  it('an update that was already Pending, or a non-custom/approved line, is skipped', async () => {
    const { env, fn } = await setup('notifyAdminCustomLineItemPending', { users: [staff.admin()], data: { Quote: [quote] } });
    expect((await fn.call({ event: { type: 'update' }, data: line(), old_data: { approval_status: 'Pending' } })).json.message).toBe('Already was Pending, skipped');
    expect((await fn.call({ event: { type: 'create' }, data: line({ approval_status: 'Approved' }) })).json.message).toMatch(/skipped/);
    expect((await fn.call({ event: { type: 'create' }, data: line({ is_custom: false }) })).json.message).toMatch(/skipped/);
    expect(env.emails()).toEqual([]);
    expect(env.records('QuoteActivityLog')).toEqual([]);
  });

  it('re-pending after approval does notify', async () => {
    const { env, fn } = await setup('notifyAdminCustomLineItemPending', { users: [staff.admin()], data: { Quote: [quote] } });
    await fn.call({ event: { type: 'update' }, data: line(), old_data: { approval_status: 'Approved' } });
    expect(recipients(env)).toEqual(['admin@example.test']);
  });
});

// ---------------------------------------------------------------- notifyQATestUpdate
describe('notifyQATestUpdate', () => {
  const tc = { id: 'tc1', test_id: 'TC-9', title: 'Sign contract', module: 'Signing', tester_email: 'Tester@Example.test', tester_name: 'Tess' };

  it('an admin editing a tester\'s case alerts the tester', async () => {
    const { env, fn } = await setup('notifyQATestUpdate', { user: staff.admin(), data: { QATestCase: [tc] } });
    const res = await fn.call({ test_case_id: 'tc1' });
    expect(res.json).toEqual({ sent: true, recipients: ['tester@example.test'] });
    expect(env.emails()[0].subject).toBe('Your QA test case was updated — [TC-9] Sign contract');
    expect(env.records('Notification')[0].message).toMatch(/^QA test case updated: \[TC-9\] Sign contract \(Signing\) — updated by Test Admin on /);
  });

  it('the tester editing their own case alerts the tech admin (one fixed mailbox)', async () => {
    const tester = { id: 'u-t', email: 'tester@example.test', full_name: 'Tess', role: 'user' };
    const { env, fn } = await setup('notifyQATestUpdate', { user: tester, data: { QATestCase: [tc] } });
    const res = await fn.call({ test_case_id: 'tc1' });
    expect(res.json.sent).toBe(true);
    expect(res.json.recipients).toHaveLength(1);
    expect(res.json.recipients[0]).not.toBe('tester@example.test');
    expect(env.emails()[0].subject).toBe('QA test case updated by tester — [TC-9] Sign contract');
  });

  it('other staff editing: no alert; missing / unknown case', async () => {
    const { env, fn } = await setup('notifyQATestUpdate', { user: staff.pm(), data: { QATestCase: [tc] } });
    expect((await fn.call({ test_case_id: 'tc1' })).json.sent).toBe(false);
    expect((await fn.call({})).status).toBe(400);
    expect((await fn.call({ test_case_id: 'nope' })).status).toBe(404);
    expect(env.emails()).toEqual([]);
  });
});

// ---------------------------------------------------------------- notifyQATestAssignment
describe('notifyQATestAssignment', () => {
  const tc = { id: 'tc1', test_id: 'TC-10', title: 'Merge quotes', steps: [{ step: 'Open quote', expected: 'Loads' }, { step: ' ', expected: '' }] };

  it('emails the default QA recipients plus requested extras (deduplicated), with the steps', async () => {
    const { env, fn } = await setup('notifyQATestAssignment', { user: staff.admin(), data: { QATestCase: [tc] } });
    const res = await fn.call({ test_case_id: 'tc1', recipients: ['Extra@Example.test', 'extra@example.test'] });
    expect(res.json.sent).toBe(true);
    expect(res.json.recipients).toContain('extra@example.test');
    expect(res.json.recipients.filter((r) => r === 'extra@example.test')).toHaveLength(1);
    expect(res.json.recipients).toHaveLength(3); // two hard-coded QA mailboxes + the extra
    const mail = env.emails().find((e) => e.to.includes('extra@example.test'));
    expect(mail.subject).toBe('New QA test case assigned — [TC-10] Merge quotes');
    expect(mail.body).toContain('Open quote');
    expect(env.records('Notification')).toHaveLength(3);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: may any login add recipients? (S18)', () => {
    it('a subcontractor login can have a QA test case emailed to any outside address', async () => {
      const { env, fn } = await setup('notifyQATestAssignment', { user: staff.subcontractor(), data: { QATestCase: [tc] } });
      await fn.call({ test_case_id: 'tc1', recipients: ['outsider@example.test'] });
      expect(recipients(env)).toContain('outsider@example.test');
    });
  });
});

// ---------------------------------------------------------------- notifySchedulingMaterialsArrived
describe('notifySchedulingMaterialsArrived', () => {
  const data = () => ({
    MaterialOrder: [{ id: 'mo1', order_number: 'MO-1' }, { id: 'mo2', order_number: 'MO-2', materials_arrived_date: '2026-11-01' }],
    AppSettings: [{ key: 'notification_cc_emails', value: JSON.stringify(['cc@example.test']) }],
  });

  it('stamps today only on orders not already arrived, and emails scheduling + CC the PO numbers', async () => {
    const { env, fn } = await setup('notifySchedulingMaterialsArrived', { user: staff.poOrderer(), data: data() });
    const res = await fn.call({ material_order_ids: ['mo1', 'mo2'] });
    expect(res.json).toEqual({ success: true, notifiedCount: 1, orderNumbers: ['MO-1', 'MO-2'] });
    const byId = Object.fromEntries(env.records('MaterialOrder').map((o) => [o.id, o.materials_arrived_date]));
    expect(byId.mo1).toBe(new Date().toISOString().slice(0, 10));
    expect(byId.mo2).toBe('2026-11-01'); // first arrival date preserved
    const emails = env.emails();
    expect(emails).toHaveLength(2);
    expect(emails[0].subject).toBe('Materials Arrived Notification – 2 POs');
    expect(emails[0].body).toContain('<li>MO-1</li><li>MO-2</li>');
    expect(emails[1]).toMatchObject({ to: ['cc@example.test'] });
  });

  it('rejects an empty list and anonymous callers', async () => {
    const { env, fn } = await setup('notifySchedulingMaterialsArrived', { user: staff.poOrderer(), data: data() });
    expect((await fn.call({ material_order_ids: [] })).status).toBe(400);
    expect((await fn.call({ material_order_ids: ['mo1'] }, { anonymous: true })).status).toBe(500); // auth.me rejects
    expect(env.writes('MaterialOrder')).toEqual([]);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: repeat "arrived" clicks', () => {
    it('re-sending already-arrived orders writes nothing but emails scheduling again', async () => {
      const { env, fn } = await setup('notifySchedulingMaterialsArrived', { user: staff.poOrderer(), data: data() });
      const res = await fn.call({ material_order_ids: ['mo2'] });
      expect(res.json.notifiedCount).toBe(0);
      expect(env.writes('MaterialOrder')).toEqual([]);
      expect(env.emails().length).toBeGreaterThan(0);
    });
  });
});

// ---------------------------------------------------------------- notifyTaskAssigned
describe('notifyTaskAssigned', () => {
  const data = (task = {}) => ({
    Quote: [{ id: 'q1', quote_number: 'TC-2000', customer_name: 'Cust Task', customer_address: '3 Test Rd', renovation_type: 'Basement' }],
    Subcontractor: [{ name: 'Drywall Co', contacts: [{ email: 'dry@example.test' }] }],
    ScheduleTask: [{ id: 't1', name: 'Board ceiling', trade: 'Drywall', quote_id: 'q1', assigned_contractor_name: 'Drywall Co', start_date: '2026-12-01', end_date: '2026-12-03', duration_days: 3, ...task }],
  });

  it('emails the assignee the job, dates, site and who assigned it', async () => {
    const { env, fn } = await setup('notifyTaskAssigned', { user: staff.scheduling(), data: data() });
    const res = await fn.call({ taskId: 't1' });
    expect(res.json).toEqual({ sent: true, recipients: ['dry@example.test'], subcontractor: 'Drywall Co' });
    const [mail] = env.emails();
    expect(mail.subject).toBe('New task assigned: Board ceiling — Cust Task');
    expect(mail.body).toContain('Dec 1, 2026');
    expect(mail.body).toContain('Dec 3, 2026');
    expect(mail.body).toContain('3 day(s)');
    expect(mail.body).toContain('3 Test Rd');
    expect(mail.body).toContain('Test Scheduler');
  });

  it('no assignee, or an assignee with no email: nothing sent', async () => {
    const { env, fn } = await setup('notifyTaskAssigned', { user: staff.scheduling(), data: data({ assigned_contractor_name: 'Unknown Co' }) });
    expect((await fn.call({ taskId: 't1' })).json).toEqual({ sent: false, reason: 'no email on file for Unknown Co' });
    expect((await fn.call({})).status).toBe(400);
    expect(env.emails()).toEqual([]);
  });
});

// ---------------------------------------------------------------- notifyMeetingCancelled
describe('notifyMeetingCancelled', () => {
  const meeting = { id: 'm1', title: 'Quarterly review', meeting_date: '2026-12-15', organizer_email: 'manager@example.test', invitee_emails: ['rep@example.test', 'manager@example.test'] };

  it('only the organizer or an admin may cancel', async () => {
    const { env, fn } = await setup('notifyMeetingCancelled', { secrets: RESEND, user: staff.rep(), data: { CalendarMeeting: [meeting] } });
    expect((await fn.call({ meeting_id: 'm1' })).status).toBe(403);
    expect(env.emails()).toEqual([]);
  });

  it('organizer cancels: invitees (not organizer) emailed with the reason, logged', async () => {
    const { env, fn } = await setup('notifyMeetingCancelled', { secrets: RESEND, user: staff.salesManager(), data: { CalendarMeeting: [meeting] } });
    const res = await fn.call({ meeting_id: 'm1', reason: 'Holiday closure' });
    expect(res.json).toMatchObject({ sent: 1, failed: 0 });
    const [mail] = env.emails();
    expect(mail.to).toEqual(['rep@example.test']);
    expect(mail.subject).toContain('Quarterly review');
    expect(mail.body).toContain('Holiday closure');
    expect(env.records('EmailLog')[0].details).toBe('virtual_meeting_cancelled|meeting_id=m1|sent=1|failed=0');
  });

  it('an admin who is not the organizer may also cancel', async () => {
    const { env, fn } = await setup('notifyMeetingCancelled', { secrets: RESEND, user: staff.admin(), data: { CalendarMeeting: [meeting] } });
    expect((await fn.call({ meeting_id: 'm1' })).json.sent).toBe(1);
    expect(recipients(env)).toEqual(['rep@example.test']);
  });
});
