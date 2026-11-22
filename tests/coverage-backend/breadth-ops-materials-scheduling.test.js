// Breadth coverage: finance field edits, material requests, Gantt rescheduling,
// rough-materials kickoff and scope-change flags.
//
// Functions covered:
//   updateFinancialFields, submitMaterialRequest, rescheduleContractorTasks,
//   generateRoughMaterialsOnP1, flagSchedulingScopeChange, logMaterialLineItemChange
//
// Finding IDs: M15/M35 (commission source and 9% fallback — characterised, owner
//   decision), S10 (flagSchedulingScopeChange has no caller check).
//
// Plain English: updateFinancialFields is a role whitelist: finance may set
// commission and payment fields, managers may only mark a job "Sold Paid in Full",
// scheduling may only confirm the final payment; everything else is dropped.
// A PM's material request adds a line to the job's material order and tells
// purchasing. A subcontractor may only move their own Gantt tasks, and each move
// raises an alert for staff. The rough-materials kickoff only runs for sold,
// non-add-on jobs, once. A scope-change flag notifies scheduling/admins once per
// change (15-minute cooldown, duplicates suppressed).
import { describe, expect, it } from 'vitest';
import { daysAgo, setup, staff, useHarness } from './_helpers.js';

useHarness();

describe('updateFinancialFields', () => {
  const data = (over = {}) => ({
    Quote: [{ id: 'q1', status: 'Sold', subtotal: 20000, total: 22600, renovation_type: 'Kitchen', commission_amount: 1800 }],
    QuoteReport: [{ id: 'r1', quote_id: 'q1', payment_1_amount: 9040 }],
    ...over,
  });

  it('a sales rep has no permitted fields (403) and nothing is written', async () => {
    const { env, fn } = await setup('updateFinancialFields', { user: staff.rep(), data: data() });
    const res = await fn.call({ quote_id: 'q1', quote_fields: { commission_amount: 5000, status: 'Sold Paid in Full' }, report_id: 'r1', report_fields: { payment_1_verified: true } });
    expect(res.status).toBe(403);
    expect(env.writes()).toEqual([]);
  });

  it('a sales manager may only mark Sold Paid in Full; commission and payment fields in the same request are dropped', async () => {
    const { env, fn } = await setup('updateFinancialFields', { user: staff.salesManager(), data: data() });
    const res = await fn.call({ quote_id: 'q1', quote_fields: { status: 'Sold Paid in Full', commission_amount: 9999 }, report_id: 'r1', report_fields: { payment_1_amount: 1 } });
    expect(res.status).toBe(200);
    expect(env.records('Quote')[0]).toMatchObject({ status: 'Sold Paid in Full', commission_amount: 1800 });
    expect(env.records('QuoteReport')[0].payment_1_amount).toBe(9040);
  });

  it('only "Sold Paid in Full" is an allowed status: moving a job back to Draft is ignored even for finance', async () => {
    const { env, fn } = await setup('updateFinancialFields', { user: staff.finance(), data: data() });
    const res = await fn.call({ quote_id: 'q1', quote_fields: { status: 'Draft' } });
    expect(res.status).toBe(403);
    expect(env.records('Quote')[0].status).toBe('Sold');
  });

  it('scheduling may confirm the final payment but not change instalment amounts', async () => {
    const { env, fn } = await setup('updateFinancialFields', { user: staff.scheduling(), data: data() });
    await fn.call({ quote_id: 'q1', report_id: 'r1', report_fields: { payment_3_verified: true, payment_3_date: '2026-11-01', payment_1_amount: 1 } });
    expect(env.records('QuoteReport')[0]).toMatchObject({ payment_3_verified: true, payment_3_date: '2026-11-01', payment_1_amount: 9040 });
  });

  it('finance without report_id creates the QuoteReport with the permitted fields', async () => {
    const { env, fn } = await setup('updateFinancialFields', { user: staff.finance(), data: data({ QuoteReport: [] }) });
    await fn.call({ quote_id: 'q1', report_fields: { payment_1_verified: true, hd_fee_pct: 12.5, random_field: 'x' } });
    const r = env.records('QuoteReport')[0];
    expect(r).toMatchObject({ quote_id: 'q1', payment_1_verified: true, hd_fee_pct: 12.5 });
    expect(r.random_field).toBeUndefined();
  });

  it('commission is not recomputed once a payout is recorded (commission lock): finance\'s percent is stored, amount untouched', async () => {
    const { env, fn } = await setup('updateFinancialFields', { user: staff.finance(), data: data({ QuoteReport: [{ id: 'r1', quote_id: 'q1', commission_paid_1: 500 }] }) });
    await fn.call({ quote_id: 'q1', quote_fields: { commission_percent: 12 } });
    expect(env.records('Quote')[0]).toMatchObject({ commission_percent: 12, commission_amount: 1800 });
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: commission rate source and Tub-to-Shower rule (rules 9, 10)', () => {
    it('finance sets 10% on a quote with no line items: amount = 10% of subtotal', async () => {
      const { env, fn } = await setup('updateFinancialFields', { user: staff.finance(), data: data() });
      await fn.call({ quote_id: 'q1', quote_fields: { commission_percent: 10 } });
      expect(env.records('Quote')[0]).toMatchObject({ commission_amount: 2000, commission_slab: '10%' });
    });

    it('a 0% entry falls back to 9%', async () => {
      const { env, fn } = await setup('updateFinancialFields', { user: staff.finance(), data: data() });
      await fn.call({ quote_id: 'q1', quote_fields: { commission_percent: 0 } });
      expect(env.records('Quote')[0]).toMatchObject({ commission_amount: 1800, commission_slab: '9%' });
    });

    it('Tub to Shower under $9,000 is a flat $250 regardless of the percent', async () => {
      const { env, fn } = await setup('updateFinancialFields', {
        user: staff.finance(), data: data({ Quote: [{ id: 'q1', subtotal: 8000, renovation_type: 'Tub to Shower Conversion' }] }),
      });
      await fn.call({ quote_id: 'q1', quote_fields: { commission_percent: 10 } });
      expect(env.records('Quote')[0]).toMatchObject({ commission_amount: 250, commission_slab: 'Flat $250' });
    });
  });
});

