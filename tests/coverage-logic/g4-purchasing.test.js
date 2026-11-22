// @vitest-environment jsdom
/**
 * Modules covered: src/lib/purchasingChecklist.js, src/lib/purchasingChecklistSteps.js,
 * src/lib/purchasingAddOnLink.js, src/lib/purchasingAfsMaterials.js,
 * src/lib/editedSoldQuotes.js, src/lib/p1Verified.js.
 * Findings: D6 family (vendor-confirmation overdue uses the UTC "today"),
 * NEW-G4-4 (purchasing stage of a cancelled job, owner decision),
 * NEW-G4-6 (daysUntilStart is one day too many: the start-day materials
 * exception only fires the day after the start).
 *
 * Plain English: the Purchasing Hub decides, from existing records, how ready a
 * sold job is for its start date (a 5-section checklist plus "exceptions" such
 * as a PO over budget or over the $5,000 approval threshold), and a 9-step
 * checklist on the Material Orders tab. These tests walk a fully-ready job and
 * then break one thing at a time. Add-on / AFS purchase orders fold under the
 * parent job; edits after the sale are flagged; Payment-1 verification covers a
 * parent's add-ons. A cancelled job lands in the "Tentative" purchasing stage
 * (it is never excluded), and "vendor confirmation overdue" compares a local
 * delivery date with the UTC calendar day, so in the evening it flips a day early.
 * "Days until start" compares the start at noon with today at midnight and
 * rounds, so a job 7 days out shows 8 and a job starting today shows 1.
 */
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll, afterAll } from 'vitest';

vi.mock('@/api/base44Client', () => ({ base44: { entities: {}, integrations: { Core: {} }, auth: {} } }));

import {
  PURCHASING_STAGES, getPurchasingStageInfo, START_WEEK_TREE, NEXT_6_WEEKS, ITEM_STATUSES, CHECKLIST_SECTIONS,
  getPurchasingStage, getStartWeek, daysUntilStart, buildChecklist, readinessColor, getJobStartDate, getJobTerritory,
} from '@/lib/purchasingChecklist';
import { computePurchasingChecklistSteps } from '@/lib/purchasingChecklistSteps';
import {
  isAddOnQuote, quotesByIdMap, resolveParentMaterialOrder, buildChildQuotesByParent, buildChildOrdersByParent, orderIdsForJobFamily,
} from '@/lib/purchasingAddOnLink';
import { isAfsOrder, splitChildOrders, buildJobMaterialList } from '@/lib/purchasingAfsMaterials';
import { computeEditedSoldQuotes } from '@/lib/editedSoldQuotes';
import { computeP1VerifiedMap, filterP1Verified } from '@/lib/p1Verified';

const ORIGINAL_TZ = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/Toronto'; });
afterAll(() => { process.env.TZ = ORIGINAL_TZ; });

// "Today" is Wednesday June 10 2026, noon in Toronto.
beforeEach(() => { vi.useFakeTimers({ now: new Date(2026, 5, 10, 12, 0, 0), toFake: ['Date'] }); });
afterEach(() => { vi.useRealTimers(); });

const readyQuote = () => ({
  id: 'q1', status: 'Sold', job_start_date: '2026-06-20', region: 'Ontario', project_manager_name: 'PM One',
  trade_contractors: { Plumbing: 'Pipe Co', Electrical: 'Pipe Co', HVAC: '' }, customer_signature_date: '2026-05-01',
  customer_address: '1 Test St', customer_phone: '555-0100', material_total: 1000,
});
const readyMo = () => ({
  id: 'mo1', vendor_name: 'Vendor Co', po_email_sent_date: '2026-06-01', approval_status: 'approved',
  order_confirmation_received_date: '2026-06-02', delivery_date: '2026-06-15', hd_order_attachments: ['inv.pdf'],
  materials_arrived_date: '2026-06-08', credit_claim_status: 'Resolved', created_date: '2026-06-01T10:00:00', total_amount: 1050,
});
const readyCtx = (over = {}) => ({
  quote: readyQuote(), report: {}, mo: readyMo(),
  lineItems: [{ material: 'Tile', unit_price: 5, po_sent_date: '2026-06-01', received_on_site: true }],
  roughLists: [{ status: 'approved' }], returns: [], ...over,
});
const statusOf = (cl, key) => cl.items.find((i) => i.key === key).status;
const MANUAL_DONE = Object.fromEntries(
  ['measurements_received', 'selections_confirmed', 'quantities_confirmed', 'substitutions_approved']
    .map((k) => [k, { status: 'complete', assignee: 'Buyer', last_updated_by: 'Buyer' }]),
);

