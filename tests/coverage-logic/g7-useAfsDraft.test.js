// @vitest-environment jsdom
/**
 * Module covered: src/lib/useAfsDraft.js (AFS configurator autosaved draft).
 * Findings: none.
 * Plain English: the configurator's unfinished edits are saved to the user's own
 * draft record 1.2 s after the last change (create once, then update the same
 * record), restored only when the draft belongs to the same add-on, cleared on
 * request, and a save failure shows "error". A brand-new quote has no draft.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';

const D = vi.hoisted(() => ({ filter: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() }));
vi.mock('@/api/base44Client', () => ({ base44: { entities: { AfsConfiguratorDraft: D } } }));
import { useAfsDraft } from '@/lib/useAfsDraft';

afterEach(() => { cleanup(); vi.useRealTimers(); });
beforeEach(() => Object.values(D).forEach((f) => f.mockReset()));
const tick = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

describe('useAfsDraft — loading', () => {
  it('restores the draft for the same add-on (update mode)', async () => {
    const state = { rows: [{ material: 'Vanity', qty: 1 }], addonId: 'add-1' };
    D.filter.mockResolvedValue([{ id: 'd1', draft_state: JSON.stringify(state) }]);
    const { result } = renderHook(() => useAfsDraft('q1', 'add-1'));
    await tick();
    expect(D.filter).toHaveBeenCalledWith({ parent_quote_id: 'q1' });
    expect(result.current.loadedDraft).toEqual(state);
  });

  it('a draft for a different add-on (or for "new" while editing one) is not restored', async () => {
    D.filter.mockResolvedValue([{ id: 'd1', draft_state: JSON.stringify({ addonId: null, rows: [] }) }]);
    const { result } = renderHook(() => useAfsDraft('q1', 'add-9'));
    await tick();
    expect(result.current.loadedDraft).toBeNull();
  });

  it('corrupt JSON, no record, or a failed read are all non-fatal', async () => {
    D.filter.mockResolvedValueOnce([{ id: 'd1', draft_state: '{not json' }]);
    const a = renderHook(() => useAfsDraft('q1'));
    await tick();
    expect(a.result.current.loadedDraft).toBeNull();
    D.filter.mockResolvedValueOnce([]);
    const b = renderHook(() => useAfsDraft('q2'));
    await tick();
    expect(b.result.current.loadedDraft).toBeNull();
    D.filter.mockImplementationOnce(() => Promise.reject(new Error('403')));
    const c = renderHook(() => useAfsDraft('q3'));
    await tick();
    expect(c.result.current.status).toBe('idle');
  });

  it('a new quote ("new" or empty) never reads or saves a draft', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useAfsDraft('new'));
    act(() => result.current.saveState({ rows: [] }));
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(D.filter).not.toHaveBeenCalled();
    expect(D.create).not.toHaveBeenCalled();
    expect(result.current.status).toBe('idle');
  });
});

describe('useAfsDraft — saving', () => {
  it('debounces 1200 ms, creates once, then updates the same record', async () => {
    vi.useFakeTimers();
    D.filter.mockResolvedValue([]);
    D.create.mockResolvedValue({ id: 'd-new' });
    D.update.mockResolvedValue({ id: 'd-new' });
    const { result } = renderHook(() => useAfsDraft('q1', 'add-1'));
    await tick();
    act(() => result.current.saveState({ rows: [1] }));
    expect(result.current.status).toBe('saving');
    await act(async () => { await vi.advanceTimersByTimeAsync(600); });
    act(() => result.current.saveState({ rows: [1, 2] }));
    await act(async () => { await vi.advanceTimersByTimeAsync(1199); });
    expect(D.create).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(D.create).toHaveBeenCalledTimes(1);
    expect(D.create).toHaveBeenCalledWith({
      parent_quote_id: 'q1', addon_id: 'add-1', draft_state: JSON.stringify({ rows: [1, 2], addonId: 'add-1' }),
    });
    expect(result.current.status).toBe('saved');
    act(() => result.current.saveState({ rows: [3] }));
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    expect(D.update).toHaveBeenCalledWith('d-new', expect.objectContaining({ draft_state: JSON.stringify({ rows: [3], addonId: 'add-1' }) }));
    expect(D.create).toHaveBeenCalledTimes(1);
  });

  it('skipNextSave swallows exactly one save call (the restored state)', async () => {
    vi.useFakeTimers();
    D.filter.mockResolvedValue([]);
    D.create.mockResolvedValue({ id: 'd1' });
    const { result } = renderHook(() => useAfsDraft('q1'));
    act(() => result.current.skipNextSave());
    act(() => result.current.saveState({ rows: ['restored'] }));
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(D.create).not.toHaveBeenCalled();
    act(() => result.current.saveState({ rows: ['edit'] }));
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    expect(D.create).toHaveBeenCalledTimes(1);
    expect(JSON.parse(D.create.mock.calls[0][0].draft_state)).toEqual({ rows: ['edit'], addonId: null });
  });

  it('a failed save shows "error"', async () => {
    vi.useFakeTimers();
    D.filter.mockResolvedValue([]);
    D.create.mockImplementation(() => Promise.reject(new Error('quota')));
    const { result } = renderHook(() => useAfsDraft('q1'));
    act(() => result.current.saveState({}));
    await act(async () => { await vi.advanceTimersByTimeAsync(1200); });
    expect(result.current.status).toBe('error');
  });

  it('unmount cancels a pending save', async () => {
    vi.useFakeTimers();
    D.filter.mockResolvedValue([]);
    const { result, unmount } = renderHook(() => useAfsDraft('q1'));
    act(() => result.current.saveState({}));
    unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(D.create).not.toHaveBeenCalled();
  });
});

describe('useAfsDraft — clearDraft', () => {
  it('deletes the loaded record and forgets it (next save creates a fresh one)', async () => {
    D.filter.mockResolvedValue([{ id: 'd1', draft_state: JSON.stringify({ addonId: null }) }]);
    const { result } = renderHook(() => useAfsDraft('q1'));
    await tick();
    expect(result.current.loadedDraft).toEqual({ addonId: null });
    await act(async () => { await result.current.clearDraft(); });
    expect(D.delete).toHaveBeenCalledWith('d1');
    expect(result.current.loadedDraft).toBeNull();
    await act(async () => { await result.current.clearDraft(); });
    expect(D.delete).toHaveBeenCalledTimes(1);
  });

  it('a failed delete still clears local state', async () => {
    D.filter.mockResolvedValue([{ id: 'd1', draft_state: JSON.stringify({ addonId: null }) }]);
    D.delete.mockImplementation(() => Promise.reject(new Error('gone')));
    const { result } = renderHook(() => useAfsDraft('q1'));
    await tick();
    await act(async () => { await result.current.clearDraft(); });
    expect(result.current.loadedDraft).toBeNull();
  });
});
