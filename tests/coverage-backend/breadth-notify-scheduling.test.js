// Breadth tests: scheduling / purchasing date notifications and the high
// material cost alert.
//
// Functions covered: notifyCustomerDeliveryDate, notifyHighMaterialCost,
//   notifyContractorJobAssigned, notifyJobStartDate, notifyTradeScheduled.
// Finding IDs: A5 (notifyContractorJobAssigned sends from
//   notifications@tricoastrenovations.ca, review A5), S18 (login but no role check),
//   plus:
//   NEW-N4 notifyContractorJobAssigned/entry.ts:119-131 — the Resend v4 SDK returns
//          { error } instead of throwing, so a rejected send is counted as a success
//          (fail_count is always 0; scheduling is told the contractor was emailed).
//
// Plain English: when scheduling sets a delivery date or a start date, purchasing
// is told the "order materials by" date (3 days before start) and finance is asked
// to verify the 2nd payment; linked material orders get the delivery date. A sold
// job whose raw material cost is over 30% of the pre-markup subtotal alerts finance
// and admins, but not again on an autosave that changed nothing. A contractor
// assigned to a trade gets an email with the job and that trade's start date.
//
// Synthetic data only.
import { describe, expect, it } from 'vitest';
import { setup, staff, recipients, useHarness } from './_helpers.js';

useHarness();

const RESEND = { RESEND_API_KEY: 're_test_key' };
const quote = (o = {}) => ({ id: 'q1', quote_number: 'TC-1400', customer_name: 'Cust Sched', customer_address: '2 Test Ave', status: 'Sold', renovation_type: 'Bathroom', ...o });

// ---------------------------------------------------------------- notifyCustomerDeliveryDate
describe('notifyCustomerDeliveryDate', () => {
  it('requires login and both fields', async () => {
    const { fn } = await setup('notifyCustomerDeliveryDate', { user: staff.scheduling(), data: { Quote: [quote()] } });
    expect((await fn.call({ quoteId: 'q1', deliveryDate: '2026-12-10' }, { anonymous: true })).status).toBe(500); // auth.me rejects
    expect((await fn.call({ quoteId: 'q1' })).status).toBe(400);
  });

  it('syncs the date onto linked material orders and tells purchasing + CC with the order-by date', async () => {
    const { env, fn } = await setup('notifyCustomerDeliveryDate', {
      user: staff.scheduling(),
      users: [staff.poOrderer()],
      data: {
        Quote: [quote({ job_start_date: '2026-12-14' })],
        MaterialOrder: [{ id: 'mo1', quote_id: 'q1', delivery_date: '2026-12-01' }, { id: 'mo2', quote_id: 'q1', delivery_date: '2026-12-10' }, { id: 'mo3', quote_id: 'other' }],
        AppSettings: [{ key: 'notification_cc_emails', value: JSON.stringify(['cc@example.test', 'po@example.test']) }],
      },
    });
    const res = await fn.call({ quoteId: 'q1', deliveryDate: '2026-12-10' });
    expect(res.json).toMatchObject({ notified: 2, syncedMaterialOrders: 1 });
    const orders = Object.fromEntries(env.records('MaterialOrder').map((o) => [o.id, o.delivery_date]));
    expect(orders).toEqual({ mo1: '2026-12-10', mo2: '2026-12-10', mo3: undefined });
    expect(recipients(env).sort()).toEqual(['cc@example.test', 'po@example.test']);
    const mail = env.emails()[0];
    expect(mail.subject).toBe('📦 Customer Delivery Date Set — Cust Sched (TC-1400) due December 10, 2026');
    expect(mail.body).toContain('December 11, 2026'); // order materials by = start - 3 days
    expect(env.records('Notification')[0].message).toContain('Job start: December 14, 2026.');
  });

  it('no start date yet: says so', async () => {
    const { env, fn } = await setup('notifyCustomerDeliveryDate', { user: staff.scheduling(), users: [staff.poOrderer()], data: { Quote: [quote()] } });
    await fn.call({ quoteId: 'q1', deliveryDate: '2026-12-10' });
    expect(env.emails()[0].body).toContain('TBD once start date set');
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: who may set delivery dates? (S18)', () => {
    it('a subcontractor login can rewrite the delivery date on every material order of any quote', async () => {
      const { env, fn } = await setup('notifyCustomerDeliveryDate', {
        user: staff.subcontractor(),
        data: { Quote: [quote()], MaterialOrder: [{ id: 'mo1', quote_id: 'q1', delivery_date: '2026-12-01' }] },
      });
      await fn.call({ quoteId: 'q1', deliveryDate: '2027-06-30' });
      expect(env.records('MaterialOrder')[0].delivery_date).toBe('2027-06-30');
    });
  });
});