describe('purchasingChecklist constants and helpers', () => {
  it('stage list, help text and start-week buckets', () => {
    expect(PURCHASING_STAGES).toEqual(['Tentative', 'Confirmed', 'Purchasing Complete', 'New']);
    expect(getPurchasingStageInfo('New')).toMatch(/P1-verified/);
    expect(getPurchasingStageInfo('Nope')).toBe('');
    expect(START_WEEK_TREE.at(-1)).toEqual({ value: 'none', label: 'No Start Date' });
    expect(NEXT_6_WEEKS[0]).toBe('overdue');
    expect(ITEM_STATUSES).toContain('n_a');
    expect(CHECKLIST_SECTIONS.map((s) => s.items.length)).toEqual([8, 8, 8, 7, 7]);
  });

  it('readiness colour bands', () => {
    expect([100, 99, 75, 74, 40, 39, 0].map(readinessColor)).toEqual(['emerald', 'blue', 'blue', 'amber', 'amber', 'red', 'red']);
  });

  it('start date = earliest of job start and booked trade dates; days until start counts local days', () => {
    const q = { job_start_date: '2026-06-20', trade_start_dates: { Plumbing: { date: '2026-06-17' }, HVAC: '2026-06-25', Tile: null } };
    expect(getJobStartDate(q)).toBe('2026-06-17');
    expect(daysUntilStart({})).toBe(null);
    expect(daysUntilStart({ job_start_date: 'garbage' })).toBe(null);
    expect(getStartWeek({ job_start_date: '2026-06-11' })).toBe('this_week');
    expect(getStartWeek({ job_start_date: '2026-06-17' })).toBe('week_1');
    expect(getStartWeek({})).toBe('none');
    expect(typeof getJobTerritory({ region: 'Ontario' })).toBe('string');
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G4-6: a job starting in 7 days (June 17) is 7 days away, and one starting today is 0', () => {
    expect(daysUntilStart({ job_start_date: '2026-06-17' })).toBe(7);
    expect(daysUntilStart({ job_start_date: '2026-06-10' })).toBe(0);
  });

  it('pins today: start parsed at noon vs today at midnight, rounded -> one day too many (8, and 1 on the start day)', () => {
    expect(daysUntilStart({ job_start_date: '2026-06-17' })).toBe(8);
    expect(daysUntilStart({ job_start_date: '2026-06-10' })).toBe(1);
    expect(Math.abs(daysUntilStart({ job_start_date: '2026-06-09' }))).toBe(0); // (-0) the day AFTER the start reads as "0 days"
  });

  it('purchasing stage folds the scheduling stages', () => {
    expect(getPurchasingStage({ id: 'a' }, new Set(['a']))).toBe('Purchasing Complete');
    expect(getPurchasingStage({ id: 'a', job_start_date: '2026-06-01' })).toBe('Confirmed'); // In Progress
    expect(getPurchasingStage({ id: 'a', job_start_date: '2026-07-01' })).toBe('Confirmed'); // Scheduled
    expect(getPurchasingStage({ id: 'a', trade_start_dates: { P: { date: '2026-07-01', type: 'confirmed' } } })).toBe('Confirmed');
    expect(getPurchasingStage({ id: 'a', trade_start_dates: { P: { date: '2026-07-01', type: 'tentative' } } })).toBe('Tentative');
    expect(getPurchasingStage({ id: 'a' })).toBe('New'); // On Hold = untouched
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: where does a cancelled sold job sit in the Purchasing tree? (NEW-G4-4)', () => {
    it('a Cancelled job is reported as "Tentative" (it is not excluded)', () => {
      expect(getPurchasingStage({ id: 'a', status: 'Cancelled', job_start_date: '2026-07-01' })).toBe('Tentative');
    });
  });
});

