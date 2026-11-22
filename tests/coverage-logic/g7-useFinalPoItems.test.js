// @vitest-environment jsdom
/**
 * Modules covered: src/lib/useFinalPoItems.js (real lib/afsInlineChanges.buildAfsChangeMap
 * re-export), src/lib/useMaterialCatalog.js.
 * Findings: none from the review. Doc-vs-code note on useMaterialCatalog
 * (CURRENT BEHAVIOUR block): the header says "the signed-in user's own row
 * wins, then the core (general) row", but rank() scores a core row +10 and the
 * user's own row only +6, so a core row beats the user's own saved row.
 *
 * Plain English:
 * - The final PO list = every original contract material (flagged "changed" when
 *   an AFS touched it), every AFS-added material (unit price = amount / qty), and
 *   AFS-removed materials that no longer exist anywhere (shown struck through).
 *   Removed lines missing from both PO tables are returned as "do not order".
 * - The Finished-material dropdown shows one entry per material name; Tile Install
 *   quotes see only Tile Install rows and every other quote never sees them.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { renderHook, waitFor, act, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const filter = vi.fn();
const auth = vi.hoisted(() => ({ user: { id: 'rep-1' } }));
vi.mock('@/api/base44Client', () => ({ base44: { entities: { Material: { filter: (...a) => filter(...a) } } } }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => auth }));
import { useFinalPoItems, buildAfsChangeMap } from '@/lib/useFinalPoItems';
import { buildAfsChangeMap as original } from '@/lib/afsInlineChanges';
import { useMaterialCatalog } from '@/lib/useMaterialCatalog';

afterEach(cleanup);
beforeEach(() => { filter.mockReset(); auth.user = { id: 'rep-1' }; });

describe('useFinalPoItems', () => {
  const materials = [
    { id: 'm1', material: 'Vanity 30in', sku: '111', quantity: 1, unit_price: 499 },
    { id: 'm2', material: 'Grout' }, // missing qty/price -> 1 / 0
  ];
  const change = { changes: [{ key: 'sku' }] };
  const afsChangeMap = new Map([['m1', change]]);
  const afsChangeRows = [
    { id: 'r1', type: 'added', material: 'Grab bar', sku: '222', qty: 3, amount: 89.97, newPrice: 25 },
    { id: 'r2', type: 'added', material: '', qty: 0, amount: 10, newPrice: 12.5 },
    { id: 'r3', type: 'removed', material: 'Faucet', qty: 2, newPrice: 0 },
    { id: 'r4', type: 'removed', material: ' grout ', qty: 1 }, // still on the contract -> not repeated
    { id: 'r5', type: 'adjusted', material: 'Vanity 30in' },
  ];

  it('builds original + added + removed rows with the right prices and statuses', () => {
    const { result } = renderHook(() => useFinalPoItems({ materials, afsChangeRows, afsChangeMap, sendableMaterials: [], alreadySentMaterials: [] }));
    expect(result.current.finalItems).toEqual([
      { id: 'm1', material: 'Vanity 30in', sku: '111', quantity: 1, unit_price: 499, status: 'changed', change },
      { id: 'm2', material: 'Grout', sku: '', quantity: 1, unit_price: 0, status: 'original', change: null },
      { id: 'afs:r1', material: 'Grab bar', sku: '222', quantity: 3, unit_price: 29.99, status: 'added' },
      { id: 'afs:r2', material: '—', sku: '', quantity: 1, unit_price: 12.5, status: 'added' },
      { id: 'afs-removed:r3', material: 'Faucet', sku: '', quantity: 2, unit_price: 0, status: 'removed' },
    ]);
  });

  it('removed lines not in either PO table are the "do not order" list', () => {
    const { result } = renderHook(() => useFinalPoItems({
      materials, afsChangeRows, afsChangeMap,
      sendableMaterials: [{ material: 'FAUCET' }], alreadySentMaterials: [{ material: 'Other' }],
    }));
    expect(result.current.removedTableRows.map((r) => r.id)).toEqual(['r4']);
  });

  it('null inputs are tolerated', () => {
    const { result } = renderHook(() => useFinalPoItems({}));
    expect(result.current).toEqual({ finalItems: [], removedTableRows: [] });
  });

  it('re-exports buildAfsChangeMap unchanged', () => {
    expect(buildAfsChangeMap).toBe(original);
  });
});

describe('useMaterialCatalog', () => {
  const wrapper = () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return ({ children }) => React.createElement(QueryClientProvider, { client: qc }, children);
  };
  const rows = [
    { id: '1', name: 'Quartz  Countertop', material_type: 'Finished', sku: 'Q1' },
    { id: '2', name: 'quartz countertop', material_type: 'Finished', sku: 'Q1', store: 'HD', category: 'Counter', description: 'd', unit_price: 55 },
    { id: '3', name: 'Backsplash tile', material_type: 'Finished', renovation_type: 'Tile Install' },
    { id: '4', name: 'Anchor', material_type: 'Rough' },
    { id: '5', name: '  ', material_type: 'Finished' },
    { id: '6', name: 'Anchor', material_type: 'Finished' },
  ];

  it('one entry per normalised name (most complete wins), sorted, Tile Install rows hidden', async () => {
    filter.mockResolvedValue(rows);
    const { result } = renderHook(() => useMaterialCatalog('3PC Bathroom'), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.length).toBe(2));
    expect(filter).toHaveBeenCalledWith({ material_type: 'Finished' });
    expect(result.current.map((m) => m.id)).toEqual(['6', '2']);
  });

  it('a Tile Install quote sees only Tile Install rows', async () => {
    filter.mockResolvedValue(rows);
    const { result } = renderHook(() => useMaterialCatalog('Tile Install'), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.length).toBe(1));
    expect(result.current[0].id).toBe('3');
  });

  it('not signed in -> no read, empty list', async () => {
    auth.user = null;
    const { result } = renderHook(() => useMaterialCatalog(), { wrapper: wrapper() });
    await act(async () => {});
    expect(filter).not.toHaveBeenCalled();
    expect(result.current).toEqual([]);
  });

  describe('CURRENT BEHAVIOUR — pending owner decision: whose saved material wins the dropdown entry', () => {
    it('the user\'s own sparse row beats another rep\'s sparse row (+6)', async () => {
      filter.mockResolvedValue([
        { id: 'other', name: 'Vanity', material_type: 'Finished', created_by_id: 'rep-2' },
        { id: 'mine', name: 'Vanity', material_type: 'Finished', created_by_id: 'rep-1' },
      ]);
      const { result } = renderHook(() => useMaterialCatalog(), { wrapper: wrapper() });
      await waitFor(() => expect(result.current.length).toBe(1));
      expect(result.current[0].id).toBe('mine');
    });

    it('a core (is_general) row outranks the user own row (12 vs 9 points)', async () => {
      filter.mockResolvedValue([
        { id: 'core', name: 'Vanity', material_type: 'Finished', is_general: true, unit_price: 100 }, // 10 + 2 = 12
        { id: 'mine', name: 'Vanity', material_type: 'Finished', created_by_id: 'rep-1', sku: 'S', unit_price: 120 }, // 6 + 1 + 2 = 9
      ]);
      const { result } = renderHook(() => useMaterialCatalog(), { wrapper: wrapper() });
      await waitFor(() => expect(result.current.length).toBe(1));
      // Header comment says the user's own row should win; today the core row does.
      expect(result.current[0].id).toBe('core');
    });
  });
});
