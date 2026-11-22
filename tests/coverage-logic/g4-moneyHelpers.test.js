/**
 * Modules covered: src/lib/commissionPaidStatus.js, src/lib/invoicePayWeek.js,
 * src/lib/posTransactions.js, src/lib/contractValueChanges.js,
 * src/lib/reportingCurrency.js, src/lib/mergedQuoteGroups.js,
 * src/lib/financeReadQueries.js, src/lib/inactiveOwners.js, src/lib/kpiFetch.js,
 * src/lib/kpiDefinitions.js (soldJobRevenue).
 * Findings: M12 family (instalments rounded separately), NEW-G4-1 (commission
 * milestone shares do not add up to the commission), NEW-G4-2 (pay-week
 * Saturday after the Monday cut-off).
 *
 * Plain English: these are the small money helpers behind the commission
 * screens, the subcontractor pay-week rules, the POS report and the locked
 * contract "Original / Changes / Credits / Revised" box. Worked examples are
 * checked to the cent. Two problems: a commission split across the 3 payments
 * is rounded per payment, so $100 split three ways pays $99.99 (a cent lost);
 * and the pay-week rules treat the Saturday of an active pay week as "before
 * the cut-off" (invoices allowed again, "weekend reminder" shown) although
 * Monday 11:59 PM has already passed.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';

vi.mock('@/api/base44Client', () => ({
  base44: {
    entities: {
      Quote: { count: vi.fn(async (q) => ({ counted: q })), filter: vi.fn() },
      VendorCredential: { list: vi.fn() },
      Subcontractor: { list: vi.fn() },
      Vendor: { list: vi.fn() },
      Installer: { list: vi.fn() },
    },
  },
}));

import { base44 } from '@/api/base44Client';
import { computeMilestones, isCommissionLocked, computePaidStatus } from '@/lib/commissionPaidStatus';
import { isActivePayWeek, getPayWeekAlert, isPastCutoff } from '@/lib/invoicePayWeek';
import { buildPosTransactions, summarizePosTransactions } from '@/lib/posTransactions';
import { summarizeContractChanges, LOCKED_STATUSES } from '@/lib/contractValueChanges';
import reportingFormat, { formatCurrency as reportingCurrency } from '@/lib/reportingCurrency';
import { buildMergedGroups } from '@/lib/mergedQuoteGroups';
import {
  ACTIVE_SOLD_QUERY, UNSIGNED_SOLD_QUERY, emptyFieldQuery, countUnsignedSold, countNonCompliant, overdueSoldQuery,
} from '@/lib/financeReadQueries';
import { inactiveOwnerKeys, isCredentialOwnedByInactive } from '@/lib/inactiveOwners';
import { fetchAllRecords, fetchAllQuotes, fetchCompleteRecords } from '@/lib/kpiFetch';
import { soldJobRevenue } from '@/lib/kpiDefinitions';

const ORIGINAL_TZ = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/Toronto'; });
afterAll(() => { process.env.TZ = ORIGINAL_TZ; });

// ---------------------------------------------------------------------------
describe('commissionPaidStatus.computeMilestones', () => {
  it('splits $1,800 commission 40/40/20 in proportion to the recorded payments', () => {
    const report = {
      payment_1_amount: 8000, payment_2_amount: 8000, payment_3_amount: 4000,
      payment_1_date: '2026-03-01', payment_1_verified: true, commission_paid_1: 720,
    };
    const m = computeMilestones(report, 1800);
    expect(m.map((x) => x.commissionShare)).toEqual([720, 720, 360]);
    expect(m[0]).toMatchObject({ num: 1, paymentAmount: 8000, date: '2026-03-01', verified: true, commissionPaid: 720 });
    expect(m[1]).toMatchObject({ num: 2, date: null, verified: false, commissionPaid: 0 });
  });

  it('with no payments recorded, the whole commission sits on milestone 1', () => {
    const m = computeMilestones({}, 950.5);
    expect(m.map((x) => x.commissionShare)).toEqual([950.5, 0, 0]);
  });

  it('a milestone with no payment amount gets no share even when others have amounts', () => {
    const m = computeMilestones({ payment_1_amount: 5000, payment_3_amount: 5000 }, 1000);
    expect(m.map((x) => x.commissionShare)).toEqual([500, 0, 500]);
  });

  it('defaults: no arguments gives three zero milestones', () => {
    expect(computeMilestones().map((x) => x.commissionShare)).toEqual([0, 0, 0]);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G4-1: the three commission shares add up to the commission ($100 over three equal payments)', () => {
    const m = computeMilestones({ payment_1_amount: 1000, payment_2_amount: 1000, payment_3_amount: 1000 }, 100);
    const sum = Math.round(m.reduce((s, x) => s + x.commissionShare, 0) * 100) / 100;
    expect(sum).toBe(100);
  });

  it('pins today: each share is rounded on its own -> 33.33 x 3 = 99.99', () => {
    const m = computeMilestones({ payment_1_amount: 1000, payment_2_amount: 1000, payment_3_amount: 1000 }, 100);
    expect(m.map((x) => x.commissionShare)).toEqual([33.33, 33.33, 33.33]);
  });
});

describe('commissionPaidStatus.isCommissionLocked / computePaidStatus', () => {
  it('locks once any payout is recorded (string amounts included)', () => {
    expect(isCommissionLocked({})).toBe(false);
    expect(isCommissionLocked()).toBe(false);
    expect(isCommissionLocked({ commission_paid_1: 0, commission_paid_2: 0 })).toBe(false);
    expect(isCommissionLocked({ commission_paid_3: '0.01' })).toBe(true);
  });

  it('fully paid when the verified commission is paid (half-cent tolerance)', () => {
    const ms = [
      { verified: true, commissionShare: 720, commissionPaid: 720 },
      { verified: true, commissionShare: 720, commissionPaid: 719.996 },
      { verified: false, commissionShare: 360, commissionPaid: 0 },
    ];
    expect(computePaidStatus(ms)).toEqual({ totalPaid: 1439.996, verifiedCommission: 1440, fullyPaid: true, partial: false });
  });

  it('partial when something is paid but less than verified', () => {
    const r = computePaidStatus([{ verified: true, commissionShare: 720, commissionPaid: 300 }]);
    expect(r).toMatchObject({ totalPaid: 300, fullyPaid: false, partial: true });
  });

  it('nothing verified is never "fully paid", even with a payout recorded', () => {
    const r = computePaidStatus([{ verified: false, commissionShare: 720, commissionPaid: 720 }]);
    expect(r).toMatchObject({ verifiedCommission: 0, fullyPaid: false, partial: true });
    expect(computePaidStatus()).toEqual({ totalPaid: 0, verifiedCommission: 0, fullyPaid: false, partial: false });
  });
});

// ---------------------------------------------------------------------------
// Local (Toronto) wall-clock dates. July 27 2026 is a MONDAY; the active pay
// weeks are Sun Jul 26 - Sat Aug 1, Sun Aug 9 - Sat Aug 15, ...
const at = (y, mo, d, h = 12, mi = 0) => new Date(y, mo - 1, d, h, mi, 0, 0);

describe('invoicePayWeek', () => {
  it('the anchor "Sunday July 27, 2026" is actually a Monday', () => {
    expect(at(2026, 7, 27).getDay()).toBe(1);
  });

  it('active weeks alternate starting the week of Sun Jul 26, 2026', () => {
    expect(isActivePayWeek(at(2026, 7, 26))).toBe(true); // Sunday
    expect(isActivePayWeek(at(2026, 8, 1))).toBe(true); // Saturday same week
    expect(isActivePayWeek(at(2026, 8, 2))).toBe(false); // next Sunday
    expect(isActivePayWeek(at(2026, 8, 8))).toBe(false);
    expect(isActivePayWeek(at(2026, 8, 9))).toBe(true);
    expect(isActivePayWeek(at(2026, 7, 19))).toBe(false); // before the anchor
    expect(isActivePayWeek(at(2026, 7, 12))).toBe(false); // even weeks before the anchor are not active either
  });

  it('stays on the 2-week rhythm across the November DST change', () => {
    // 2026-11-01 is the DST end in Toronto. Jul 26 + 14 weeks = Nov 1.
    expect(isActivePayWeek(at(2026, 11, 1))).toBe(true);
    expect(isActivePayWeek(at(2026, 11, 8))).toBe(false);
    expect(isActivePayWeek(at(2026, 11, 15))).toBe(true);
  });

  it('alerts: Sunday is the weekend reminder, Monday the warning until 11:59 PM, off-weeks nothing', () => {
    expect(getPayWeekAlert(at(2026, 8, 9, 10))).toBe('weekend_reminder');
    expect(getPayWeekAlert(at(2026, 8, 10, 9))).toBe('monday_warning');
    expect(getPayWeekAlert(at(2026, 8, 10, 23, 58))).toBe('monday_warning');
    expect(getPayWeekAlert(at(2026, 8, 10, 23, 59))).toBe(null);
    expect(getPayWeekAlert(at(2026, 8, 11))).toBe(null); // Tuesday
    expect(getPayWeekAlert(at(2026, 8, 3))).toBe(null); // off-week Monday
  });

  it('cut-off: Monday 11:59 PM onward through Friday; Sunday and off-weeks are open', () => {
    expect(isPastCutoff(at(2026, 8, 9))).toBe(false); // Sunday
    expect(isPastCutoff(at(2026, 8, 10, 23, 58))).toBe(false);
    expect(isPastCutoff(at(2026, 8, 10, 23, 59))).toBe(true);
    expect(isPastCutoff(at(2026, 8, 11))).toBe(true);
    expect(isPastCutoff(at(2026, 8, 14))).toBe(true); // Friday
    expect(isPastCutoff(at(2026, 8, 4))).toBe(false); // off-week Tuesday
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: is the Saturday of an active pay week past the cut-off? (NEW-G4-2)', () => {
    it('Saturday Aug 15 (same Sun-Sat pay week, after Monday Aug 10 11:59 PM) is NOT past the cut-off and shows the weekend reminder', () => {
      expect(isActivePayWeek(at(2026, 8, 15))).toBe(true);
      expect(isPastCutoff(at(2026, 8, 15))).toBe(false);
      expect(getPayWeekAlert(at(2026, 8, 15))).toBe('weekend_reminder');
    });
  });
});

// ---------------------------------------------------------------------------
describe('posTransactions', () => {
  const quotes = [
    { id: 'q1', quote_number: 'Q-1', customer_name: 'Test A', store_number: '7001', sales_rep_name: 'Rep A', renovation_type: 'Bathroom' },
    { id: 'q2' },
  ];
  const reports = {
    q1: {
      payment_1_amount: 4000, payment_1_date: '2026-03-01', payment_1_verified: true,
      payment_2_amount: '4000.50', payment_2_date: '2026-04-01',
      payment_3_amount: 2000,
    },
    q2: { payment_1_amount: 500, payment_1_date: '2026-05-01', payment_1_status: 'Declined', payment_2_date: '2026-02-01' },
  };

  it('builds one row per recorded stage, newest first, with the right status', () => {
    const rows = buildPosTransactions(quotes, reports);
    expect(rows.map((r) => [r.id, r.status, r.amount, r.date])).toEqual([
      ['q2-p1', 'Declined', 500, '2026-05-01'],
      ['q1-p2', 'Received', 4000.5, '2026-04-01'],
      ['q1-p1', 'Collected', 4000, '2026-03-01'],
      ['q2-p2', 'Received', 0, '2026-02-01'],
      ['q1-p3', 'Scheduled', 2000, ''],
    ]);
    expect(rows[2]).toMatchObject({ quote_number: 'Q-1', customer_name: 'Test A', store_number: '7001', stage: 'Payment 1' });
    expect(rows[0]).toMatchObject({ quote_number: '', customer_name: '', sales_rep_name: '' });
  });

  it('a quote with no report produces no rows', () => {
    expect(buildPosTransactions([{ id: 'x' }], {})).toEqual([]);
    expect(buildPosTransactions()).toEqual([]);
  });

  it('summary: dated non-declined rows are "collected" (verified or not), declined counted, scheduled summed', () => {
    const s = summarizePosTransactions(buildPosTransactions(quotes, reports));
    expect(s).toEqual({ postedCount: 3, collected: 8000.5, avg: 8000.5 / 3, declinedCount: 1, scheduledAmount: 2000 });
    expect(summarizePosTransactions([])).toEqual({ postedCount: 0, collected: 0, avg: 0, declinedCount: 0, scheduledAmount: 0 });
  });
});

// ---------------------------------------------------------------------------
describe('contractValueChanges.summarizeContractChanges', () => {
  it('original $20,000 + $1,130 change - $565 credit = $20,565 revised', () => {
    const r = summarizeContractChanges([
      { id: 'a', quote_number: 'Q-1-A1', renovation_type: 'Add-on', status: 'Sold', total: 1130, sold_date: '2026-04-01' },
      { id: 'b', status: 'Sold Paid in Full', total: -565 },
      { id: 'c', status: 'Sent', total: 999 },
      { id: 'd', status: 'Sold', total: 400, is_deleted: true },
      { id: 'e', status: 'Cancelled', total: 300 },
      null,
    ], 20000);
    expect(r.approved_changes_amount).toBe(1130);
    expect(r.credits_amount).toBe(565);
    expect(r.revised_value).toBe(20565);
    expect(r.change_orders).toEqual([
      { id: 'a', quote_number: 'Q-1-A1', renovation_type: 'Add-on', status: 'Sold', amount: 1130, sold_date: '2026-04-01' },
      { id: 'b', quote_number: '', renovation_type: '', status: 'Sold Paid in Full', amount: -565, sold_date: null },
    ]);
  });

  it('rounds to cents and treats junk totals as 0', () => {
    const r = summarizeContractChanges([
      { status: 'Sold', total: 0.105 }, { status: 'Sold', total: 0.2 }, { status: 'Sold', total: 'abc' },
    ], '1000.004');
    expect(r.change_orders.map((o) => o.amount)).toEqual([0.11, 0.2, 0]);
    expect(r.approved_changes_amount).toBe(0.31);
    expect(r.revised_value).toBe(1000.31);
  });

  it('no children: revised = original', () => {
    expect(summarizeContractChanges(undefined, 5000)).toMatchObject({ change_orders: [], revised_value: 5000, credits_amount: 0 });
    expect(summarizeContractChanges(null)).toMatchObject({ revised_value: 0 });
    expect(LOCKED_STATUSES).toEqual(['Sold', 'Sold Paid in Full']);
  });
});

// ---------------------------------------------------------------------------
describe('reportingCurrency', () => {
  it('keeps the $ sign (unlike quoteUtils.formatCurrency) and formats to cents', () => {
    expect(reportingCurrency(1234.5)).toBe('$1,234.50');
    expect(reportingFormat(-50)).toBe('-$50.00');
    expect(reportingCurrency(null)).toBe('$0.00');
    expect(reportingCurrency(0.005)).toBe('$0.01');
  });
});

// ---------------------------------------------------------------------------
describe('mergedQuoteGroups.buildMergedGroups', () => {
  const sources = [
    { id: 's1', renovation_type: 'Bathroom' },
    { id: 's2', renovation_type: 'Bathroom' },
    { id: 's3', renovation_type: 'Kitchen' },
    { id: 's4' },
    null,
  ];

  it('groups by source quote and numbers duplicate renovation types', () => {
    const items = [
      { id: 1, source_quote_id: 's2' }, { id: 2, source_quote_id: 's1' }, { id: 3, source_quote_id: 's3' },
      { id: 4 }, { id: 5, source_quote_id: 's4' },
    ];
    const g = buildMergedGroups(items, sources, { renovation_type: 'Basement' });
    expect(g.map((x) => [x.key, x.label, x.items.map((i) => i.id)])).toEqual([
      ['s1', 'Bathroom #1', [2]],
      ['s2', 'Bathroom #2', [1]],
      ['s3', 'Kitchen', [3]],
      ['s4', 'Basement', [5]],
      ['__none__', 'Basement', [4]],
    ]);
  });

  it('a source with no items is skipped; a fallback label of "Other" is used without a quote', () => {
    const g = buildMergedGroups([{ id: 9, source_quote_id: 'zz' }], sources, null);
    expect(g).toEqual([]);
    const g2 = buildMergedGroups([{ id: 9, source_quote_id: 's4' }], sources);
    expect(g2[0].label).toBe('Other');
  });

  it('legacy merges (no source_quote_id) group by source_renovation_type in first-seen order', () => {
    const g = buildMergedGroups([
      { id: 1, source_renovation_type: 'Kitchen' }, { id: 2 }, { id: 3, source_renovation_type: 'Kitchen' },
    ], [], { renovation_type: 'Bathroom' });
    expect(g).toEqual([
      { key: 'Kitchen', label: 'Kitchen', items: [{ id: 1, source_renovation_type: 'Kitchen' }, { id: 3, source_renovation_type: 'Kitchen' }] },
      { key: 'Bathroom', label: 'Bathroom', items: [{ id: 2 }] },
    ]);
    expect(buildMergedGroups(null, null, null)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
describe('financeReadQueries', () => {
  it('empty-field query matches null, "", false or a missing field', () => {
    expect(emptyFieldQuery('rep_signature')).toEqual({
      $or: [{ rep_signature: { $in: [null, '', false] } }, { rep_signature: { $exists: false } }],
    });
  });

  it('unsigned-sold query = active sold quotes with no customer sig, rep sig or signed contract', () => {
    expect(ACTIVE_SOLD_QUERY).toEqual({
      status: { $in: ['Sold', 'Sold Paid in Full'] }, is_active: { $ne: false }, is_deleted: { $ne: true },
    });
    expect(UNSIGNED_SOLD_QUERY.$and).toHaveLength(3);
    expect(UNSIGNED_SOLD_QUERY.$and[2]).toEqual(emptyFieldQuery('signed_contract_url'));
  });

  it('countUnsignedSold passes the query to Quote.count', async () => {
    const r = await countUnsignedSold();
    expect(base44.entities.Quote.count).toHaveBeenCalledWith(UNSIGNED_SOLD_QUERY);
    expect(r).toEqual({ counted: UNSIGNED_SOLD_QUERY });
  });

  it('non-compliant count = expired credentials of ACTIVE owners + active restricted installers', async () => {
    base44.entities.VendorCredential.list.mockResolvedValue([
      { status: 'Expired', owner_type: 'subcontractor', owner_id: 'sub-off' }, // owner inactive -> ignored
      { status: 'Expired', owner_type: 'subcontractor', owner_id: 'sub-on' },
      { status: 'Expired', owner_id: 'v1' }, // owner_type defaults to vendor; v1 active
      { status: 'Active', owner_id: 'v1' },
      { status: 'Expired', owner_type: 'installer', owner_id: 'i-off' },
    ]);
    base44.entities.Subcontractor.list.mockResolvedValue([{ id: 'sub-off', is_active: false }, { id: 'sub-on' }]);
    base44.entities.Vendor.list.mockRejectedValue(new Error('down')); // a failed list counts as empty
    base44.entities.Installer.list.mockResolvedValue([
      { id: 'i-off', is_active: false, is_restricted: true },
      { id: 'i-on', is_restricted: true },
      { id: 'i-ok', is_restricted: false },
    ]);
    expect(await countNonCompliant()).toBe(3); // 2 expired + 1 restricted
  });

  it('overdue = quote_date at least 31 days before now (UTC ISO bound)', () => {
    const q = overdueSoldQuery(new Date('2026-03-31T12:00:00Z'));
    expect(q.quote_date).toEqual({ $lte: '2026-02-28T12:00:00.000Z' });
    expect(q.status).toEqual(ACTIVE_SOLD_QUERY.status);
  });
});

describe('inactiveOwners', () => {
  it('collects only is_active === false owners, prefixed by type', () => {
    const keys = inactiveOwnerKeys({
      subcontractors: [{ id: 's1', is_active: false }, { id: 's2' }, null],
      vendors: [{ id: 'v1', is_active: false }],
      installers: [{ id: 'i1', is_active: undefined }, { id: 'i2', is_active: false }],
    });
    expect([...keys].sort()).toEqual(['installer:i2', 'subcontractor:s1', 'vendor:v1']);
    expect(inactiveOwnerKeys().size).toBe(0);
  });

  it('credential ownership check', () => {
    const keys = new Set(['vendor:v1']);
    expect(isCredentialOwnedByInactive({ owner_id: 'v1' }, keys)).toBe(true);
    expect(isCredentialOwnedByInactive({ owner_id: 'v1', owner_type: 'installer' }, keys)).toBe(false);
    expect(isCredentialOwnedByInactive({}, keys)).toBe(false);
    expect(isCredentialOwnedByInactive({ owner_id: 'v1' }, null)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe('kpiFetch', () => {
  const pagedEntity = (pages) => {
    const calls = [];
    return {
      calls,
      filter: vi.fn(async (filter, opts) => { calls.push(opts); return pages.shift(); }),
    };
  };

  it('fetchAllRecords pages with the cursor and forwards sort / fields', async () => {
    const entity = pagedEntity([
      { items: [{ id: 1 }, { id: 2 }], has_more: true, next_cursor: 'c2' },
      { items: [{ id: 3 }], has_more: false },
    ]);
    const r = await fetchAllRecords('Quote', { status: 'Sold' }, { entity, pageSize: 2, fields: ['id'] });
    expect(r.items.map((x) => x.id)).toEqual([1, 2, 3]);
    expect(r.truncated).toBe(false);
    expect(entity.calls[0]).toEqual({ sort: '-created_date', limit: 2, fields: ['id'] });
    expect(entity.calls[1]).toMatchObject({ cursor: 'c2' });
  });

  it('fetchAllQuotes reads the real Quote entity when none is injected', async () => {
    base44.entities.Quote.filter.mockResolvedValueOnce({ items: [{ id: 'q' }], has_more: false });
    const r = await fetchAllQuotes({ a: 1 });
    expect(r.items).toEqual([{ id: 'q' }]);
    expect(base44.entities.Quote.filter).toHaveBeenCalledWith({ a: 1 }, expect.objectContaining({ sort: '-created_date' }));
  });

  it('fetchCompleteRecords refuses a truncated read', async () => {
    const entity = pagedEntity([
      { items: [{ id: 1 }, { id: 2 }], has_more: true, next_cursor: 'c2' },
      { items: [{ id: 3 }, { id: 4 }], has_more: true, next_cursor: 'c3' },
    ]);
    await expect(fetchCompleteRecords('Quote', {}, { entity, pageSize: 2, maxRecords: 2 }))
      .rejects.toThrow('Record safety ceiling reached');
    const ok = pagedEntity([{ items: [{ id: 1 }], has_more: false }]);
    await expect(fetchCompleteRecords('Quote', {}, { entity: ok })).resolves.toEqual([{ id: 1 }]);
  });
});

describe('kpiDefinitions.soldJobRevenue', () => {
  it('uses the pre-tax subtotal, falls back to total, then 0', () => {
    expect(soldJobRevenue({ subtotal: 10000, total: 11300 })).toBe(10000);
    expect(soldJobRevenue({ total: 11300 })).toBe(11300);
    expect(soldJobRevenue(null)).toBe(0);
  });
});
