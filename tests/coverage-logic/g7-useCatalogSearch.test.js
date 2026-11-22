// @vitest-environment jsdom
/**
 * Module covered: src/hooks/useCatalogSearch.js (with real lib/catalogMatching).
 * Findings: none.
 * Plain English: the quote's service catalog is read in one request filtered by
 * renovation type, region, trade and the (250 ms debounced, trimmed) search
 * term, then de-duplicated per region and put in construction order. AFS add-ons
 * and quotes with no renovation type never query the catalog.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { renderHook, waitFor, act, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const filter = vi.fn();
let failWith = null; // a plain (non-vi.fn) rejection, see the error test
vi.mock('@/api/base44Client', () => ({ base44: { entities: { Services: { filter: (...a) => (failWith ? Promise.reject(failWith) : filter(...a)) } } } }));
import { useCatalogSearch } from '@/hooks/useCatalogSearch';

afterEach(cleanup);
beforeEach(() => { filter.mockReset(); failWith = null; });
const wrapper = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }) => React.createElement(QueryClientProvider, { client: qc }, children);
};

describe('useCatalogSearch', () => {
  it('builds the server filter and returns region-best, compatible rows in construction order', async () => {
    filter.mockResolvedValue({ items: [
      { id: 'a', service_number: '200', line_item: 'Tile floor', title: 'Tile', renovation_type: '3PC Bathroom', region: 'All' },
      { id: 'a-on', service_number: '200', line_item: 'Tile floor', title: 'Tile', renovation_type: '3PC Bathroom', region: 'Ontario' },
      { id: 'b', service_number: '100', line_item: 'Demo', title: 'Demolition', renovation_type: 'All', region: 'Ontario' },
      { id: 'c', service_number: '50', line_item: 'Cabinets', title: 'Cabinets', renovation_type: 'Full Kitchen Renovation', region: 'Ontario' },
    ] });
    const { result } = renderHook(() => useCatalogSearch({ renovationType: '3PC Bathroom', region: 'Ontario', search: '  ', trade: 'Plumbing' }), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.items.length).toBe(2));
    const [where, opts] = filter.mock.calls[0];
    expect(where.renovation_type).toEqual({ $in: ['3PC Bathroom', 'All', '', null] });
    expect(where.region.$in).toEqual(expect.arrayContaining(['Ontario', 'All', '', null]));
    expect(where.plumbing ?? where[Object.keys(where).find((k) => k !== 'renovation_type' && k !== 'region')]).toEqual({ $gt: 0 });
    expect(where.$or).toBeUndefined();
    expect(opts).toMatchObject({ sort: 'service_number', limit: 2000 });
    // Demolition before Tile; the Ontario-priced tile row wins over the "All" row; kitchen row dropped.
    expect(result.current.items.map((r) => r.id)).toEqual(['b', 'a-on']);
    expect(result.current.hasMore).toBe(false);
    expect(result.current.searchTerm).toBe('');
  });

  it('debounces the search term 250 ms and escapes regex characters', async () => {
    vi.useFakeTimers();
    filter.mockResolvedValue({ items: [] });
    const { result, rerender } = renderHook(({ s }) => useCatalogSearch({ renovationType: '3PC Bathroom', region: '', search: s }), { wrapper: wrapper(), initialProps: { s: '' } });
    rerender({ s: ' 2x4 (pt) ' });
    expect(result.current.searchTerm).toBe('');
    await act(async () => { await vi.advanceTimersByTimeAsync(249); });
    expect(result.current.searchTerm).toBe('');
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(result.current.searchTerm).toBe('2x4 (pt)');
    vi.useRealTimers();
    await waitFor(() => expect(filter).toHaveBeenCalledTimes(2));
    const where = filter.mock.calls[1][0];
    expect(where.$or[0].line_item).toEqual({ $regex: '2x4 \\(pt\\)', $options: 'i' });
    expect(where.region).toBeUndefined();
    result.current.loadMore();
  });

  it.each([['AFS Add-on'], [''], [undefined]])('renovation type %s -> no catalog read', async (reno) => {
    const { result } = renderHook(() => useCatalogSearch({ renovationType: reno, region: 'Ontario', search: '' }), { wrapper: wrapper() });
    await act(async () => {});
    expect(filter).not.toHaveBeenCalled();
    expect(result.current.items).toEqual([]);
  });

  it('enabled:false -> no read', async () => {
    renderHook(() => useCatalogSearch({ renovationType: '3PC Bathroom', enabled: false }), { wrapper: wrapper() });
    await act(async () => {});
    expect(filter).not.toHaveBeenCalled();
  });

  it('surfaces a server error', async () => {
    failWith = new Error('boom');
    const { result } = renderHook(() => useCatalogSearch({ renovationType: '3PC Bathroom' }), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.error?.message).toBe('boom'));
    expect(result.current.items).toEqual([]);
  });
});
