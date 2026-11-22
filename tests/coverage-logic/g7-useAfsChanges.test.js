// @vitest-environment jsdom
/**
 * Module covered: src/lib/useAfsChanges.js (Material Order page AFS change rows).
 * Findings: none new.
 * Plain English: for a sold job, every live AFS add-on's "AFS Adjustment" service
 * lines are joined to the add-on's archived material rows (by name + SKU, then by
 * name, preferring the row whose price matches the approved price). Each change
 * row carries its type (added / removed / adjusted), quantity, original price
 * (retail, else allowance; for an unmatched removal the credited amount),
 * new price, the sold-contract originals and whether its PO was sent. Rows are
 * ordered oldest add-on first so the newest change wins downstream.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { renderHook, waitFor, act, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const E = vi.hoisted(() => ({ Quote: { filter: vi.fn() }, ServiceLineItem: { filter: vi.fn() }, MaterialLineItem: { filter: vi.fn() } }));
vi.mock('@/api/base44Client', () => ({ base44: { entities: E } }));
import { useAfsChanges } from '@/lib/useAfsChanges';

afterEach(cleanup);
beforeEach(() => Object.values(E).forEach((e) => e.filter.mockReset()));
const wrapper = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }) => React.createElement(QueryClientProvider, { client: qc }, children);
};

const children = [
  { id: 'a1', quote_number: 'Q-100-A2', renovation_type: 'AFS Add-on', created_date: '2026-03-02T10:00:00Z' },
  { id: 'a0', quote_number: 'Q-100-A1', renovation_type: 'AFS Add-on', created_date: '2026-01-15T10:00:00Z' },
  { id: 'gone', renovation_type: 'AFS Add-on', is_deleted: true },
  { id: 'plain', renovation_type: '3PC Bathroom' },
];
const services = {
  a1: [
    { id: 's1', category: 'AFS Adjustment', line_item_name: 'Added after signing — Vanity 36in', description: 'Added after signing — Vanity || SKU: 1001234 (HD)', total_price: 1899 },
    { id: 's2', category: 'AFS Adjustment', line_item_name: 'Removed after signing — Faucet', total_price: -150 },
    { id: 'sx', category: 'Labour', line_item_name: 'Not an AFS line' },
  ],
  a0: [
    { id: 's3', category: 'AFS Adjustment', line_item_name: 'Charge — Grout', description: 'Charge — Grout || Extra grout', unit_price: 45.25 },
    { id: 's4', category: 'AFS Adjustment', line_item_name: 'Adjusted — Tile', approved_unit_price: 4.5, total_price: 90 },
    { id: 's5', category: 'AFS Adjustment', line_item_name: 'Adjusted — Trim', total_price: 30 },
  ],
};
const materials = {
  a1: [
    { id: 'm1', source: 'AFS Archive', material: 'Vanity 36in', sku: '1001234', retail: 899.99, price_per_unit_sold: 949.5, quantity: 2, description: 'New vanity desc', orig_material: 'Vanity 30in', orig_sku: '999', orig_description: 'Old vanity', orig_quantity: 1, po_sent_date: '2026-03-03' },
    { id: 'mx', source: 'Quote', material: 'Faucet' },
  ],
  a0: [
    { id: 'm2', source: 'AFS Archive', material: 'Tile', price_per_unit_sold: 0, retail: 3 },
    { id: 'm3', source: 'AFS Archive', material: 'tile ', price_per_unit_sold: 4.5, retail: 0, total_allowance: 60, quantity: 20 },
    { id: 'm4', source: 'AFS Archive', material: 'Trim', price_per_unit_sold: 0, retail: 0, total_allowance: 0 },
    { id: 'm5', source: 'AFS Archive', material: '' },
  ],
};

function mount(quoteId = 'p1') {
  E.Quote.filter.mockResolvedValue(children);
  E.ServiceLineItem.filter.mockImplementation(async ({ quote_id }) => services[quote_id] || []);
  E.MaterialLineItem.filter.mockImplementation(async ({ quote_id }) => materials[quote_id] || []);
  return renderHook(() => useAfsChanges(quoteId), { wrapper: wrapper() });
}

describe('useAfsChanges', () => {
  it('joins AFS adjustment lines to their archived materials, oldest add-on first', async () => {
    const { result } = mount();
    await waitFor(() => expect(result.current.rows.length).toBe(5));
    expect(E.Quote.filter).toHaveBeenCalledWith({ parent_quote_id: 'p1' });
    expect(result.current.addons.map((a) => a.id)).toEqual(['a1', 'a0']);
    const byId = Object.fromEntries(result.current.rows.map((r) => [r.id, r]));
    expect(result.current.rows.map((r) => r.addonId)).toEqual(['a0', 'a0', 'a0', 'a1', 'a1']);

    expect(byId.s1).toMatchObject({
      type: 'added', material: 'Vanity 36in', sku: '1001234', archiveId: 'm1', addonNumber: 'Q-100-A2',
      qty: 2, original: 899.99, newPrice: 949.5, newUnitPrice: 949.5, amount: 1899,
      description: 'New vanity desc', origMaterial: 'Vanity 30in', origSku: '999', origDescription: 'Old vanity', origQty: 1, archiveSent: true,
    });
    // Unmatched removal: original = the credited amount, no new price.
    expect(byId.s2).toMatchObject({ type: 'removed', material: 'Faucet', archiveId: null, original: 150, newPrice: 0, qty: 1, amount: -150, archiveSent: false, origQty: 0 });
    // Unmatched charge: description prefix stripped, amount from unit price.
    expect(byId.s3).toMatchObject({ type: 'adjusted', material: 'Grout', description: 'Extra grout', amount: 45.25, original: 0 });
    // Two "Tile" archives: the one whose sold price equals the approved 4.50 wins; retail 0 -> allowance 60.
    expect(byId.s4).toMatchObject({ archiveId: 'm3', original: 60, newPrice: 4.5, qty: 20 });
    expect(byId.s5).toMatchObject({ archiveId: 'm4', original: 0, newPrice: 0, qty: 1 });
  });

  it('with several same-name archives and no approved price, the priced one is chosen', async () => {
    services.a0[1] = { ...services.a0[1], approved_unit_price: 0 };
    const { result } = mount();
    await waitFor(() => expect(result.current.rows.length).toBe(5));
    expect(result.current.rows.find((r) => r.id === 's4').archiveId).toBe('m3');
  });

  it('no quote id -> nothing read, empty rows', async () => {
    const { result } = renderHook(() => useAfsChanges(null), { wrapper: wrapper() });
    await act(async () => {});
    expect(E.Quote.filter).not.toHaveBeenCalled();
    expect(result.current).toEqual({ addons: [], rows: [] });
  });

  it('a job with no AFS add-ons reads no line items', async () => {
    E.Quote.filter.mockResolvedValue(null);
    const { result } = renderHook(() => useAfsChanges('p2'), { wrapper: wrapper() });
    await waitFor(() => expect(E.Quote.filter).toHaveBeenCalled());
    await act(async () => {});
    expect(E.ServiceLineItem.filter).not.toHaveBeenCalled();
    expect(result.current.rows).toEqual([]);
  });
});