// ---------------------------------------------------------------- notifyHighMaterialCost
describe('notifyHighMaterialCost', () => {
  // subtotal 11550 with 1550 materials markup -> 10000 pre-markup; raw materials 3100 = 31%.
  const evt = (o = {}, old = {}) => ({
    event: { entity_name: 'Quote', type: 'update' },
    data: { id: 'q1', quote_number: 'TC-1500', customer_name: 'Cust Mat', status: 'Sold', subtotal: 11550, materials_markup: 1550, material_total: 4805, total: 13051.5, ...o },
    old_data: { subtotal: 11000, material_total: 4000, ...old },
  });
  const lines = (allowance = 3100) => [
    { quote_id: 'q1', material: 'Tile', unit_price: 0, material_allowance: allowance / 2, quantity: 2 },
  ];

  it('alerts finance + admin with the net-cost ratio when raw materials exceed 30% of pre-markup subtotal', async () => {
    const { env, fn } = await setup('notifyHighMaterialCost', {
      secrets: RESEND,
      users: [staff.finance(), staff.admin(), staff.rep()],
      data: { MaterialLineItem: lines() },
    });
    const res = await fn.call(evt());
    expect(res.json).toMatchObject({ flagged: true, material_pct: '31.0', notified: 2 });
    expect(recipients(env).sort()).toEqual(['admin@example.test', 'finance@example.test']);
    expect(env.emails()[0].body).toContain('$3100.00');
    expect(env.emails()[0].body).toContain('$10000.00');
    expect(env.records('Notification')[0].message).toContain('net material cost is 31.0% of subtotal ($3100.00 / $10000.00)');
  });

  it('within threshold (credits reduce the net) is not flagged', async () => {
    const { env, fn } = await setup('notifyHighMaterialCost', {
      secrets: RESEND, users: [staff.finance()],
      data: { MaterialLineItem: [...lines(), { quote_id: 'q1', material: 'Credit', unit_price: -200, quantity: 1 }] },
    });
    const res = await fn.call(evt());
    expect(res.json.skipped).toMatch(/29\.0% is within threshold/);
    expect(env.emails()).toEqual([]);
  });

  it('unsold quote, zero subtotal, and unchanged financials are all skipped', async () => {
    const { env, fn } = await setup('notifyHighMaterialCost', { secrets: RESEND, users: [staff.finance()], data: { MaterialLineItem: lines() } });
    expect((await fn.call(evt({ status: 'Sent' }))).json.skipped).toMatch(/only alerting on sold jobs/);
    expect((await fn.call(evt({ subtotal: 0, materials_markup: 0 }))).json.skipped).toMatch(/zero/);
    expect((await fn.call(evt({}, { subtotal: 11550, material_total: 4805 }))).json.skipped).toMatch(/unchanged/);
    expect(env.emails()).toEqual([]);
  });
});