describe('submitMaterialRequest', () => {
  const data = (over = {}) => ({
    Quote: [{ id: 'q1', quote_number: 'TC-1', customer_name: 'Test Customer', customer_address: '1 Test St', renovation_type: 'Kitchen', lead_id: 'L1' }],
    AppSettings: [{ key: 'notification_cc_emails', value: JSON.stringify(['cc@example.test']) }],
    ...over,
  });

  it('creates the material order if missing, one line + one request per material, and notifies every PO orderer (and CC)', async () => {
    const { env, fn } = await setup('submitMaterialRequest', { user: staff.pm(), users: [staff.poOrderer(), staff.rep()], data: data() });
    const res = await fn.call({
      quote_id: 'q1', needed_by_date: '2026-12-05', notes: 'For the niche',
      materials: [{ material_name: ' Schluter strip ', quantity: '3', qty_unit: 'FT' }, { material_name: 'Thinset', quantity: 0, qty_unit: 'bags' }],
    });
    expect(res.status).toBe(200);
    const order = env.records('MaterialOrder')[0];
    expect(order).toMatchObject({ quote_id: 'q1', order_number: 'TC-1', status: 'Incomplete', po_status: 'Pending', lead_id: 'L1' });
    const lines = env.records('MaterialLineItem');
    expect(lines.map((l) => [l.material, l.quantity, l.qty_unit])).toEqual([['Schluter strip', 3, 'FT'], ['Thinset', 1, 'Each']]);
    expect(lines[0]).toMatchObject({ material_order_id: order.id, description: 'PM-requested material — For the niche — Needed by 2026-12-05' });
    const reqs = env.records('MaterialRequest');
    expect(reqs).toHaveLength(2);
    expect(reqs[0]).toMatchObject({ requested_by_email: 'pm@example.test', status: 'pending', material_line_item_id: lines[0].id, needed_by_date: '2026-12-05' });
    expect(env.records('Notification').map((n) => n.user_email)).toEqual(['po@example.test']);
    const mails = env.emails();
    expect(mails.map((m) => m.to[0]).sort()).toEqual(['cc@example.test', 'po@example.test']);
    expect(mails.find((m) => m.to[0] === 'po@example.test').subject).toBe('[Material Requests] Job TC-1 — Test Customer');
  });

  it('reuses the existing material order', async () => {
    const { env, fn } = await setup('submitMaterialRequest', { user: staff.pm(), data: data({ MaterialOrder: [{ id: 'mo-existing', quote_id: 'q1' }] }) });
    await fn.call({ quote_id: 'q1', material_name: 'Grout', quantity: 2 });
    expect(env.records('MaterialOrder')).toHaveLength(1);
    expect(env.records('MaterialLineItem')[0].material_order_id).toBe('mo-existing');
  });

  it('refuses missing quote id, blank material names and anonymous callers', async () => {
    const { env, fn } = await setup('submitMaterialRequest', { user: staff.pm(), data: data() });
    expect((await fn.call({ quote_id: 'q1', materials: [{ material_name: '  ' }] })).status).toBe(400);
    expect((await fn.call({ materials: [{ material_name: 'x' }] })).status).toBe(400);
    expect((await fn.call({ quote_id: 'q1', material_name: 'x' }, { anonymous: true })).status).toBeGreaterThanOrEqual(401);
    expect(env.writes()).toEqual([]);
  });
});

