// @vitest-environment jsdom
/**
 * Module covered: src/hooks/useCatalogUsage.js (with real lib/catalogMatching).
 * Findings: none.
 * Plain English: each rep's catalog favourites and "recently used" list are
 * pointers (CatalogItemUsage rows, own rows only). The live catalog rows are
 * re-read so prices are current; recent = newest 20 by last_used_at, favourites
 * sorted by name; items not valid for the quote's renovation type drop out.
 * Toggling a favourite flips the stored flag or creates a pointer; recording use
 * bumps use_count on existing pointers and bulk-creates new ones.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { renderHook, waitFor, act, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const U = vi.hoisted(() => ({ filter: vi.fn(), update: vi.fn(), create: vi.fn(), bulkUpdate: vi.fn(), bulkCreate: vi.fn() }));
const S = vi.hoisted(() => ({ filter: vi.fn() }));
vi.mock('@/api/base44Client', () => ({ base44: { entities: { CatalogItemUsage: U, Services: S } } }));
import { useCatalogUsage } from '@/hooks/useCatalogUsage';

afterEach(cleanup);
beforeEach(() => { Object.values(U).forEach((f) => f.mockReset()); S.filter.mockReset(); });
const wrapper = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }) => React.createElement(QueryClientProvider, { client: qc }, children);
};

const usage = [
  { id: 'u1', service_id: 's1', is_favorite: true, last_used_at: '2026-11-01T10:00:00Z', use_count: 2, service_number: '10' },
  { id: 'u2', service_id: 's2', is_favorite: true, last_used_at: '2026-11-20T10:00:00Z', use_count: 5 },
  { id: 'u3', service_id: 's3', is_favorite: false, last_used_at: '2026-11-10T10:00:00Z' },
  { id: 'u4', service_id: null, is_favorite: true }, // dangling pointer ignored
];
const services = {
  s1: { id: 's1', service_number: '10', line_item: 'Zinc trim', renovation_type: '3PC Bathroom', region: 'Ontario' },
  s2: { id: 's2', service_number: '20', line_item: 'Anchor bolts', renovation_type: 'All', region: 'Ontario' },
  s3: { id: 's3', service_number: '30', line_item: 'Kitchen island', renovation_type: 'Full Kitchen Renovation', region: 'Ontario' },
};

function mount(props = {}) {
  U.filter.mockResolvedValue({ items: usage });
  S.filter.mockImplementation(async (where) => ({ items: where.id.$in.map((id) => services[id]).filter(Boolean) }));
  return renderHook(() => useCatalogUsage({ userEmail: 'rep@example.test', renovationType: '3PC Bathroom', region: 'Ontario', ...props }), { wrapper: wrapper() });
}

describe('useCatalogUsage — reading', () => {
  it('reads the user\'s pointers, then live rows; favourites by name, recent by last use', async () => {
    const { result } = mount();
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await waitFor(() => expect(result.current.recent.length).toBe(2));
    expect(U.filter).toHaveBeenCalledWith({ user_email: 'rep@example.test' }, { limit: 500, sort: '-last_used_at' });
    const favCall = S.filter.mock.calls.find((c) => c[0].id.$in.length === 2 && c[0].id.$in.includes('s1') && !c[0].id.$in.includes('s3'));
    expect(favCall[0].renovation_type).toEqual({ $in: ['3PC Bathroom', 'All', '', null] });
    expect(favCall[1].limit).toBe(2);
    expect(result.current.favorites.map((r) => r.line_item)).toEqual(['Anchor bolts', 'Zinc trim']);
    // s2 (Nov 20) before s1 (Nov 1); the kitchen item s3 is filtered out.
    expect(result.current.recent.map((r) => r.id)).toEqual(['s2', 's1']);
    expect(result.current.isFavorite({ id: 's1' })).toBe(true);
    expect(result.current.isFavorite({ id: 's3' })).toBe(false);
    expect(result.current.isFavorite(null)).toBe(false);
    expect(result.current.favoriteKeys.has('n:10')).toBe(true);
  });

  it('no user email -> nothing is read', async () => {
    const { result } = mount({ userEmail: '' });
    await act(async () => {});
    expect(U.filter).not.toHaveBeenCalled();
    expect(result.current.favorites).toEqual([]);
  });

  it('AFS add-on quote (no catalog scope) -> pointers read but live rows not', async () => {
    mount({ renovationType: 'AFS Add-on' });
    await waitFor(() => expect(U.filter).toHaveBeenCalled());
    await act(async () => {});
    expect(S.filter).not.toHaveBeenCalled();
  });
});

describe('useCatalogUsage — writing', () => {
  it('toggleFavorite flips an existing pointer and creates a new one otherwise', async () => {
    const { result } = mount();
    await waitFor(() => expect(result.current.isFavorite({ id: 's1' })).toBe(true));
    await act(async () => { await result.current.toggleFavorite({ id: 's1' }); });
    expect(U.update).toHaveBeenCalledWith('u1', { is_favorite: false });
    await act(async () => { await result.current.toggleFavorite({ id: 'new', service_number: 77, line_item: 'Grab bar', renovation_type: '3PC Bathroom' }); });
    expect(U.create).toHaveBeenCalledWith({
      user_email: 'rep@example.test', service_id: 'new', service_number: '77', line_item: 'Grab bar',
      renovation_type: '3PC Bathroom', is_favorite: true, use_count: 0,
    });
    await act(async () => { await result.current.toggleFavorite({}); });
    expect(U.create).toHaveBeenCalledTimes(1);
  });

  it('recordUsage bumps existing counts and bulk-creates new pointers with the same timestamp', async () => {
    vi.setSystemTime(new Date('2026-11-21T15:30:00Z'));
    const { result } = mount();
    await waitFor(() => expect(result.current.isFavorite({ id: 's1' })).toBe(true));
    await act(async () => { await result.current.recordUsage([{ id: 's1', line_item: 'Zinc trim v2' }, { id: 's3' }, { id: 'n1', service_number: 5 }, null]); });
    expect(U.bulkUpdate).toHaveBeenCalledWith([
      { id: 'u1', last_used_at: '2026-11-21T15:30:00.000Z', use_count: 3, service_number: '10', line_item: 'Zinc trim v2', renovation_type: '' },
      { id: 'u3', last_used_at: '2026-11-21T15:30:00.000Z', use_count: 1, service_number: '', line_item: '', renovation_type: '' },
    ]);
    expect(U.bulkCreate).toHaveBeenCalledWith([
      { user_email: 'rep@example.test', service_id: 'n1', service_number: '5', line_item: '', renovation_type: '', is_favorite: false, last_used_at: '2026-11-21T15:30:00.000Z', use_count: 1 },
    ]);
    vi.useRealTimers();
  });

  it('recordUsage with nothing to record writes nothing', async () => {
    const { result } = mount();
    await waitFor(() => expect(U.filter).toHaveBeenCalled());
    await act(async () => { await result.current.recordUsage([]); });
    expect(U.bulkUpdate).not.toHaveBeenCalled();
    expect(U.bulkCreate).not.toHaveBeenCalled();
  });
});