// ---------------------------------------------------------------- notifyContractorJobAssigned
describe('notifyContractorJobAssigned', () => {
  const data = () => ({
    Quote: [quote({ trade_start_dates: { Plumbing: { date: '2026-12-20' } } })],
    Subcontractor: [{ name: 'Pipe Co', email: 'pipe@example.test', installer_email: 'inst@example.test', contacts: [{ email: 'office@example.test' }], installers: [{ email: 'pipe@example.test' }] }],
  });

  it('emails every address on the subcontractor (deduplicated) with the trade start date', async () => {
    const { env, fn } = await setup('notifyContractorJobAssigned', {
      secrets: RESEND, user: staff.scheduling(),
      users: [{ id: 'u-c', email: 'crew@example.test', full_name: 'pipe co', role: 'contractor' }],
      data: data(),
    });
    const res = await fn.call({ quoteId: 'q1', trade: 'Plumbing', startDate: '2026-12-01', contractorName: 'PIPE CO' });
    expect(res.json.sent_to.sort()).toEqual(['crew@example.test', 'inst@example.test', 'office@example.test', 'pipe@example.test']);
    const mail = env.emails()[0];
    expect(mail.subject).toBe('New Job Assignment — Cust Sched (Plumbing)');
    expect(mail.body).toContain('December 20, 2026'); // the trade's own date wins over startDate
    expect(mail.body).not.toContain('December 1, 2026');
  });

  it('unknown contractor: nothing sent', async () => {
    const { env, fn } = await setup('notifyContractorJobAssigned', { secrets: RESEND, user: staff.scheduling(), data: data() });
    const res = await fn.call({ quoteId: 'q1', trade: 'Tile', contractorName: 'Nobody' });
    expect(res.json.success).toBe(false);
    expect(env.emails()).toEqual([]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-N4: a send rejected by Resend is reported as a failure, not a success', async () => {
    const { env, fn } = await setup('notifyContractorJobAssigned', { secrets: RESEND, user: staff.scheduling(), data: data() });
    env.onFetch('https://api.resend.com', () => ({ status: 403, json: { message: 'domain not verified' } }));
    const res = await fn.call({ quoteId: 'q1', trade: 'Plumbing', contractorName: 'Pipe Co' });
    expect(res.json.success_count).toBe(0);
    expect(res.json.fail_count).toBe(3);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG A5: job-assignment email comes from the verified tricoast-os.com domain', async () => {
    const { env, fn } = await setup('notifyContractorJobAssigned', { secrets: RESEND, user: staff.scheduling(), data: data() });
    await fn.call({ quoteId: 'q1', trade: 'Plumbing', contractorName: 'Pipe Co' });
    expect(env.emails().length).toBeGreaterThan(0);
    for (const e of env.emails()) expect(e.raw.from).toMatch(/@tricoast-os\.com>?$/);
  });
});

// ---------------------------------------------------------------- notifyJobStartDate
describe('notifyJobStartDate', () => {
  it('emails purchasing the order-by date and asks finance roles to verify payment 2 (in-app)', async () => {
    const { env, fn } = await setup('notifyJobStartDate', {
      user: staff.scheduling(),
      users: [staff.poOrderer(), staff.finance(), staff.contractAdmin(), staff.rep()],
      data: { Quote: [quote()] },
    });
    const res = await fn.call({ quoteId: 'q1', startDate: '2026-12-14' });
    expect(res.json.notified).toBe(3);
    expect(recipients(env)).toEqual(['po@example.test']);
    expect(env.emails()[0].subject).toBe('📅 Job Start Date Set — Cust Sched (TC-1400) starts December 14, 2026');
    expect(env.emails()[0].body).toContain('December 11, 2026');
    const fin = env.records('Notification').filter((n) => n.type === 'scheduling');
    expect(fin.map((n) => n.user_email).sort()).toEqual(['contracts@example.test', 'finance@example.test']);
    expect(fin[0].message).toBe('💳 Finance: Please verify the 2nd payment for Cust Sched (TC-1400). Job is scheduled to start December 14, 2026.');
  });

  it('a disabled rule silences everyone', async () => {
    const { env, fn } = await setup('notifyJobStartDate', {
      user: staff.scheduling(), users: [staff.poOrderer(), staff.finance()],
      data: { Quote: [quote()], NotificationRule: [{ notification_key: 'job_start_date', enabled: false }] },
    });
    const res = await fn.call({ quoteId: 'q1', startDate: '2026-12-14' });
    expect(res.json.notified).toBe(0);
    expect(env.emails()).toEqual([]);
    expect(env.records('Notification')).toEqual([]);
  });

  it('missing start date is a 400', async () => {
    const { fn } = await setup('notifyJobStartDate', { user: staff.scheduling(), data: { Quote: [quote()] } });
    expect((await fn.call({ quoteId: 'q1' })).status).toBe(400);
  });
});

// ---------------------------------------------------------------- notifyTradeScheduled
describe('notifyTradeScheduled', () => {
  it('Labour: PO + finance in-app notices, and the assigned labour contractor is emailed', async () => {
    const { env, fn } = await setup('notifyTradeScheduled', {
      secrets: RESEND,
      user: staff.scheduling(),
      users: [staff.poOrderer(), staff.finance(), staff.admin()],
      functions: { notifyContractorJobAssigned: 'real' },
      data: {
        Quote: [quote({ trade_contractors: { Labour: 'Crew Co' } })],
        Subcontractor: [{ name: 'Crew Co', email: 'crew@example.test' }],
      },
    });
    const res = await fn.call({ quoteId: 'q1', trade: 'Labour', startDate: '2026-12-14' });
    expect(res.json).toEqual({ success: true, notified: 4 }); // po + admin (PO list), finance + admin (finance list)
    const po = env.records('Notification').find((n) => n.user_email === 'po@example.test');
    expect(po.message).toContain('Please ensure materials are ordered by December 11, 2026');
    expect(env.functionCalls('notifyContractorJobAssigned')[0].args).toMatchObject({ contractorName: 'Crew Co', trade: 'Labour' });
    expect(recipients(env)).toEqual(['crew@example.test']);
  });

  it('a non-Labour trade with no contractor notifies nobody', async () => {
    const { env, fn } = await setup('notifyTradeScheduled', { user: staff.scheduling(), users: [staff.poOrderer()], data: { Quote: [quote()] } });
    const res = await fn.call({ quoteId: 'q1', trade: 'Tile', startDate: '2026-12-14' });
    expect(res.json.notified).toBe(0);
    expect(env.records('Notification')).toEqual([]);
    expect(env.functionCalls()).toEqual([]);
  });
});
