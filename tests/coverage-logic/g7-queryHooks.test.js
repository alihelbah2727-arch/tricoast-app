// @vitest-environment jsdom
/**
 * Modules covered: src/lib/useAfsPricedServices.js, src/lib/useAllUsers.js,
 * src/lib/useCurrentUser.js, src/lib/useJobAfsRollup.js, src/lib/useKpiQuotes.js
 * (with real lib/kpiFetch, lib/kpiPaging, lib/kpiDefinitions, lib/jobAfsRollup,
 * lib/afsTradePricing).
 * Findings: M21 (AFS add-on commission lost in the fold) — confirmed again at
 * the hook level (it.fails). S16/S18 note: listAllUsers returns the full user
 * directory to any caller; the hook prefers it (pinned, not a hook defect).
 *
 * Plain English:
 * - AFS add-on scope documents price adjustment lines at the parent job's trade
 *   prices; other quotes pass through untouched with no extra read.
 * - The user directory comes from listAllUsers, falling back to User.list for
 *   admins, else an empty list.
 * - The signed-in user comes from the auth provider with no request; only when
 *   the provider has none is auth.me() called.
 * - A job's contract total = its own total + every AFS change order.
 * - The KPI sold-job set reads every page (no cap), keeps Sold / Sold Paid in
 *   Full, active, not deleted, region-scoped when asked, folds AFS add-ons into
 *   their parent, and refuses to show totals if the safety ceiling is hit.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { renderHook, waitFor, act, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const B = vi.hoisted(() => ({
  functions: { invoke: vi.fn() },
  auth: { me: vi.fn() },
  entities: { ServiceLineItem: { filter: vi.fn() }, User: { list: vi.fn() }, Quote: { filter: vi.fn() } },
}));
const auth = vi.hoisted(() => ({ user: null }));
vi.mock('@/api/base44Client', () => ({ base44: B }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => auth }));

import useAfsPricedServices from '@/lib/useAfsPricedServices';
import { useAllUsers } from '@/lib/useAllUsers';
import { useCurrentUser, CURRENT_USER_QUERY_KEY } from '@/lib/useCurrentUser';
import useJobAfsRollup from '@/lib/useJobAfsRollup';
import { useKpiSoldQuotes, loadKpiSoldQuotes, KPI_SOLD_QUOTES_QUERY_KEY } from '@/lib/useKpiQuotes';

afterEach(cleanup);
beforeEach(() => {
  B.functions.invoke.mockReset(); B.auth.me.mockReset();
  Object.values(B.entities).forEach((e) => Object.values(e).forEach((f) => f.mockReset()));
  auth.user = null;
});
let qc;
const wrapper = () => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }) => React.createElement(QueryClientProvider, { client: qc }, children);
};

describe('useAfsPricedServices', () => {
  it('AFS add-on: adjustment lines get the parent line\'s trade prices (credit lines negative)', async () => {
    B.entities.ServiceLineItem.filter.mockResolvedValue([
      { line_item_name: 'Vanity install', quantity: 2, unit_price: 300, scope_labour_prices: { Plumbing: 125.5 }, assigned_scopes: ['Plumbing'] },
    ]);
    const services = [
      { id: 'x', line_item_name: 'Added service — Vanity install', total_price: 600 },
      { id: 'y', line_item_name: 'Removed service — Vanity install', total_price: -600 },
      { id: 'z', line_item_name: 'Unrelated line', total_price: 10 },
    ];
    const quote = { id: 'afs', parent_quote_id: 'p1', renovation_type: 'AFS Add-on' };
    const { result } = renderHook(() => useAfsPricedServices(quote, services), { wrapper: wrapper() });
    await waitFor(() => expect(result.current[0]._afs_original_trade_prices).toBeDefined());
    expect(B.entities.ServiceLineItem.filter).toHaveBeenCalledWith({ quote_id: 'p1' });
    expect(result.current[0]._afs_original_trade_prices).toEqual({ Plumbing: 251 });
    expect(result.current[1]._afs_original_trade_prices).toEqual({ Plumbing: -251 });
    expect(result.current[2]).toBe(services[2]);
  });

  it('ordinary quote: same array back, no read', async () => {
    const services = [{ id: 'a' }];
    const { result } = renderHook(() => useAfsPricedServices({ renovation_type: '3PC Bathroom', parent_quote_id: 'p' }, services), { wrapper: wrapper() });
    await act(async () => {});
    expect(result.current).toBe(services);
    expect(B.entities.ServiceLineItem.filter).not.toHaveBeenCalled();
  });
});

describe('useAllUsers', () => {
  it('uses listAllUsers when it returns users (data.users or users)', async () => {
    B.functions.invoke.mockResolvedValue({ data: { users: [{ id: 'u1' }] } });
    const { result } = renderHook(() => useAllUsers(), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.data).toEqual([{ id: 'u1' }]));
    expect(B.functions.invoke).toHaveBeenCalledWith('listAllUsers');
    expect(B.entities.User.list).not.toHaveBeenCalled();
  });

  it('falls back to User.list(-created_date, 300) when the function fails or is empty', async () => {
    B.functions.invoke.mockImplementation(() => Promise.reject(new Error('403')));
    B.entities.User.list.mockResolvedValue([{ id: 'admin-view' }]);
    const { result } = renderHook(() => useAllUsers(), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.data).toEqual([{ id: 'admin-view' }]));
    expect(B.entities.User.list).toHaveBeenCalledWith('-created_date', 300);

    B.functions.invoke.mockResolvedValue({ users: [] });
    B.entities.User.list.mockImplementation(() => Promise.reject(new Error('rls')));
    const second = renderHook(() => useAllUsers(), { wrapper: wrapper() });
    await waitFor(() => expect(second.result.current.data).toEqual([]));
  });

  it('respects enabled:false', async () => {
    renderHook(() => useAllUsers(null, { enabled: false }), { wrapper: wrapper() });
    await act(async () => {});
    expect(B.functions.invoke).not.toHaveBeenCalled();
  });
});

describe('useCurrentUser', () => {
  it('returns the provider\'s user with no request', async () => {
    auth.user = { id: 'me', email: 'rep@example.test' };
    const { result } = renderHook(() => useCurrentUser(), { wrapper: wrapper() });
    await act(async () => {});
    expect(result.current.user).toEqual(auth.user);
    expect(result.current.isLoading).toBe(false);
    expect(B.auth.me).not.toHaveBeenCalled();
  });

  it('outside the provider: one auth.me() shared under the current-user key', async () => {
    B.auth.me.mockResolvedValue({ id: 'public' });
    const { result } = renderHook(() => { const a = useCurrentUser(); const b = useCurrentUser(); return { a, b }; }, { wrapper: wrapper() });
    expect(result.current.a.isLoading).toBe(true);
    await waitFor(() => expect(result.current.a.user).toEqual({ id: 'public' }));
    expect(result.current.b.user).toEqual({ id: 'public' });
    expect(B.auth.me).toHaveBeenCalledTimes(1);
    expect(qc.getQueryData(CURRENT_USER_QUERY_KEY)).toEqual({ id: 'public' });
  });

  it('enabled:false and no provider user -> null, no request', async () => {
    const { result } = renderHook(() => useCurrentUser({ enabled: false }), { wrapper: wrapper() });
    await act(async () => {});
    expect(result.current.user).toBeNull();
    expect(B.auth.me).not.toHaveBeenCalled();
  });
});

describe('useJobAfsRollup', () => {
  it('contract total = parent total + AFS children only (12,500.00 + 1,250.50 - 300.25)', async () => {
    B.entities.Quote.filter.mockResolvedValue([
      { id: 'a1', parent_quote_id: 'p', renovation_type: 'AFS Add-on', total: 1250.5 },
      { id: 'a2', parent_quote_id: 'p', renovation_type: 'AFS Add-on', total: -300.25 },
      { id: 'x', parent_quote_id: 'p', renovation_type: '3PC Bathroom', total: 999 }, // ordinary add-on, not AFS
    ]);
    const { result } = renderHook(() => useJobAfsRollup({ id: 'p', total: 12500 }), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.count).toBe(2));
    expect(B.entities.Quote.filter).toHaveBeenCalledWith({ parent_quote_id: 'p' });
    expect(result.current.afsTotal).toBeCloseTo(950.25, 2);
    expect(result.current.contractTotal).toBeCloseTo(13450.25, 2);
  });

  it('an AFS quote itself, or no quote, reads nothing and rolls up only its own total', async () => {
    const { result } = renderHook(() => useJobAfsRollup({ id: 'a1', renovation_type: 'AFS Add-on', total: 50 }), { wrapper: wrapper() });
    await act(async () => {});
    expect(B.entities.Quote.filter).not.toHaveBeenCalled();
    expect(result.current).toEqual({ afsQuotes: [], count: 0, afsTotal: 0, contractTotal: 50 });
    const none = renderHook(() => useJobAfsRollup(null), { wrapper: wrapper() });
    expect(none.result.current.contractTotal).toBe(0);
  });
});

describe('useKpiQuotes / loadKpiSoldQuotes', () => {
  it('reads every page with the sold-job filter, region-scoped, and folds AFS add-ons into the parent', async () => {
    B.entities.Quote.filter
      .mockResolvedValueOnce({ items: [
        { id: 'p1', status: 'Sold', subtotal: 10000, total: 11300 },
        { id: 'afs1', status: 'Sold', parent_quote_id: 'p1', renovation_type: 'AFS Add-on', subtotal: 2000, total: 2260 },
      ], next_cursor: 'c2' })
      .mockResolvedValueOnce({ items: [
        { id: 'p1', status: 'Sold', subtotal: 10000, total: 11300 }, // duplicate across pages
        { id: 'p2', status: 'Sold Paid in Full', subtotal: 5000, total: 5650 },
        { id: 'p3', status: 'Sent', total: 1 }, // not sold
        { id: 'p4', status: 'Sold', is_deleted: true, total: 1 },
      ] });
    const out = await loadKpiSoldQuotes(['Ontario']);
    const [where, opts] = B.entities.Quote.filter.mock.calls[0];
    expect(where).toEqual({ status: { $in: ['Sold', 'Sold Paid in Full'] }, is_active: { $ne: false }, is_deleted: { $ne: true }, region: { $in: ['Ontario'] } });
    expect(opts).toMatchObject({ sort: '-sold_date', limit: 500 });
    expect(B.entities.Quote.filter.mock.calls[1][1].cursor).toBe('c2');
    expect(out.map((q) => q.id)).toEqual(['p1', 'p2']);
    expect(out[0]).toMatchObject({ subtotal: 12000, total: 13560, afs_addon_count: 1 });
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG M21: a $2,000 AFS add-on at 9% keeps its $180 commission after the fold', async () => {
    B.entities.Quote.filter.mockResolvedValueOnce({ items: [
      { id: 'p1', status: 'Sold', subtotal: 10000, total: 11300, commission_amount: 900 },
      { id: 'afs1', status: 'Sold', parent_quote_id: 'p1', renovation_type: 'AFS Add-on', subtotal: 2000, total: 2260, commission_amount: 180 },
    ] });
    const [job] = await loadKpiSoldQuotes();
    expect(job.commission_amount).toBe(1080);
  });

  it('no region scope -> no region clause', async () => {
    B.entities.Quote.filter.mockResolvedValueOnce({ items: [] });
    await loadKpiSoldQuotes();
    expect(B.entities.Quote.filter.mock.calls[0][0].region).toBeUndefined();
  });

  it('the hook exposes soldQuotes / isLoaded under the shared key + region key', async () => {
    B.entities.Quote.filter.mockResolvedValue({ items: [{ id: 'p9', status: 'Sold', total: 1 }] });
    const { result } = renderHook(() => useKpiSoldQuotes({ regions: ['BC', 'Alberta'] }), { wrapper: wrapper() });
    expect(result.current.soldQuotes).toEqual([]);
    await waitFor(() => expect(result.current.isLoaded).toBe(true));
    expect(result.current.soldQuotes.map((q) => q.id)).toEqual(['p9']);
    expect(qc.getQueryData([...KPI_SOLD_QUOTES_QUERY_KEY, 'BC|Alberta'])).toHaveLength(1);
  });

  it('hitting the 20,000-record ceiling is an error, never a partial total', async () => {
    const page = Array.from({ length: 500 }, (_, i) => ({ id: `q${i}`, status: 'Sold' }));
    let n = 0;
    B.entities.Quote.filter.mockImplementation(async () => ({ items: page.map((q) => ({ ...q, id: `${q.id}-${n}` })), next_cursor: `c${++n}` }));
    await expect(loadKpiSoldQuotes()).rejects.toThrow('Sold-job record ceiling reached; refusing to display incomplete totals.');
    expect(n).toBe(40);
  });

  it('enabled:false -> nothing loaded', async () => {
    const { result } = renderHook(() => useKpiSoldQuotes({ enabled: false }), { wrapper: wrapper() });
    await act(async () => {});
    expect(B.entities.Quote.filter).not.toHaveBeenCalled();
    expect(result.current).toEqual({ soldQuotes: [], isLoaded: false, isLoading: false });
  });
});