describe('purchasingChecklist.buildChecklist', () => {
  it('a fully-ready job with the manual checks ticked is 100% and ready for start', () => {
    const ctx = readyCtx();
    ctx.mo.purchasing_checklist = MANUAL_DONE;
    const cl = buildChecklist(ctx);
    expect(cl.readinessPct).toBe(100);
    expect(cl.readyForStart).toBe(true);
    expect(cl.exceptions).toBe(0);
    expect(cl.outstandingTaskCount).toBe(0);
    expect(cl.pendingApprovals).toBe(0);
    const m = cl.items.find((i) => i.key === 'measurements_received');
    expect(m).toMatchObject({ manual: MANUAL_DONE.measurements_received, assignee: 'Buyer', lastUpdatedBy: 'Buyer', autoComplete: false });
    expect(cl.sections).toHaveLength(5);
  });

  it('without the four manual checks the same job is 27/31 = 87% and not ready', () => {
    const cl = buildChecklist(readyCtx());
    expect(cl.readinessPct).toBe(87);
    expect(cl.readyForStart).toBe(false);
    expect(cl.outstandingTaskCount).toBe(4);
  });

  it('n/a items are excluded from the readiness count', () => {
    const ctx = readyCtx();
    ctx.mo.purchasing_checklist = Object.fromEntries(Object.keys(MANUAL_DONE).map((k) => [k, { status: 'n_a' }]));
    expect(buildChecklist(ctx).readinessPct).toBe(100);
  });

  it('a bare job: almost everything not started, missing info listed in the note', () => {
    const cl = buildChecklist({ quote: { id: 'q' }, mo: null, lineItems: [], roughLists: [], returns: [] });
    expect(statusOf(cl, 'start_date_confirmed')).toBe('not_started');
    expect(statusOf(cl, 'po_submitted')).toBe('not_started');
    expect(statusOf(cl, 'approval_received')).toBe('not_started');
    expect(statusOf(cl, 'po_sent_to_vendor')).toBe('not_started');
    expect(statusOf(cl, 'materials_received')).toBe('not_started');
    expect(statusOf(cl, 'customer_supplied_identified')).toBe('not_started');
    expect(statusOf(cl, 'backordered_identified')).toBe('complete');
    expect(statusOf(cl, 'credits_returns_completed')).toBe('complete');
    const info = cl.items.find((i) => i.key === 'required_info_missing');
    expect(info.status).toBe('blocked');
    expect(info.notes).toBe('Missing: territory, PM, contractor, contract');
    expect(cl.exceptions).toBe(1);
    expect(cl.readinessPct).toBe(6); // only backorder + credits = 2/31
  });

  it('PO and approval states', () => {
    const base = readyCtx();
    const at = (mo, li = base.lineItems) => buildChecklist({ ...base, mo: { ...readyMo(), ...mo }, lineItems: li });
    expect(statusOf(at({ approval_status: 'pending_approval' }), 'approval_received')).toBe('waiting');
    expect(at({ approval_status: 'pending_approval' }).pendingApprovals).toBe(1);
    expect(statusOf(at({ approval_status: 'rejected' }), 'approval_received')).toBe('blocked');
    expect(statusOf(at({ approval_status: 'not_required' }), 'approval_received')).toBe('complete');
    expect(statusOf(at({ po_email_sent_date: null, final_order_sent_date: null }), 'po_submitted')).toBe('in_progress');
    // Line-level PO-sent tracking
    const two = [{ material: 'A', po_sent_date: 'x' }, { material: 'B' }, { sku: 'no-material' }];
    expect(statusOf(at({ po_email_sent_date: null }, two), 'po_sent_to_vendor')).toBe('in_progress');
    expect(statusOf(at({ po_email_sent_date: null }, [{ material: 'A', po_sent_date: 'x' }]), 'po_sent_to_vendor')).toBe('complete');
    expect(statusOf(at({ po_email_sent_date: null }, [{ material: 'B' }]), 'po_sent_to_vendor')).toBe('not_started');
  });

  it('materials review states', () => {
    const at = (li, extra = {}) => buildChecklist({ ...readyCtx(), lineItems: li, ...extra });
    expect(statusOf(at([{ material: 'A', material_type: 'Rough' }]), 'finish_materials_reviewed')).toBe('not_started');
    expect(statusOf(at([{ material: 'A' }]), 'finish_materials_reviewed')).toBe('in_progress');
    expect(statusOf(at([{ material: 'A', total_allowance: 10 }]), 'finish_materials_reviewed')).toBe('complete');
    expect(statusOf(at([{ material: 'A', needs_review: true }]), 'cost_variance_reviewed')).toBe('in_progress');
    expect(statusOf(at([]), 'cost_variance_reviewed')).toBe('not_started');
    expect(statusOf(at([{ material: 'Customer supplied vanity' }]), 'customer_supplied_identified')).toBe('complete');
    expect(statusOf(at([{ material: 'A', source: 'Online', online_order_status: 'Shipped' }]), 'backordered_identified')).toBe('in_progress');
    expect(statusOf(at([{ material: 'A', source: 'Online', online_order_status: 'Delivered' }]), 'backordered_identified')).toBe('complete');
    expect(statusOf(at([], { roughLists: [{ status: 'draft' }], mo: { id: 'm' } }), 'rough_materials_reviewed')).toBe('in_progress');
    expect(statusOf(at([], { roughLists: [], mo: { id: 'm', rough_materials_approved_date: 'x' } }), 'rough_materials_reviewed')).toBe('complete');
    expect(statusOf(at([], { roughLists: [], mo: null }), 'rough_materials_reviewed')).toBe('not_started');
    expect(statusOf(at([{ material: 'A', vendor_name: 'V' }], { mo: null }), 'vendor_assigned')).toBe('complete');
  });

  it('delivery, follow-up and returns states', () => {
    const at = (over) => buildChecklist({ ...readyCtx(), ...over });
    expect(statusOf(at({ mo: { id: 'm' }, lineItems: [{ material: 'A' }] }), 'materials_received')).toBe('in_progress');
    expect(statusOf(at({ mo: { id: 'm' }, lineItems: [{ material: 'A', received_on_site: true }] }), 'materials_received')).toBe('complete');
    expect(statusOf(at({ mo: { id: 'm', credit_claim_status: 'Pending' } }), 'missing_item_followup')).toBe('in_progress');
    expect(statusOf(at({ mo: { id: 'm' } }), 'missing_item_followup')).toBe('not_started');
    expect(statusOf(at({ returns: [{ status: 'Credited' }, { status: 'Requested' }] }), 'credits_returns_completed')).toBe('in_progress');
    expect(statusOf(at({ returns: [{ status: 'Credited' }] }), 'credits_returns_completed')).toBe('complete');
    expect(statusOf(at({ returns: [{ status: 'Credited' }], lineItems: [] }), 'shortages_damages_recorded')).toBe('complete');
    expect(statusOf(at({ lineItems: [], mo: { id: 'm' } }), 'shortages_damages_recorded')).toBe('not_started');
    expect(statusOf(at({ quote: { ...readyQuote(), customer_address: '', customer_phone: '' }, mo: { id: 'm', customer_address: 'mo addr', customer_phone: 'p' } }), 'delivery_address_confirmed')).toBe('complete');
  });

  it('auto-complete items pick their completion date from the order', () => {
    const ctx = readyCtx();
    ctx.mo.po_drafted_date = '2026-05-30';
    const it1 = buildChecklist(ctx).items.find((i) => i.key === 'po_drafted');
    expect(it1).toMatchObject({ status: 'complete', autoComplete: true, completionDate: '2026-05-30' });
  });

  describe('exceptions', () => {
    const ex = (over, key) => statusOf(buildChecklist({ ...readyCtx(), ...over }), key);

    it('PO created after the job start', () => {
      expect(ex({ mo: { ...readyMo(), created_date: '2026-06-21T09:00:00' } }, 'po_after_start')).toBe('blocked');
      expect(ex({ mo: { ...readyMo(), created_date: '', order_date: '2026-06-20' } }, 'po_after_start')).toBe('complete');
      expect(ex({ mo: null }, 'po_after_start')).toBe('complete');
    });

    it('PO over the material budget by more than 10% ($1,000 budget: $1,100 ok, $1,100.01 blocked)', () => {
      expect(ex({ mo: { ...readyMo(), total_amount: 1100 } }, 'po_over_budget')).toBe('complete');
      expect(ex({ mo: { ...readyMo(), total_amount: 1100.01 } }, 'po_over_budget')).toBe('blocked');
      expect(ex({ quote: { ...readyQuote(), material_total: 0 }, mo: { ...readyMo(), total_amount: 99999 } }, 'po_over_budget')).toBe('complete');
      expect(ex({ mo: null }, 'po_over_budget')).toBe('complete');
    });

    it('PO at/over the $5,000 approval threshold needs approval', () => {
      expect(ex({ mo: { ...readyMo(), total_amount: 5000, approval_status: 'pending_approval' } }, 'po_over_threshold')).toBe('blocked');
      expect(ex({ mo: { ...readyMo(), total_amount: 4999.99, approval_status: 'pending_approval' } }, 'po_over_threshold')).toBe('complete');
      expect(ex({ mo: { ...readyMo(), total_amount: 9000 } }, 'po_over_threshold')).toBe('complete'); // approved
      expect(ex({ mo: null }, 'po_over_threshold')).toBe('complete');
    });

    it('duplicate PO flag', () => {
      expect(ex({ mo: { ...readyMo(), duplicate_flag: true } }, 'duplicate_po')).toBe('blocked');
    });

    // When fixed, change it.fails to it
    it.fails('KNOWN BUG NEW-G4-6: on the start day itself, missing materials raise the exception', () => {
      const today = { ...readyQuote(), job_start_date: '2026-06-10' };
      expect(ex({ quote: today, mo: { ...readyMo(), materials_arrived_date: null }, lineItems: [{ material: 'A' }] }, 'materials_not_received_before_start')).toBe('blocked');
    });

    it('materials not received: raised from the day after the start (pins today)', () => {
      const started = { ...readyQuote(), job_start_date: '2026-06-09' };
      expect(ex({ quote: started, mo: { ...readyMo(), materials_arrived_date: null }, lineItems: [{ material: 'A' }] }, 'materials_not_received_before_start')).toBe('blocked');
      expect(ex({ quote: started }, 'materials_not_received_before_start')).toBe('complete');
      const ready = buildChecklist({ ...readyCtx(), quote: started, mo: { ...readyMo(), materials_arrived_date: null }, lineItems: [{ material: 'A' }] });
      expect(ready.readyForStart).toBe(false);
    });

    it('vendor confirmation overdue once the delivery date is reached without a confirmation', () => {
      const mo = { ...readyMo(), order_confirmation_received_date: null };
      expect(ex({ mo: { ...mo, delivery_date: '2026-06-10' } }, 'vendor_confirmation_overdue')).toBe('blocked');
      expect(ex({ mo: { ...mo, delivery_date: '2026-06-11' } }, 'vendor_confirmation_overdue')).toBe('complete');
      expect(ex({ mo: { ...mo, delivery_date: null } }, 'vendor_confirmation_overdue')).toBe('complete');
    });

    // When fixed, change it.fails to it
    it.fails('KNOWN BUG D6: at 9 PM Toronto on June 10 a June 11 delivery is not yet overdue', () => {
      vi.setSystemTime(new Date(2026, 5, 10, 21, 0, 0)); // = 01:00 UTC June 11
      const mo = { ...readyMo(), order_confirmation_received_date: null, delivery_date: '2026-06-11' };
      expect(ex({ mo }, 'vendor_confirmation_overdue')).toBe('complete');
    });
  });
});