describe('rescheduleContractorTasks', () => {
  const data = () => ({
    Subcontractor: [{ id: 's1', name: 'Acme Plumbing', installer_email: 'sub@example.test' }],
    ScheduleTask: [
      { id: 't-mine', quote_id: 'q1', name: 'Rough-in', trade: 'Plumbing', assigned_contractor_name: 'Acme Plumbing', start_date: '2026-12-01', end_date: '2026-12-02' },
      { id: 't-other', quote_id: 'q1', name: 'Wiring', trade: 'Electrical', assigned_contractor_name: 'Volt Co', start_date: '2026-12-01' },
    ],
    Quote: [{ id: 'q1', quote_number: 'TC-1', customer_name: 'Test Customer' }],
  });

  it('a subcontractor moves only their own task; the other is untouched; staff get a reschedule alert with days moved', async () => {
    const { env, fn } = await setup('rescheduleContractorTasks', { user: staff.subcontractor(), data: data() });
    const res = await fn.call({ tasks: [{ id: 't-mine', start_date: '2026-12-04', end_date: '2026-12-05' }, { id: 't-other', start_date: '2026-12-09' }, { id: 'missing', start_date: '2026-12-09' }] });
    expect(res.json).toEqual({ updated: 1, alerts: 1 });
    const tasks = Object.fromEntries(env.records('ScheduleTask').map((t) => [t.id, t]));
    expect(tasks['t-mine']).toMatchObject({ start_date: '2026-12-04', end_date: '2026-12-05' });
    expect(tasks['t-other'].start_date).toBe('2026-12-01');
    expect(env.records('ScheduleRescheduleAlert')[0]).toMatchObject({
      schedule_task_id: 't-mine', quote_number: 'TC-1', subcontractor_name: 'Acme Plumbing', changed_by_email: 'sub@example.test',
      previous_start_date: '2026-12-01', new_start_date: '2026-12-04', days_moved: 3, acknowledged: false,
    });
  });

  it('staff move any task without creating alerts', async () => {
    const { env, fn } = await setup('rescheduleContractorTasks', { user: staff.scheduling(), data: data() });
    const res = await fn.call({ tasks: [{ id: 't-other', start_date: '2026-12-09' }] });
    expect(res.json).toEqual({ updated: 1, alerts: 0 });
    expect(env.records('ScheduleRescheduleAlert')).toEqual([]);
  });

  it('a non-staff user with no subcontractor record is refused; empty task list is 400; anonymous 401', async () => {
    const { env, fn } = await setup('rescheduleContractorTasks', { user: staff.rep(), data: data() });
    expect((await fn.call({ tasks: [{ id: 't-mine', start_date: '2026-12-09' }] })).status).toBe(403);
    expect((await fn.call({ tasks: [] })).status).toBe(400);
    expect((await fn.call({ tasks: [{ id: 't-mine', start_date: '2026-12-09' }] }, { anonymous: true })).status).toBe(401);
    expect(env.writes()).toEqual([]);
  });
});

