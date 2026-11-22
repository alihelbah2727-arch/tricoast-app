/**
 * Module covered: base44/shared/purchasingReadiness.ts — the server copy of the
 * Purchasing Hub checklist used by the scheduled purchasing alerts, compared
 * item by item with the browser copy (src/lib/purchasingChecklist.js
 * buildChecklist) it says it mirrors.
 *
 * Findings: D6 context (dates). NEW-G3-7: daysUntilStart measures from local
 * midnight today to NOON of the start day and rounds, so every count is one
 * day high (purchasingReadiness.ts:72-76, same code in
 * src/lib/purchasingChecklist.js:151-158): the start day reads "1 day", and
 * the "materials not received before start" red flag first fires the day
 * AFTER the job started. The two copies agree on every scenario below
 * (no drift found). Pinned: readiness can only reach 100 % when the four
 * manual items and "missing-item follow-up" are ticked by hand.
 *
 * Plain English: for every sold job with a start date the alert job works out
 * a readiness percentage, what is still missing, and any red flags (PO over
 * budget or over $5,000 without approval, PO made after the start, materials
 * not on site by the start day, duplicate PO). These tests walk through those
 * rules with worked examples and check the alert e-mails go to the right
 * people.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createFakeBase44 } from '../harness/index.js';
import {
  getJobStartDate, daysUntilStart, scanPurchasingJobs, getAlertRecipients, sendAlertEmails,
} from '../../base44/shared/purchasingReadiness.ts';
import { buildChecklist } from '@/lib/purchasingChecklist';

afterEach(() => vi.useRealTimers());

const setToday = (isoLocal) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(isoLocal));
};

const MANUAL_DONE = Object.fromEntries(
  ['measurements_received', 'selections_confirmed', 'quantities_confirmed', 'substitutions_approved', 'missing_item_followup']
    .map((k) => [k, { status: 'complete' }]),
);

const readyQuote = (over = {}) => ({
  id: 'q1', status: 'Sold', job_start_date: '2026-12-01', region: 'Ontario', project_manager_name: 'Test PM',
  trade_contractors: { Tile: 'Sub A', Plumbing: 'Sub A', Electrical: null }, customer_signature_date: '2026-11-01',
  customer_address: '1 Test St', customer_phone: '555-0100', material_total: 4000, ...over,
});
const readyOrder = (over = {}) => ({
  id: 'mo1', quote_id: 'q1', vendor_name: 'Home Depot', po_email_sent_date: '2026-11-05', approval_status: 'approved',
  order_confirmation_received_date: '2026-11-06', delivery_date: '2026-11-28', hd_order_attachments: ['inv.pdf'],
  materials_arrived_date: '2026-11-28', total_amount: 4200, created_date: '2026-11-04T10:00:00Z', purchasing_checklist: MANUAL_DONE, ...over,
});
const readyItems = () => [
  { id: 'li1', quote_id: 'q1', material: 'Tile', unit_price: 4.5, material_type: 'Finished', source: 'Store' },
  { id: 'li2', quote_id: 'q1', material: 'Thinset', retail: 30, material_type: 'Rough' },
];

const scan = async ({ quotes, orders = [], items = [], rough = [], returns = [] }) => {
  const env = createFakeBase44({ data: { Quote: quotes, MaterialOrder: orders, MaterialLineItem: items, RoughMaterialList: rough, MaterialReturn: returns } });
  return scanPurchasingJobs(env.client);
};

describe('start date helpers', () => {
  it('earliest of job_start_date and every booked trade date (plain or {date})', () => {
    expect(getJobStartDate({ job_start_date: '2026-12-10', trade_start_dates: { Tile: '2026-12-03', Plumbing: { date: '2026-12-01' }, HVAC: null, X: { date: '' } } })).toBe('2026-12-01');
    expect(getJobStartDate({ trade_start_dates: { Tile: '2026-12-03' } })).toBe('2026-12-03');
    expect(getJobStartDate({})).toBeNull();
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G3-7: daysUntilStart is 0 on the start day and 10 for a start 10 days away', () => {
    setToday('2026-11-21T09:00:00');
    expect(daysUntilStart({ job_start_date: '2026-11-21' })).toBe(0);
    expect(daysUntilStart({ job_start_date: '2026-12-01' })).toBe(10);
  });

  it('pins today: noon-of-start minus local midnight is x.5 days, rounded UP — every count is one day high', () => {
    setToday('2026-11-21T09:00:00');
    expect(daysUntilStart({ job_start_date: '2026-11-21' })).toBe(1); // start day reads "1 day to go"
    expect(daysUntilStart({ job_start_date: '2026-11-22' })).toBe(2);
    expect(daysUntilStart({ job_start_date: '2026-11-20' })).toBe(-0); // a day late reads as 0
    expect(daysUntilStart({ job_start_date: '2026-11-14' })).toBe(-6);
    expect(daysUntilStart({ job_start_date: 'soon' })).toBeNull();
    expect(daysUntilStart({})).toBeNull();
  });
});

describe('scanPurchasingJobs', () => {
  it('only sold jobs with a start date are scanned', async () => {
    setToday('2026-11-21T12:00:00');
    const jobs = await scan({ quotes: [
      readyQuote({ id: 'a' }), readyQuote({ id: 'b', status: 'Sold Paid in Full' }),
      readyQuote({ id: 'c', status: 'Sent' }), readyQuote({ id: 'd', job_start_date: null }),
    ] });
    expect(jobs.map((j) => j.quote.id).sort()).toEqual(['a', 'b']);
  });

  it('a fully prepared job (manual items ticked) is 100 % and ready for start', async () => {
    setToday('2026-11-21T12:00:00');
    const [job] = await scan({ quotes: [readyQuote()], orders: [readyOrder()], items: readyItems(), rough: [{ quote_id: 'q1', status: 'approved' }] });
    // daysUntilStart reads 11 for a start 10 days away (NEW-G3-7).
    expect(job).toMatchObject({ startDate: '2026-12-01', daysUntilStart: 11, readinessPct: 100, readyForStart: true, incompleteCritical: [], pendingApproval: false, materialsReceived: true, exceptions: 0 });
  });

  it('CURRENT BEHAVIOUR: without the manual ticks the same job tops out at 26/31 = 84 %', async () => {
    setToday('2026-11-21T12:00:00');
    const [job] = await scan({ quotes: [readyQuote()], orders: [readyOrder({ purchasing_checklist: {} })], items: readyItems(), rough: [{ quote_id: 'q1', status: 'approved' }] });
    expect(job.readinessPct).toBe(84);
    expect(job.readyForStart).toBe(false);
    expect(job.incompleteCritical.map((i) => i.key)).toEqual(['measurements_received', 'selections_confirmed', 'quantities_confirmed', 'substitutions_approved', 'missing_item_followup']);
  });

  it('red flags: PO > 110 % of the material budget, >= $5,000 unapproved, created after start, duplicate', async () => {
    setToday('2026-11-21T12:00:00');
    const [job] = await scan({
      quotes: [readyQuote({ material_total: 4000 })],
      orders: [readyOrder({ total_amount: 5000, approval_status: 'pending_approval', created_date: '2026-12-02T09:00:00Z', duplicate_flag: true })],
      items: readyItems(),
    });
    expect(job.exceptions).toBe(4); // over budget (5000 > 4400), over threshold, after start, duplicate
    expect(job.pendingApproval).toBe(true);
    expect(job.readyForStart).toBe(false);
    // $4,400 exactly is not over budget; $4,999.99 is under the threshold.
    const [ok] = await scan({ quotes: [readyQuote()], orders: [readyOrder({ total_amount: 4400 })], items: readyItems() });
    expect(ok.exceptions).toBe(0);
    const [under] = await scan({ quotes: [readyQuote({ material_total: 10000 })], orders: [readyOrder({ total_amount: 4999.99, approval_status: 'rejected' })], items: readyItems() });
    expect(under.exceptions).toBe(0);
    expect(under.incompleteCritical.map((i) => i.key)).toContain('approval_received');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G3-7: materials not on site ON the start day raise the "not received before start" flag', async () => {
    setToday('2026-12-01T08:00:00');
    const [today] = await scan({ quotes: [readyQuote()], orders: [readyOrder({ materials_arrived_date: null })], items: readyItems() });
    expect(today.exceptions).toBe(1);
  });

  it('pins today: the flag only fires the day AFTER the start; the day before never fires', async () => {
    const notArrived = readyOrder({ materials_arrived_date: null });
    setToday('2026-12-01T08:00:00');
    const [today] = await scan({ quotes: [readyQuote()], orders: [notArrived], items: readyItems() });
    expect(today.exceptions).toBe(0);
    expect(today.materialsReceived).toBe(false);
    setToday('2026-11-30T08:00:00');
    const [dayBefore] = await scan({ quotes: [readyQuote()], orders: [notArrived], items: readyItems() });
    expect(dayBefore.exceptions).toBe(0);
    setToday('2026-12-02T08:00:00');
    const [dayAfter] = await scan({ quotes: [readyQuote()], orders: [notArrived], items: readyItems() });
    expect(dayAfter.exceptions).toBe(1);
  });

  it('every line received on site counts as arrived', async () => {
    const notArrived = readyOrder({ materials_arrived_date: null });
    setToday('2026-12-02T08:00:00');
    const items = readyItems().map((i) => ({ ...i, received_on_site: true }));
    const [onSite] = await scan({ quotes: [readyQuote()], orders: [notArrived], items });
    expect(onSite.exceptions).toBe(0);
    expect(onSite.materialsReceived).toBe(true);
  });

  it('missing PM / contractor / contract / region make "required info" a red flag', async () => {
    setToday('2026-11-21T12:00:00');
    const [job] = await scan({ quotes: [readyQuote({ region: '', project_manager_name: '', trade_contractors: {}, customer_signature_date: null })] });
    expect(job.exceptions).toBe(1);
    expect(job.mo).toBeUndefined();
    const keys = job.incompleteCritical.map((i) => i.key);
    expect(keys).toEqual(expect.arrayContaining(['territory_assigned', 'pm_assigned', 'contractor_assigned', 'contract_signed', 'po_drafted']));
  });

  it('vendor confirmation is overdue once the delivery date has arrived without a confirmation', async () => {
    setToday('2026-11-28T12:00:00');
    const [job] = await scan({ quotes: [readyQuote()], orders: [readyOrder({ order_confirmation_received_date: null })], items: readyItems() });
    expect(job.exceptions).toBe(1);
  });

  it('returns: only those on this job\'s orders count; all credited -> complete', async () => {
    setToday('2026-11-21T12:00:00');
    const base = { quotes: [readyQuote()], orders: [readyOrder()], items: readyItems(), rough: [{ quote_id: 'q1', status: 'approved' }] };
    const [pending] = await scan({ ...base, returns: [{ material_order_id: 'mo1', status: 'Requested' }, { material_order_id: 'other', status: 'Requested' }] });
    expect(pending.incompleteCritical.map((i) => i.key)).toEqual(['credits_returns_completed']);
    const [credited] = await scan({ ...base, returns: [{ material_order_id: 'mo1', status: 'Credited' }] });
    expect(credited.readinessPct).toBe(100);
  });
});

describe('server checklist agrees with the browser Purchasing Hub (src/lib/purchasingChecklist.js)', () => {
  const scenarios = {
    ready: { quote: readyQuote(), mo: readyOrder(), lineItems: readyItems(), roughLists: [{ status: 'approved' }], returns: [] },
    bare: { quote: readyQuote({ region: '', project_manager_name: '', trade_contractors: {}, customer_signature_date: null, customer_address: '', customer_phone: '' }), mo: undefined, lineItems: [], roughLists: [], returns: [] },
    messy: {
      quote: readyQuote(),
      mo: readyOrder({ purchasing_checklist: {}, approval_status: 'pending_approval', po_email_sent_date: null, materials_arrived_date: null, credit_claim_status: 'Pending', online_order_not_received_reason: 'late', total_amount: 6000 }),
      lineItems: [
        { quote_id: 'q1', material: 'Tile', source: 'Online', online_order_status: 'Shipped', needs_review: true, po_sent_date: '2026-11-10' },
        { quote_id: 'q1', material: 'Grout', material_type: 'Finished' },
      ],
      roughLists: [{ status: 'draft' }],
      returns: [{ material_order_id: 'mo1', status: 'Requested' }],
    },
  };

  for (const [name, ctx] of Object.entries(scenarios)) {
    it(`same readiness, readyForStart and outstanding items: ${name}`, async () => {
      setToday('2026-11-21T12:00:00');
      const [job] = await scan({
        quotes: [ctx.quote],
        orders: ctx.mo ? [ctx.mo] : [],
        items: ctx.lineItems.map((i) => ({ ...i, quote_id: 'q1' })),
        rough: ctx.roughLists.map((r) => ({ ...r, quote_id: 'q1' })),
        returns: ctx.returns,
      });
      const browser = buildChecklist(ctx);
      expect(job.readinessPct).toBe(browser.readinessPct);
      expect(job.readyForStart).toBe(browser.readyForStart);
      expect(job.exceptions).toBe(browser.exceptions);
      expect(job.incompleteCritical.length).toBe(browser.outstandingTaskCount);
      expect(job.pendingApproval).toBe(browser.pendingApprovals === 1);
    });
  }
});

describe('alert recipients and sending', () => {
  it('collects users of the given roles allowed by the notification rule, plus the CC list, de-duplicated', async () => {
    const env = createFakeBase44({
      users: [
        { email: 'po@example.test', role: 'po_orderer' },
        { email: 'pm@example.test', role: 'project_manager' },
        { email: 'sched@example.test', role: 'scheduling' },
        { email: '', role: 'po_orderer' },
      ],
      data: {
        NotificationRule: [{ notification_key: 'purchasing_alert', enabled: true, enabled_roles: ['po_orderer', 'project_manager'] }],
        AppSettings: [{ key: 'notification_cc_emails', value: '["cc@example.test","po@example.test"]' }],
      },
    });
    const r = await getAlertRecipients(env.client, 'purchasing_alert', ['po_orderer', 'project_manager', 'scheduling']);
    expect(r.sort()).toEqual(['cc@example.test', 'pm@example.test', 'po@example.test']);
  });

  it('a disabled rule leaves only the CC list', async () => {
    const env = createFakeBase44({
      users: [{ email: 'po@example.test', role: 'po_orderer' }],
      data: { NotificationRule: [{ notification_key: 'k', enabled: false }], AppSettings: [{ key: 'notification_cc_emails', value: '["cc@example.test"]' }] },
    });
    expect(await getAlertRecipients(env.client, 'k', ['po_orderer'])).toEqual(['cc@example.test']);
  });

  it('sendAlertEmails sends one in-app notification and one email per recipient', async () => {
    const env = createFakeBase44();
    const n = await sendAlertEmails(env.client, ['a@example.test', 'b@example.test'], 'Jobs starting soon', '<p>2 jobs</p>', '2 jobs need materials', 'purchasing_alert');
    expect(n).toBe(2);
    expect(env.records('Notification').map((x) => [x.user_email, x.type, x.message]).sort()).toEqual([
      ['a@example.test', 'purchasing_alert', '2 jobs need materials'], ['b@example.test', 'purchasing_alert', '2 jobs need materials'],
    ]);
    expect(env.emails().map((m) => [m.to[0], m.subject, m.body]).sort()).toEqual([
      ['a@example.test', 'Jobs starting soon', '<p>2 jobs</p>'], ['b@example.test', 'Jobs starting soon', '<p>2 jobs</p>'],
    ]);
    expect(await sendAlertEmails(env.client, [], 's', 'b', 'm')).toBe(0);
  });
});
