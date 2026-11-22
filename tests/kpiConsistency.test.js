import { describe, it, expect, vi } from 'vitest';
import {
  SOLD_STATUSES,
  kpiSoldDate,
  isSoldJob,
  isActiveSoldJob,
  scopeQuotes,
  computeSoldKpis,
  dedupeById,
  foldAfsAddOnsIntoParents,
} from '@/lib/kpiDefinitions';
import { collectAllPages } from '@/lib/kpiPaging';

/**
 * KPI consistency regression cover.
 *
 * These tests exist because the same metric used to be computed differently on
 * every dashboard: "Jobs Sold" was `status: 'Sold'` on one screen and
 * ['Sold', 'Sold Paid in Full'] on another; the period came from quote_date,
 * created_date or updated_date depending on the screen; archived and
 * soft-deleted quotes were counted in some places; and three reads were capped
 * at 200/500 records so the count silently froze.
 *
 * Each block below stands for one dashboard: it calls the same shared scope +
 * compute functions that dashboard calls, with that dashboard's own filters.
 * If the definitions ever drift apart again, these fail.
 */

const SOLD = 'Sold';
const PIF = 'Sold Paid in Full';

// October 2026 scope, the default period on the home dashboard.
const MTD = { start: new Date('2026-10-01T00:00:00'), end: new Date('2026-10-31T23:59:59') };

const q = (over = {}) => ({ id: over.id || `id-${Math.random()}`, status: SOLD, region: 'GTA', ...over });

const dataset = [
  q({ id: 'a', status: SOLD, sold_date: '2026-10-05', quote_date: '2026-09-20', subtotal: 1000 }),
  q({ id: 'b', status: PIF, sold_date: '2026-10-07', subtotal: 2000 }),
  q({ id: 'c', status: SOLD, customer_signature_date: '2026-10-09', quote_date: '2026-09-01', subtotal: 1500 }),
  q({ id: 'd', status: SOLD, sold_date: '2026-07-02', updated_date: '2026-10-20', subtotal: 5000 }), // old sale edited this month
  q({ id: 'e', status: SOLD, quote_date: '2026-10-11', subtotal: 800 }), // no sold_date → quote_date
  q({ id: 'f', status: 'Merged', sold_date: '2026-10-04', subtotal: 900 }),
  q({ id: 'g', status: 'Cancelled', sold_date: '2026-10-04', subtotal: 900 }),
  q({ id: 'h', status: 'Sent', sold_date: '2026-10-04', subtotal: 700 }),
  q({ id: 'i', status: SOLD, sold_date: '2026-10-06', subtotal: 600, is_active: false }),
  q({ id: 'j', status: SOLD, sold_date: '2026-10-06', subtotal: 600, is_deleted: true }),
  q({ id: 'k', status: SOLD, sold_date: '2026-10-08', region: 'Ottawa', subtotal: 3000 }),
];

describe('the sold-job definition', () => {
  it('treats Sold and Sold Paid in Full as the only sold statuses', () => {
    expect(SOLD_STATUSES).toEqual([SOLD, PIF]);
    expect(isSoldJob(q({ status: PIF }))).toBe(true);
    expect(isSoldJob(q({ status: 'Merged' }))).toBe(false);
    expect(isSoldJob(q({ status: 'Cancelled' }))).toBe(false);
    expect(isSoldJob(q({ status: 'Sent' }))).toBe(false);
  });

  it('excludes archived and soft-deleted quotes on every screen', () => {
    expect(isSoldJob(q({ is_active: false }))).toBe(false);
    expect(isSoldJob(q({ is_deleted: true }))).toBe(false);
    expect(isSoldJob(q({ is_active: true }))).toBe(true);
    expect(isSoldJob(q({}))).toBe(true); // legacy records with no flag count
  });

  it('separates active sold jobs from completed ones', () => {
    expect(isActiveSoldJob(q({ status: SOLD }))).toBe(true);
    expect(isActiveSoldJob(q({ status: PIF }))).toBe(false);
  });
});

describe('the period a sold job is counted in', () => {
  it('resolves sold_date, then signature date, then quote_date, then created_date', () => {
    expect(kpiSoldDate({ sold_date: '2026-10-05', quote_date: '2026-09-20' })).toEqual(new Date('2026-10-05T00:00:00'));
    expect(kpiSoldDate({ customer_signature_date: '2026-10-09', quote_date: '2026-09-01' })).toEqual(new Date('2026-10-09T00:00:00'));
    expect(kpiSoldDate({ quote_date: '2026-10-11' })).toEqual(new Date('2026-10-11T00:00:00'));
    expect(kpiSoldDate({ created_date: '2026-10-12T08:00:00Z' })).toEqual(new Date('2026-10-12T08:00:00Z'));
    expect(kpiSoldDate({})).toBe(null);
  });

  it('never uses updated_date — editing an old job must not move it into this period', () => {
    const old = q({ sold_date: '2026-07-02', updated_date: '2026-10-20' });
    expect(kpiSoldDate(old)).toEqual(new Date('2026-07-02T00:00:00'));
    expect(scopeQuotes([old], MTD)).toHaveLength(0);
  });

  it('keeps a date-only sale on its own day (no UTC shift out of the window)', () => {
    const firstOfMonth = q({ sold_date: '2026-10-01' });
    expect(kpiSoldDate(firstOfMonth).getDate()).toBe(1);
    expect(scopeQuotes([firstOfMonth], MTD)).toHaveLength(1);
  });
});