describe('generateRoughMaterialsOnP1', () => {
  const sold = { id: 'q1', quote_number: 'TC-1', customer_name: 'Test Customer', renovation_type: '3PC Bathroom', status: 'Sold' };

  it('P1 gate on a sold job: starts one advisor conversation with the kickoff prompt and records a running run', async () => {
    const { env, fn } = await setup('generateRoughMaterialsOnP1', { data: { Quote: [sold] } });
    const res = await fn.call({ quote_id: 'q1', gate: 'p1' }, { anonymous: true });
    expect(res.json).toMatchObject({ success: true, status: 'running', quote_number: 'TC-1' });
    const run = env.records('RoughMaterialRun')[0];
    expect(run).toMatchObject({ quote_id: 'q1', status: 'running', source: 'automation', conversation_name: 'Test Customer Rough Materials List' });
    const conv = env.calls((e) => e.type === 'agent' && e.op === 'createConversation')[0];
    expect(conv.args.agent_name).toBe('rough_materials_advisor');
    const msg = env.calls((e) => e.type === 'agent' && e.op === 'addMessage')[0];
    expect(msg.args[1].content).toContain('TC-1');
  });

  it('a second trigger re-attaches to the running run instead of starting another conversation', async () => {
    const { env, fn } = await setup('generateRoughMaterialsOnP1', { data: { Quote: [sold], RoughMaterialRun: [{ id: 'run1', quote_id: 'q1', status: 'running', conversation_id: 'c1' }] } });
    const res = await fn.call({ quote_id: 'q1' }, { anonymous: true });
    expect(res.json).toMatchObject({ run_id: 'run1', conversation_id: 'c1' });
    expect(env.records('RoughMaterialRun')).toHaveLength(1);
    expect(env.calls((e) => e.type === 'agent' && e.op === 'createConversation')).toEqual([]);
  });

  it('automation skips unsold quotes, add-ons and jobs already generated', async () => {
    const cases = [
      [{ ...sold, status: 'Sent' }, /not sold/],
      [{ ...sold, parent_quote_id: 'p' }, /Add-on/],
      [{ ...sold, rough_materials_generated_at: daysAgo(1) }, /already generated/],
    ];
    for (const [q, msg] of cases) {
      const { env, fn } = await setup('generateRoughMaterialsOnP1', { data: { Quote: [q] } });
      const res = await fn.call({ quote_id: 'q1', gate: 'p1' }, { anonymous: true });
      expect(res.json.skipped).toMatch(msg);
      expect(env.writes()).toEqual([]);
    }
  });

  it('documentation gate (entity event): runs only when documentation is complete', async () => {
    const { env, fn } = await setup('generateRoughMaterialsOnP1', { data: { Quote: [{ ...sold, documentation_status: 'flagged' }] } });
    const res = await fn.call({ event: { type: 'update', entity_name: 'Quote', entity_id: 'q1' }, data: { id: 'q1' } }, { anonymous: true });
    expect(res.json.skipped).toBe('Documentation not complete');
    expect((await fn.call({ event: { type: 'create', entity_name: 'Quote' } }, { anonymous: true })).json.skipped).toBe('Not a Quote update');
    expect(env.writes()).toEqual([]);
  });
});