describe('purchasingChecklistSteps.computePurchasingChecklistSteps', () => {
  const quote = { id: 'q1' };
  const items = [
    { quote_id: 'q1', material: 'Tile', po_sent_date: '2026-06-01' },
    { quote_id: 'q1', material: 'Grout' },
    { quote_id: 'q1', material: 'Optional mirror', is_optional: true },
    { quote_id: 'other', material: 'Not ours' },
  ];

  it('nothing done: only "online order" (no online items) counts -> 1/9 = 11%', () => {
    const r = computePurchasingChecklistSteps({ quote, materialLineItems: items });
    expect(r.poSentState).toEqual({ total: 2, sent: 1, done: false, partial: true, unsent: ['Grout'] });
    expect(r.steps.online_order_placed).toBe(true);
    expect(r.completedCount).toBe(1);
    expect(r.pct).toBe(11);
    expect(r.allDone).toBe(false);
  });

  it('everything recorded -> 9/9 = 100%', () => {
    const r = computePurchasingChecklistSteps({
      quote, report: { payment_1_verified: true },
      materialOrder: {
        po_email_sent_date: 'x', quotes_received_date: 'x', online_order_received: true, final_order_sent_date: 'x',
        order_confirmation_received_date: 'x', materials_arrived_date: 'x',
      },
      materialLineItems: [...items, { quote_id: 'q1', material: 'Online thing', source: 'Online', eta: '2026-06-12', po_sent_date: 'x' }],
      roughMaterialLists: [{ quote_id: 'q1', status: 'approved' }, { quote_id: 'other' }],
    });
    expect(r.steps).toEqual({
      p1_verified: true, po_sent: true, quotes_received: true, online_order_placed: true, rough_materials: true,
      rough_approved: true, final_order_sent: true, order_confirmation: true, materials_delivered: true,
    });
    expect(r.pct).toBe(100);
    expect(r.allDone).toBe(true);
  });

  it('an online item without an ETA, or not yet received, keeps the online step open', () => {
    const online = [{ quote_id: 'q1', material: 'O', source: 'Online' }];
    expect(computePurchasingChecklistSteps({ quote, materialLineItems: online, materialOrder: { online_order_received: true } }).steps.online_order_placed).toBe(false);
    const eta = [{ quote_id: 'q1', material: 'O', source: 'Online', eta: 'x' }];
    expect(computePurchasingChecklistSteps({ quote, materialLineItems: eta, materialOrder: {} }).steps.online_order_placed).toBe(false);
  });

  it('a vendor order date marks the PO sent even if lines are unsent; rough approval via the order date', () => {
    const r = computePurchasingChecklistSteps({
      quote, materialLineItems: items, materialOrder: { rough_vendor_order_date: 'x', rough_materials_approved_date: 'y' }, roughMaterialLists: [],
    });
    expect(r.steps.po_sent).toBe(true);
    expect(r.poSentState.partial).toBe(false);
    expect(r.steps.final_order_sent).toBe(true);
    expect(r.steps.rough_approved).toBe(true);
    expect(r.steps.rough_materials).toBe(false);
  });

  it('manual overrides win both ways', () => {
    const r = computePurchasingChecklistSteps({
      quote, report: { payment_1_verified: true }, materialLineItems: [],
      materialOrder: { checklist_overrides: { p1_verified: false, materials_delivered: 1 } },
    });
    expect(r.steps.p1_verified).toBe(true);
    expect(r.effective.p1_verified).toBe(false);
    expect(r.effective.materials_delivered).toBe(true);
    expect(r.overrides).toEqual({ p1_verified: false, materials_delivered: 1 });
    expect(r.poSentState.total).toBe(0);
  });
});

