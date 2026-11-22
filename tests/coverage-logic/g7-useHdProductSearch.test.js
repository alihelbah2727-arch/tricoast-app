// @vitest-environment jsdom
/**
 * Module covered: src/lib/useHdProductSearch.js (live Home Depot product search).
 * Findings: none.
 * Plain English: typing searches homedepot.ca once the text has settled for
 * 700 ms and is at least 2 characters; the same settled text is not searched
 * twice; a slower answer for an older query never replaces the current one;
 * "no match" and "search failed" are shown as messages; reset clears everything.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';

const invoke = vi.fn();
vi.mock('@/api/base44Client', () => ({ base44: { functions: { invoke: (...a) => invoke(...a) } } }));
import useHdProductSearch from '@/lib/useHdProductSearch';

afterEach(() => { cleanup(); vi.useRealTimers(); });
beforeEach(() => { invoke.mockReset(); vi.useFakeTimers(); });
const advance = (ms) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe('useHdProductSearch', () => {
  it('debounces 700 ms, trims, and stores results', async () => {
    invoke.mockResolvedValue({ data: { results: [{ name: 'Toilet', sku: '100', unit_price: 199.0 }] } });
    const { result } = renderHook(() => useHdProductSearch());
    act(() => result.current.setQuery('  toilet  '));
    await advance(699);
    expect(invoke).not.toHaveBeenCalled();
    await advance(1);
    expect(invoke).toHaveBeenCalledWith('searchHomeDepotProduct', { query: 'toilet' });
    expect(result.current.results).toEqual([{ name: 'Toilet', sku: '100', unit_price: 199.0 }]);
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBe('');
  });

  it('fewer than 2 characters never searches (typing or direct)', async () => {
    const { result } = renderHook(() => useHdProductSearch());
    act(() => result.current.setQuery('a'));
    await advance(2000);
    await act(async () => { await result.current.search(' b '); });
    await act(async () => { await result.current.search(undefined); });
    expect(invoke).not.toHaveBeenCalled();
  });

  it('the same settled text is searched only once; disabled never auto-searches', async () => {
    invoke.mockResolvedValue({ data: { results: [] } });
    const { result, rerender } = renderHook(({ enabled }) => useHdProductSearch({ enabled, debounceMs: 100 }), { initialProps: { enabled: true } });
    act(() => result.current.setQuery('tile'));
    await advance(100);
    act(() => result.current.setQuery('tile '));
    await advance(100);
    expect(invoke).toHaveBeenCalledTimes(1);
    rerender({ enabled: false });
    act(() => result.current.setQuery('grout'));
    await advance(1000);
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('no results -> a "no match" message quoting the query', async () => {
    invoke.mockResolvedValue({ data: { results: [] } });
    const { result } = renderHook(() => useHdProductSearch());
    await act(async () => { await result.current.search('xyzzy'); });
    expect(result.current.error).toBe('No homedepot.ca products matched “xyzzy”.');
  });

  it('failure -> "search failed" message, loading off', async () => {
    invoke.mockImplementation(() => Promise.reject(new Error('502')));
    const { result } = renderHook(() => useHdProductSearch());
    await act(async () => { await result.current.search('vanity'); });
    expect(result.current.error).toBe('Home Depot search failed — try again.');
    expect(result.current.loading).toBe(false);
  });

  it('a stale (older) answer never replaces the current query\'s results', async () => {
    let resolveOld;
    invoke
      .mockImplementationOnce(() => new Promise((r) => { resolveOld = r; }))
      .mockResolvedValueOnce({ data: { results: [{ name: 'New' }] } });
    const { result } = renderHook(() => useHdProductSearch());
    let first;
    act(() => { first = result.current.search('old query'); });
    await act(async () => { await result.current.search('new query'); });
    await act(async () => { resolveOld({ data: { results: [{ name: 'Old' }] } }); await first; });
    expect(result.current.results).toEqual([{ name: 'New' }]);
    expect(result.current.loading).toBe(false);
  });

  it('a stale failure is ignored too', async () => {
    let rejectOld;
    invoke
      .mockImplementationOnce(() => new Promise((_, rj) => { rejectOld = rj; }))
      .mockResolvedValueOnce({ data: { results: [{ name: 'Ok' }] } });
    const { result } = renderHook(() => useHdProductSearch());
    let first;
    act(() => { first = result.current.search('aa'); });
    await act(async () => { await result.current.search('bb'); });
    await act(async () => { rejectOld(new Error('late')); await first; });
    expect(result.current.error).toBe('');
  });

  it('reset clears query, results and error, and allows the same text to be searched again', async () => {
    invoke.mockResolvedValue({ data: { results: [] } });
    const { result } = renderHook(() => useHdProductSearch({ debounceMs: 10 }));
    act(() => result.current.setQuery('sink'));
    await advance(10);
    expect(result.current.error).not.toBe('');
    act(() => result.current.reset());
    expect(result.current).toMatchObject({ query: '', results: [], error: '' });
    act(() => result.current.setQuery('sink'));
    await advance(10);
    expect(invoke).toHaveBeenCalledTimes(2);
  });
});
