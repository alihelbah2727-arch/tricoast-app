// @vitest-environment jsdom
/**
 * Modules covered: src/lib/schedulingReports.js (useSchedulingReports hook)
 * Findings: D9 (capped reads drop older records) — this hook is the fix for
 * the Scheduling Hub; tests confirm it pages to the end.
 *
 * Plain English: the Scheduling Hub loads every QuoteReport for the jobs on
 * screen, 500 per page following the cursor, newest first, so a report can
 * never fall outside the read (which used to drop Payment 1 verification). It
 * stops at 10 pages (5,000 reports) and does not run with an empty id list.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const filter = vi.hoisted(() => vi.fn());
vi.mock('@/api/base44Client', () => ({ base44: { entities: { QuoteReport: { filter: (...a) => filter(...a) } } } }));

import { useSchedulingReports } from '@/lib/schedulingReports';

const wrapper = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
};

beforeEach(() => { filter.mockReset(); });

describe('useSchedulingReports', () => {
  it('pages through every report for the given quote ids', async () => {
    filter
      .mockResolvedValueOnce({ items: [{ id: 'r1' }, { id: 'r2' }], has_more: true, next_cursor: 'c1' })
      .mockResolvedValueOnce({ items: [{ id: 'r3' }], has_more: false, next_cursor: null });
    const { result } = renderHook(() => useSchedulingReports(['q1', 'q2']), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data.map(r => r.id)).toEqual(['r1', 'r2', 'r3']);
    expect(filter.mock.calls).toEqual([
      [{ quote_id: { $in: ['q1', 'q2'] } }, { sort: '-created_date', limit: 500 }],
      [{ quote_id: { $in: ['q1', 'q2'] } }, { sort: '-created_date', limit: 500, cursor: 'c1' }],
    ]);
  });

  it('stops after 10 pages and when has_more is set without a cursor', async () => {
    filter.mockResolvedValue({ items: [{ id: 'x' }], has_more: true, next_cursor: 'again' });
    const { result } = renderHook(() => useSchedulingReports(['q1']), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(filter).toHaveBeenCalledTimes(10);
    expect(result.current.data).toHaveLength(10);

    filter.mockReset();
    filter.mockResolvedValue({ has_more: true });
    const r2 = renderHook(() => useSchedulingReports(['q1']), { wrapper: wrapper() });
    await waitFor(() => expect(r2.result.current.isSuccess).toBe(true));
    expect(r2.result.current.data).toEqual([]);
    expect(filter).toHaveBeenCalledTimes(1);
  });

  it('does not run with no ids or when disabled', async () => {
    const a = renderHook(() => useSchedulingReports([]), { wrapper: wrapper() });
    const b = renderHook(() => useSchedulingReports(['q1'], { enabled: false }), { wrapper: wrapper() });
    const c = renderHook(() => useSchedulingReports(), { wrapper: wrapper() });
    await new Promise(r => setTimeout(r, 20));
    expect(a.result.current.fetchStatus).toBe('idle');
    expect(b.result.current.fetchStatus).toBe('idle');
    expect(c.result.current.fetchStatus).toBe('idle');
    expect(filter).not.toHaveBeenCalled();
  });
});
