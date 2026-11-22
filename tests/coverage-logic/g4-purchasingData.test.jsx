// @vitest-environment jsdom
/**
 * Modules covered: src/lib/purchasingData.js (React Query hooks of the
 * Purchasing Hub), src/lib/installerScopePricing.js,
 * src/lib/financeReadQueries.js (failed-list branches).
 * Findings: D9 (lists silently dropping older records) — the scoped reads
 * here page through results instead of truncating; the Quote universe itself
 * is still a single 2,000-row read (pinned below).
 *
 * Plain English: every Purchasing Hub screen shares one query per collection.
 * Material lines and payment reports are fetched only for the jobs the Hub
 * shows, and follow the server's "next page" cursor (up to 6 pages of 5,000)
 * so nothing is cut off. Nothing is fetched until someone is signed in. The
 * job list (sold + cancelled quotes) is still one read capped at 2,000 rows,
 * newest-updated first. The installer price helper shows a subcontractor only
 * the trade's approved scope price.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const auth = { user: { id: 'u1' } };
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/api/base44Client', () => {
  const ent = () => ({ filter: vi.fn(), list: vi.fn() });
  return {
    base44: {
      entities: {
        Quote: ent(), MaterialOrder: ent(), MaterialLineItem: ent(), QuoteReport: ent(), RoughMaterialList: ent(),
        MaterialReturn: ent(), MaterialLineItemLog: ent(), VendorCredential: ent(), Subcontractor: ent(), Vendor: ent(), Installer: ent(),
      },
    },
  };
});

import { base44 } from '@/api/base44Client';
import {
  PURCHASING_STATUSES, PURCHASING_SCOPE_STATUSES, purchasingKeys, usePurchasingUniverseQuotes, usePurchasingSoldQuotes,
  usePurchasingMaterialOrders, usePurchasingLineItems, usePurchasingReports, usePurchasingRoughLists, usePurchasingReturns,
  usePurchasingMaterialLogs,
} from '@/lib/purchasingData';
import { approvedInstallerPrice } from '@/lib/installerScopePricing';
import { countNonCompliant } from '@/lib/financeReadQueries';

const E = base44.entities;
let client;
const wrapper = ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
const run = (hook) => renderHook(hook, { wrapper });

beforeEach(() => {
  vi.clearAllMocks();
  auth.user = { id: 'u1' };
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});

describe('purchasingData hooks', () => {
  it('status scopes and shared keys', () => {
    expect(PURCHASING_STATUSES).toEqual(['Sold', 'Sold Paid in Full']);
    expect(PURCHASING_SCOPE_STATUSES).toEqual(['Sold', 'Sold Paid in Full', 'Cancelled']);
    expect(purchasingKeys.orders).toEqual(['materialOrders']);
  });

  it('job universe: sold + cancelled, newest-updated first, one read of at most 2,000 rows (D9 pin)', async () => {
    E.Quote.filter.mockResolvedValue([{ id: 'q1' }]);
    const { result } = run(() => usePurchasingUniverseQuotes());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(E.Quote.filter).toHaveBeenCalledWith({ status: { $in: PURCHASING_SCOPE_STATUSES } }, '-updated_date', 2000);
    expect(result.current.data).toEqual([{ id: 'q1' }]);
  });

  it('nothing is read when signed out or disabled', async () => {
    auth.user = null;
    const a = run(() => usePurchasingSoldQuotes());
    const b = run(() => usePurchasingMaterialOrders());
    auth.user = { id: 'u1' };
    const c = run(() => usePurchasingRoughLists({ enabled: false }));
    await new Promise((r) => setTimeout(r, 20));
    expect(a.result.current.fetchStatus).toBe('idle');
    expect(b.result.current.fetchStatus).toBe('idle');
    expect(c.result.current.fetchStatus).toBe('idle');
    expect(E.Quote.filter).not.toHaveBeenCalled();
    expect(E.RoughMaterialList.list).not.toHaveBeenCalled();
  });

  it('sold quotes / orders / rough lists / returns / logs read with their limits', async () => {
    E.Quote.filter.mockResolvedValue([]);
    E.MaterialOrder.list.mockResolvedValue([{ id: 'mo' }]);
    E.RoughMaterialList.list.mockResolvedValue([]);
    E.MaterialReturn.list.mockResolvedValue([]);
    E.MaterialLineItemLog.list.mockResolvedValue([]);
    const hooks = [
      run(() => usePurchasingSoldQuotes()), run(() => usePurchasingMaterialOrders()), run(() => usePurchasingRoughLists()),
      run(() => usePurchasingReturns()), run(() => usePurchasingMaterialLogs({ limit: 300 })),
    ];
    for (const h of hooks) await waitFor(() => expect(h.result.current.isSuccess).toBe(true));
    expect(E.Quote.filter).toHaveBeenCalledWith({ status: { $in: PURCHASING_STATUSES } }, '-created_date', 2000);
    expect(E.MaterialOrder.list).toHaveBeenCalledWith('-created_date', 2000);
    expect(E.RoughMaterialList.list).toHaveBeenCalledWith('-created_date', 2000);
    expect(E.MaterialReturn.list).toHaveBeenCalledWith('-created_date', 500);
    expect(E.MaterialLineItemLog.list).toHaveBeenCalledWith('-created_date', 300);
    expect(hooks[1].result.current.data).toEqual([{ id: 'mo' }]);
  });

  it('line items are scoped to the Hub jobs and follow the cursor across pages', async () => {
    E.Quote.filter.mockResolvedValue([{ id: 'q1' }, { id: 'q2' }]);
    E.MaterialLineItem.filter
      .mockResolvedValueOnce({ items: [{ id: 'm1' }], has_more: true, next_cursor: 'c2' })
      .mockResolvedValueOnce({ items: [{ id: 'm2' }], has_more: true }); // has_more without a cursor stops
    const { result } = run(() => usePurchasingLineItems());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual([{ id: 'm1' }, { id: 'm2' }]);
    expect(E.MaterialLineItem.filter).toHaveBeenNthCalledWith(1, { quote_id: { $in: ['q1', 'q2'] } }, { sort: '-created_date', limit: 5000 });
    expect(E.MaterialLineItem.filter).toHaveBeenNthCalledWith(2, { quote_id: { $in: ['q1', 'q2'] } }, { sort: '-created_date', limit: 5000, cursor: 'c2' });
  });

  it('reports stop after 6 pages (30,000 rows ceiling)', async () => {
    E.Quote.filter.mockResolvedValue([{ id: 'q1' }]);
    let n = 0;
    E.QuoteReport.filter.mockImplementation(async () => ({ items: [{ id: `r${n += 1}` }], has_more: true, next_cursor: `c${n}` }));
    const { result } = run(() => usePurchasingReports());
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(E.QuoteReport.filter).toHaveBeenCalledTimes(6);
    expect(result.current.data).toHaveLength(6);
  });

  it('no Hub jobs -> no line-item or report reads', async () => {
    E.Quote.filter.mockResolvedValue([]);
    const a = run(() => usePurchasingLineItems());
    const b = run(() => usePurchasingReports());
    await new Promise((r) => setTimeout(r, 20));
    expect(a.result.current.fetchStatus).toBe('idle');
    expect(b.result.current.fetchStatus).toBe('idle');
    expect(E.MaterialLineItem.filter).not.toHaveBeenCalled();
    expect(E.QuoteReport.filter).not.toHaveBeenCalled();
  });
});

describe('installerScopePricing.approvedInstallerPrice', () => {
  it('scope price wins (including an explicit 0), then the AFS original trade price, else 0', () => {
    expect(approvedInstallerPrice({ scope_labour_prices: { Plumbing: '350.5' }, unit_price: 900 }, 'Plumbing')).toBe(350.5);
    expect(approvedInstallerPrice({ scope_labour_prices: { Plumbing: 0 }, _afs_original_trade_prices: { Plumbing: 200 } }, 'Plumbing')).toBe(0);
    expect(approvedInstallerPrice({ scope_labour_prices: { Plumbing: '' }, _afs_original_trade_prices: { Plumbing: '-120' } }, 'Plumbing')).toBe(-120);
    expect(approvedInstallerPrice({ scope_labour_prices: { Plumbing: 'abc' } }, 'Plumbing')).toBe(0);
    expect(approvedInstallerPrice({ unit_price: 900 }, 'Labour')).toBe(0);
    expect(approvedInstallerPrice(null, 'Labour')).toBe(0);
    expect(approvedInstallerPrice({}, '')).toBe(0);
  });
});

describe('financeReadQueries.countNonCompliant — every list failing', () => {
  it('counts 0 when all four reads fail', async () => {
    for (const k of ['VendorCredential', 'Subcontractor', 'Vendor', 'Installer']) E[k].list.mockRejectedValue(new Error('down'));
    expect(await countNonCompliant()).toBe(0);
  });
});