describe('every dashboard reports the same numbers for the same scope', () => {
  // What useKpiSoldQuotes() hands every dashboard: one canonical sold-job set.
  const sharedSold = dedupeById(dataset).filter(isSoldJob);
  const homeDashboard = scopeQuotes(sharedSold, { ...MTD, regions: ['GTA'] });
  const managerOverview = scopeQuotes(sharedSold, {
    start: MTD.start, end: MTD.end, regions: ['GTA'], repEmail: undefined, district: undefined, store: undefined,
  });
  const financeHub = scopeQuotes(sharedSold, { start: MTD.start, end: MTD.end, regions: ['GTA'] });

  it('only hands the dashboards sold jobs in the first place', () => {
    expect(sharedSold.map(x => x.id).sort()).toEqual(['a', 'b', 'c', 'd', 'e', 'k']);
  });

  it('counts the same jobs sold, with the same revenue, on all three', () => {
    const a = computeSoldKpis(homeDashboard);
    const b = computeSoldKpis(managerOverview);
    const c = computeSoldKpis(financeHub);
    expect(a.jobsSold).toBe(4); // a, b, c, e
    expect(b.jobsSold).toBe(a.jobsSold);
    expect(c.jobsSold).toBe(a.jobsSold);
    expect(b.revenue).toBe(a.revenue);
    expect(c.revenue).toBe(a.revenue);
    expect(a.revenue).toBe(1000 + 2000 + 1500 + 800);
  });

  it('the KPI number and the list its drill-down opens are the same thing', () => {
    const { quotes, jobsSold, revenue } = computeSoldKpis(homeDashboard);
    expect(quotes).toHaveLength(jobsSold);
    expect(quotes.reduce((s, x) => s + (x.subtotal || x.total || 0), 0)).toBe(revenue);
  });

  it('territory and consultant filters narrow the same way everywhere', () => {
    const ottawa = scopeQuotes(dataset, { ...MTD, regions: ['Ottawa'] });
    expect(computeSoldKpis(ottawa).jobsSold).toBe(1);
    const byRep = scopeQuotes(dataset, { ...MTD, repEmail: 'nobody@tricoastrenos.com' });
    expect(computeSoldKpis(byRep).jobsSold).toBe(0);
  });

  it('counts each record once even if a page of results repeats it', () => {
    const doubled = [...dataset, dataset[0]];
    expect(dedupeById(doubled)).toHaveLength(dataset.length);
    expect(computeSoldKpis(doubled).jobsSold).toBe(dataset.length);
  });
});

describe('sold AFS add-ons are not separate sold jobs', () => {
  const parent = q({ id: 'parent', status: SOLD, sold_date: '2026-10-02', subtotal: 10000, total: 11300 });
  const afs = q({
    id: 'afs', status: SOLD, sold_date: '2026-10-20', parent_quote_id: 'parent',
    renovation_type: 'AFS Add-on', subtotal: 2000, total: 2260,
  });

  it('counts the main job once and folds the add-on amounts into it', () => {
    const sold = foldAfsAddOnsIntoParents([parent, afs].filter(isSoldJob));
    expect(sold.map(x => x.id)).toEqual(['parent']);
    expect(sold[0].afs_addon_count).toBe(1);
    expect(sold[0].subtotal).toBe(12000);
    expect(sold[0].total).toBe(13560);
    expect(computeSoldKpis(sold).jobsSold).toBe(1);
    expect(computeSoldKpis(sold).revenue).toBe(12000);
  });

  it('keeps an add-on whose parent is not in the list, so its money is not lost', () => {
    const sold = foldAfsAddOnsIntoParents([afs].filter(isSoldJob));
    expect(sold.map(x => x.id)).toEqual(['afs']);
  });
});

describe('KPI reads are never silently capped', () => {
  it('pages to the end of the result set instead of stopping at the first page', async () => {
    const pages = [
      { items: Array.from({ length: 500 }, (_, i) => ({ id: `p1-${i}` })), next_cursor: 'c1' },
      { items: Array.from({ length: 500 }, (_, i) => ({ id: `p2-${i}` })), next_cursor: 'c2' },
      { items: [{ id: 'last' }], next_cursor: null },
    ];
    const fetchPage = vi.fn((cursor) => Promise.resolve(pages[cursor === 'c1' ? 1 : cursor === 'c2' ? 2 : 0]));

    const { items, truncated } = await collectAllPages(fetchPage);

    expect(items).toHaveLength(1001);
    expect(truncated).toBe(false);
    expect(fetchPage).toHaveBeenCalledTimes(3);
  });

  it('reports the safety ceiling instead of pretending the list is complete', async () => {
    const fetchPage = vi.fn(() => Promise.resolve({
      items: Array.from({ length: 50 }, (_, i) => ({ id: `r-${i}` })),
      next_cursor: 'more',
    }));

    const { items, truncated } = await collectAllPages(fetchPage, { maxRecords: 60 });

    expect(truncated).toBe(true);
    expect(items).toHaveLength(60);
  });
});