describe('purchasingAddOnLink', () => {
  const quotes = [
    { id: 'p', quote_number: 'Q-100' },
    { id: 'a1', parent_quote_id: 'p', service_total: 500 },
    { id: 'c1', parent_quote_id: 'p', service_total: -200 },
    { id: 'afs', parent_quote_id: 'p', renovation_type: 'AFS Add-on' },
    { id: 'orphanAfs', renovation_type: 'AFS Add-on' },
    { id: 'r' },
  ];
  const orders = [
    { id: 'o-new', quote_id: 'p', created_date: '2026-03-02' },
    { id: 'o-old', order_number: 'Q-100', created_date: '2026-03-01' },
    { id: 'o-a1', quote_id: 'a1', parent_material_order_id: 'o-old' },
    { id: 'o-x', quote_id: 'r' },
  ];

  it('add-on detection uses getAddOnType', () => {
    expect(quotes.map(isAddOnQuote)).toEqual([false, true, true, true, true, false]);
  });

  it('parent PO = the oldest order linked by quote id or by quote number', () => {
    const byId = quotesByIdMap(quotes);
    expect(byId.a1.service_total).toBe(500);
    expect(resolveParentMaterialOrder(quotes[1], orders, byId).id).toBe('o-old');
    expect(resolveParentMaterialOrder(quotes[1], [orders[0]], {}).id).toBe('o-new');
    expect(resolveParentMaterialOrder(quotes[5], orders, byId)).toBe(null);
    expect(resolveParentMaterialOrder({ parent_quote_id: 'none' }, orders, byId)).toBe(null);
  });

  it('children by parent and the job family order ids', () => {
    const kids = buildChildQuotesByParent(quotes);
    expect(kids.p.map((q) => q.id)).toEqual(['a1', 'c1', 'afs']);
    expect(buildChildOrdersByParent(orders)).toEqual({ 'o-old': [orders[2]] });
    const byQuote = { p: [orders[0]], a1: [orders[2]], afs: [{ id: 'o-afs' }] };
    expect([...orderIdsForJobFamily('p', kids, byQuote)].sort()).toEqual(['o-a1', 'o-afs', 'o-new']);
    expect([...orderIdsForJobFamily('zzz', kids, byQuote)]).toEqual([]);
  });
});