describe('flagSchedulingScopeChange', () => {
  const quote = (o = {}) => ({ id: 'q1', quote_number: 'TC-1', customer_name: 'Test Customer', district: 'East', ...o });
  const users = [
    staff.scheduling({ assigned_districts: ['East'] }),
    staff.scheduling({ id: 'u-sch2', email: 'sched-west@example.test', assigned_districts: ['West'] }),
    staff.admin(),
  ];

  it('flags the quote and emails scheduling for that district plus admins (Resend), logging each email', async () => {
    const { env, fn } = await setup('flagSchedulingScopeChange', { users, data: { Quote: [quote()] }, secrets: { RESEND_API_KEY: 're_test' } });
    const res = await fn.call({ quote_id: 'q1', notes: 'Customer added a niche', user_email: 'pm@example.test' }, { anonymous: true });
    expect(res.json).toMatchObject({ success: true, notified: 2, emailed: 2 });
    expect(env.records('Quote')[0]).toMatchObject({ scope_change_for_scheduling: true, scope_change_for_scheduling_note: 'Customer added a niche', scope_change_for_scheduling_by: 'pm@example.test' });
    expect(env.emails().map((e) => e.to[0]).sort()).toEqual(['admin@example.test', 'scheduling@example.test']);
    expect(env.emails()[0].subject).toBe('📋 Scope Changed — Test Customer (Job TC-1)');
    expect(env.records('EmailLog').map((l) => l.status)).toEqual(['success', 'success']);
    expect(env.records('Notification')).toHaveLength(2);
  });

  it('the same note again, or any change within 15 minutes, sets the flag but sends nothing', async () => {
    const { env, fn } = await setup('flagSchedulingScopeChange', {
      users, secrets: { RESEND_API_KEY: 're_test' },
      data: { Quote: [quote({ scope_change_for_scheduling_note: 'Same note', scope_change_for_scheduling_at: daysAgo(2) })] },
    });
    const dup = await fn.call({ quote_id: 'q1', notes: 'Same note' }, { anonymous: true });
    expect(dup.json).toMatchObject({ suppressed: true, message: expect.stringContaining('duplicate') });
    const first = await fn.call({ quote_id: 'q1', source: 'attachment', attachment_type: 'Drawing', attachment_name: 'plan.pdf' }, { anonymous: true });
    expect(first.json.notified).toBe(2);
    const soon = await fn.call({ quote_id: 'q1', notes: 'Another change' }, { anonymous: true });
    expect(soon.json.message).toMatch(/cooldown/);
    expect(env.emails()).toHaveLength(2);
    expect(env.records('Quote')[0].scope_change_for_scheduling_note).toBe('Another change');
  });

  it('without RESEND_API_KEY the email is logged as failed (not silently dropped)', async () => {
    const { env, fn } = await setup('flagSchedulingScopeChange', { users: [staff.admin()], data: { Quote: [quote()] } });
    const res = await fn.call({ quote_id: 'q1', notes: 'x' }, { anonymous: true });
    expect(res.json).toMatchObject({ notified: 1, emailed: 0 });
    expect(env.records('EmailLog')[0]).toMatchObject({ status: 'failed', error_details: 'RESEND_API_KEY not set' });
  });

  // When fixed, change it.fails to it.
  it.fails('KNOWN BUG S10: an anonymous caller cannot flag a sold job and email scheduling', async () => {
    const { env, fn } = await setup('flagSchedulingScopeChange', { users, data: { Quote: [quote()] }, secrets: { RESEND_API_KEY: 're_test' } });
    const res = await fn.call({ quote_id: 'q1', notes: 'Fake change' }, { anonymous: true });
    expect([401, 403]).toContain(res.status);
    expect(env.emails()).toEqual([]);
  });
});

describe('logMaterialLineItemChange', () => {
  it('logs create/update/delete with changed fields; marks email pending only for sold jobs', async () => {
    const { env, fn } = await setup('logMaterialLineItemChange', { users: [staff.pm()], data: { Quote: [{ id: 'q-sold', status: 'Sold' }, { id: 'q-draft', status: 'Draft' }] } });
    await fn.call({ event: { type: 'create' }, data: { id: 'm1', quote_id: 'q-sold', material: 'Grout', created_by: 'pm@example.test' } }, { anonymous: true });
    await fn.call({ event: { type: 'update' }, data: { id: 'm1', quote_id: 'q-sold', material: 'Grout', quantity: 3, sku: 'G1' }, old_data: { material: 'Grout', quantity: 2, sku: 'G1' } }, { anonymous: true });
    await fn.call({ event: { type: 'update' }, data: { id: 'm1', quote_id: 'q-sold', material: 'Grout', notes: 'x' }, old_data: { material: 'Grout', notes: 'y' } }, { anonymous: true });
    await fn.call({ event: { type: 'delete' }, data: { id: 'm2', quote_id: 'q-draft', material: 'Tile', created_by: 'service+1@no-reply.base44.com' } }, { anonymous: true });
    const logs = env.records('MaterialLineItemLog');
    expect(logs.map((l) => [l.action, l.email_pending, l.actor_name])).toEqual([
      ['created', true, 'Test PM'], ['updated', true, 'unknown'], ['deleted', false, 'System'],
    ]);
    expect(logs[1]).toMatchObject({ description: 'Updated Quantity on "Grout"' });
    expect(JSON.parse(logs[1].changes)).toEqual({ quantity: { old: 2, new: 3 } });
  });
});
