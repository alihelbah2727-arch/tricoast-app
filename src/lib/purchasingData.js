/**
 * Canonical data layer for the Purchasing Hub.
 *
 * Every purchasing surface (Job Tree, Action Items, Daily Briefing, Checklist,
 * Sold Quotes, Vendor Pending, Standalone POs, Returns) used to run its own
 * `useQuery` over the same collections under different keys, limits and sorts.
 * The result was:
 *   - the same collection downloaded 3-7 times per visit to the Hub, and
 *   - silent truncation, because the collections outgrew the limits. MaterialLineItem
 *     alone holds ~20k rows while the Hub only ever saw the 5,000 newest — of which
 *     just ~1,000 belonged to the sold jobs it actually displays.
 *
 * This module is the single source of truth for those reads:
 *   - ONE query key + ONE query per collection, shared through the React Query cache,
 *   - materials and reports are scoped server-side to the jobs the Hub shows, so the
 *     transfer is far smaller AND complete (nothing is truncated any more).
 *
 * Keys deliberately reuse the pre-existing names so every existing
 * `invalidateQueries` call in the Hub keeps refreshing the right thing.
 */
import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';

/** Jobs that count as sold for purchasing / PO purposes. */
export const PURCHASING_STATUSES = ['Sold', 'Sold Paid in Full'];
/** Scope for materials + reports: also covers jobs cancelled after being sold. */
export const PURCHASING_SCOPE_STATUSES = ['Sold', 'Sold Paid in Full', 'Cancelled'];

/** Shared freshness window — the realtime sync manager invalidates on real changes. */
const STALE_MS = 60 * 1000;
const PAGE_LIMIT = 5000;
const MAX_PAGES = 6;

export const purchasingKeys = {
  orders: ['materialOrders'],
  universeQuotes: ['purchasing-tree-quotes'],
  soldQuotes: ['purchasing-action-quotes'],
  lineItems: ['purchasing-tree-items'],
  reports: ['purchasing-tree-reports'],
  roughLists: ['purchasing-rough-lists'],
  returns: ['materialReturns'],
  materialLogs: ['purchasing-action-material-logs'],
};

/**
 * Pages through a filtered collection. The scoped sets fit in one page today, so
 * this only costs a second request if a scope ever outgrows the page limit —
 * whereas the old fixed-limit reads silently dropped rows.
 */
async function fetchAllPages(entity, query) {
  const rows = [];
  let cursor;
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await entity.filter(query, {
      sort: '-created_date',
      limit: PAGE_LIMIT,
      ...(cursor ? { cursor } : {}),
    });
    rows.push(...(res.items || []));
    if (!res.has_more || !res.next_cursor) break;
    cursor = res.next_cursor;
  }
  return rows;
}

/** Every job the Job Tree shows. Also defines the materials / reports scope. */
export function usePurchasingUniverseQuotes({ enabled = true } = {}) {
  const { user } = useAuth();
  return useQuery({
    queryKey: purchasingKeys.universeQuotes,
    queryFn: () => base44.entities.Quote.filter(
      { status: { $in: PURCHASING_SCOPE_STATUSES } },
      '-updated_date',
      2000
    ),
    enabled: !!user && enabled,
    staleTime: STALE_MS,
  });
}

/** Sold jobs excluding cancelled — shared by Action Items and the Daily Briefing. */
export function usePurchasingSoldQuotes({ enabled = true } = {}) {
  const { user } = useAuth();
  return useQuery({
    queryKey: purchasingKeys.soldQuotes,
    queryFn: () => base44.entities.Quote.filter(
      { status: { $in: PURCHASING_STATUSES } },
      '-created_date',
      2000
    ),
    enabled: !!user && enabled,
    staleTime: STALE_MS,
  });
}

/**
 * Material orders. The whole collection is ~220 rows, so one shared read serves
 * the Tree, Action Items, Briefing, Checklist, Sold Quotes, Standalone POs and
 * Returns — and every existing `invalidateQueries(['materialOrders'])` refreshes
 * all of them at once.
 */
export function usePurchasingMaterialOrders({ enabled = true } = {}) {
  const { user } = useAuth();
  return useQuery({
    queryKey: purchasingKeys.orders,
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 2000),
    enabled: !!user && enabled,
    staleTime: STALE_MS,
  });
}

/**
 * Material line items, scoped server-side to the jobs the Hub shows.
 * One shared row set (~3.6k) instead of five overlapping slices of 20k.
 */
export function usePurchasingLineItems() {
  const { data: quotes = [] } = usePurchasingUniverseQuotes();
  const quoteIds = useMemo(() => quotes.map(q => q.id), [quotes]);
  return useQuery({
    queryKey: purchasingKeys.lineItems,
    queryFn: () => fetchAllPages(base44.entities.MaterialLineItem, { quote_id: { $in: quoteIds } }),
    enabled: quoteIds.length > 0,
    staleTime: STALE_MS,
  });
}

/** Quote reports, scoped the same way (371 of 3,370 rows, previously capped at 2,000). */
export function usePurchasingReports() {
  const { data: quotes = [] } = usePurchasingUniverseQuotes();
  const quoteIds = useMemo(() => quotes.map(q => q.id), [quotes]);
  return useQuery({
    queryKey: purchasingKeys.reports,
    queryFn: () => fetchAllPages(base44.entities.QuoteReport, { quote_id: { $in: quoteIds } }),
    enabled: quoteIds.length > 0,
    staleTime: STALE_MS,
  });
}

/** Approved + draft rough material lists (small collection, one shared read). */
export function usePurchasingRoughLists({ enabled = true } = {}) {
  const { user } = useAuth();
  return useQuery({
    queryKey: purchasingKeys.roughLists,
    queryFn: () => base44.entities.RoughMaterialList.list('-created_date', 2000),
    enabled: !!user && enabled,
    staleTime: STALE_MS,
  });
}

export function usePurchasingReturns({ enabled = true } = {}) {
  const { user } = useAuth();
  return useQuery({
    queryKey: purchasingKeys.returns,
    queryFn: () => base44.entities.MaterialReturn.list('-created_date', 500),
    enabled: !!user && enabled,
    staleTime: STALE_MS,
  });
}

/**
 * Material edit log for the "Edited Jobs" / "Material Edits" surfaces.
 * Shares one key, and now keeps a normal freshness window: the realtime sync
 * manager invalidates it when a log row is written, so eagerly refetching 2,000
 * log rows on every mount and window focus was pure waste.
 */
export function usePurchasingMaterialLogs({ limit = 2000, enabled = true } = {}) {
  const { user } = useAuth();
  return useQuery({
    queryKey: purchasingKeys.materialLogs,
    queryFn: () => base44.entities.MaterialLineItemLog.list('-created_date', limit),
    enabled: !!user && enabled,
    staleTime: STALE_MS,
  });
}