describe('purchasingAfsMaterials', () => {
  const childQuoteByOrder = { o1: { renovation_type: 'AFS Add-on' }, o2: { parent_quote_id: 'p', service_total: 10 } };

  it('AFS orders fold into the parent; other add-on orders stay separate', () => {
    expect(isAfsOrder({ id: 'o1' }, childQuoteByOrder)).toBe(true);
    expect(isAfsOrder({ id: 'o2' }, childQuoteByOrder)).toBe(false);
    expect(isAfsOrder(null, childQuoteByOrder)).toBe(false);
    const r = splitChildOrders([{ id: 'o1' }, { id: 'o2' }, { id: 'o3' }], childQuoteByOrder);
    expect(r.afsOrders.map((o) => o.id)).toEqual(['o1']);
    expect(r.otherChildOrders.map((o) => o.id)).toEqual(['o2', 'o3']);
    expect(splitChildOrders(undefined)).toEqual({ afsOrders: [], otherChildOrders: [] });
  });

  it('job material list: own lines, then non-removed AFS rows, never duplicated', () => {
    const rows = buildJobMaterialList({
      lineItems: [{ id: 'm1', material: 'Tile', quantity: 0, unit_price: 3.5 }, { id: 'm1' }, { material: 'no id' }, { id: 'm2' }],
      afsRows: [
        { id: 'r1', archiveId: 'a1', material: 'Upgrade tile', qty: 10, newPrice: 4.25, addonId: 'ad1', addonNumber: 'Q-1-AFS1' },
        { id: 'r1b', archiveId: 'a1', material: 'dup' },
        { id: 'r2', type: 'removed', material: 'Old' },
        { id: 'r3' },
        null,
      ],
    });
    expect(rows.map((r) => r.key)).toEqual(['line:m1', 'line:m2', 'afs:a1', 'afs:r3']);
    expect(rows[0]).toMatchObject({ quantity: 0, unit_price: 3.5, is_afs: false, afs_addon_id: null });
    expect(rows[1]).toMatchObject({ material: '', quantity: 1, unit_price: 0, source: '' });
    expect(rows[2]).toMatchObject({ id: 'a1', quantity: 10, unit_price: 4.25, source: 'AFS', is_afs: true, afs_addon_id: 'ad1', afs_addon_number: 'Q-1-AFS1' });
    expect(rows[3]).toMatchObject({ id: 'r3', quantity: 1, unit_price: 0, afs_addon_id: null, afs_addon_number: '' });
    expect(buildJobMaterialList()).toEqual([]);
  });
});

describe('editedSoldQuotes.computeEditedSoldQuotes', () => {
  it('flags only edits made after the sale, newest job first', () => {
    const quotes = [
      { id: 'a', status: 'Sold', sold_date: '2026-03-01T12:00:00Z' },
      { id: 'b', status: 'Sold Paid in Full' },
      { id: 'c', status: 'Draft' },
      { id: 'd', status: 'Sold', sold_date: 'not a date' },
      null,
    ];
    const logs = [
      { quote_id: 'a', created_date: '2026-02-28T12:00:00Z' }, // before sale
      { quote_id: 'a', created_date: '2026-03-02T12:00:00Z' },
      { quote_id: 'a', created_date: '2026-03-05T12:00:00Z' },
      { quote_id: 'b', created_date: '2026-03-03T12:00:00Z' },
      { quote_id: 'c', created_date: '2026-03-09T12:00:00Z' },
      { quote_id: 'd', created_date: '2026-01-01T12:00:00Z' }, // bad sold date -> counts
      { created_date: '2026-03-09T12:00:00Z' },
    ];
    const r = computeEditedSoldQuotes(quotes, logs);
    expect(r.map((x) => [x.quote.id, x.count, x.latest])).toEqual([
      ['a', 2, '2026-03-05T12:00:00Z'],
      ['b', 1, '2026-03-03T12:00:00Z'],
      ['d', 1, '2026-01-01T12:00:00Z'],
    ]);
    expect(r[0].logs[0].created_date).toBe('2026-03-05T12:00:00Z');
  });

  it('empty inputs', () => {
    expect(computeEditedSoldQuotes([], [{}])).toEqual([]);
    expect(computeEditedSoldQuotes([{ id: 'a', status: 'Sold' }], [])).toEqual([]);
    expect(computeEditedSoldQuotes()).toEqual([]);
  });
});

describe('p1Verified', () => {
  const quotes = [{ id: 'p' }, { id: 'a', parent_quote_id: 'p' }, { id: 'p2' }, { id: 'b', parent_quote_id: 'p2' }, { id: 'x' }];

  it('P1 verified on the parent covers its add-ons; add-on payment verified does too', () => {
    const map = computeP1VerifiedMap(quotes, [
      { quote_id: 'p', payment_1_verified: true },
      { quote_id: 'p2', addon_payment_verified: true },
      { quote_id: 'x' },
      { payment_1_verified: true },
    ]);
    expect(map).toEqual({ p: true, a: true, p2: false, b: true, x: false });
    expect(filterP1Verified(quotes, [{ quote_id: 'p', payment_1_verified: true }]).map((q) => q.id)).toEqual(['p', 'a']);
  });

  it('a later unverified duplicate report does not clear an earlier verified one', () => {
    expect(computeP1VerifiedMap([], [{ quote_id: 'x', payment_1_verified: true }, { quote_id: 'x' }])).toEqual({ x: true });
    expect(computeP1VerifiedMap()).toEqual({});
  });
});
