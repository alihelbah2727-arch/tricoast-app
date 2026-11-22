// @vitest-environment jsdom
/**
 * Module covered: src/hooks/useRenovationCatalog.js (real lib/renovationCompat,
 * lib/catalogMatching, lib/quoteSections).
 * Findings: none.
 * Plain English: a quote line whose catalog service exists only under another
 * renovation type is flagged and the save is blocked until the user removes it
 * or acknowledges it. Each line is judged by its own section's renovation type.
 * AFS add-ons, add-on/merged quotes and sold quotes are exempt. Adding from the
 * catalog appends new lines (never a duplicate of a line the section already
 * has) and bumps the quantity (and total) of lines picked again.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { renderHook, waitFor, act, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const filter = vi.fn();
vi.mock('@/api/base44Client', () => ({ base44: { entities: { Services: { filter: (...a) => filter(...a) } } } }));
import useRenovationCatalog from '@/hooks/useRenovationCatalog';

afterEach(cleanup);
beforeEach(() => filter.mockReset());
const wrapper = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }) => React.createElement(QueryClientProvider, { client: qc }, children);
};

const catalog = [
  { id: 'c1', service_number: '100', renovation_type: '3PC Bathroom' },
  { id: 'c2', service_number: '200', renovation_type: 'Full Kitchen Renovation' },
  { id: 'c3', service_number: '300', renovation_type: '4 Piece Bathroom' },
  { id: 'c4', service_number: '400', renovation_type: 'All' },
];

function mount(props) {
  filter.mockResolvedValue({ items: catalog });
  let items = props.serviceItems;
  const setServiceItems = vi.fn((fn) => { items = typeof fn === 'function' ? fn(items) : fn; });
  const hook = renderHook((p) => useRenovationCatalog({ setServiceItems, ...p }), { wrapper: wrapper(), initialProps: props });
  return { ...hook, setServiceItems, items: () => items };
}

const quote = { renovation_type: '3PC Bathroom' };
const sections = [{ section_id: 'default', renovation_type: '' }, { section_id: 'sec-2', renovation_type: '4 Piece Bathroom' }];

describe('useRenovationCatalog — incompatible lines', () => {
  it('flags a kitchen service on a bathroom quote, not lines valid for their own section', async () => {
    const serviceItems = [
      { _key: 'k1', service_number: '100' },
      { _key: 'k2', service_number: ' 200 ' },
      { _key: 'k3', service_number: '300', section_id: 'sec-2' },
      { _key: 'k4', service_number: '400' },
      { _key: 'k5', service_number: '999' }, // not in catalog -> never flagged
      { _key: 'k6' },
    ];
    const { result } = mount({ serviceItems, quote, sections });
    await waitFor(() => expect(result.current.incompatibleLines.length).toBe(1));
    expect(result.current.incompatibleLines[0]._key).toBe('k2');
    const [where, opts] = filter.mock.calls[0];
    expect(where.service_number.$in).toEqual(['100', '200', '300', '400', '999']);
    expect(opts).toEqual({ limit: 30, fields: ['id', 'service_number', 'renovation_type'] });
    expect(result.current.incompatBlockMessage).toBe('1 service line does not match the 3PC Bathroom renovation type. Review them in Service Items.');
    expect(result.current.bannerProps.groups).toEqual([{ renovationType: '3PC Bathroom', lines: [serviceItems[1]] }]);
  });

  it('plural message, acknowledge clears the block, and changing the renovation type re-opens it', async () => {
    const serviceItems = [{ _key: 'a', service_number: '200' }, { _key: 'b', service_number: '200' }];
    const { result, rerender } = mount({ serviceItems, quote, sections: [{ section_id: 'default' }] });
    await waitFor(() => expect(result.current.incompatBlockMessage).toMatch(/^2 service lines do not match the 3PC Bathroom/));
    act(() => result.current.acknowledge());
    expect(result.current.incompatBlockMessage).toBe('');
    expect(result.current.acknowledged).toBe(true);
    rerender({ serviceItems, quote: { renovation_type: '4 Piece Bathroom' }, sections: [{ section_id: 'default' }] });
    await waitFor(() => expect(result.current.acknowledged).toBe(false));
  });

  it.each([
    ['AFS add-on', { renovation_type: 'AFS Add-on' }, false],
    ['child add-on quote', { renovation_type: '3PC Bathroom', parent_quote_id: 'p1' }, false],
    ['merged quote', { renovation_type: '3PC Bathroom', merged_from_quote_ids: ['q1'] }, false],
    ['sold quote', { renovation_type: '3PC Bathroom' }, true],
  ])('%s is exempt (no read, nothing flagged)', async (_l, q, isSold) => {
    const { result } = mount({ serviceItems: [{ service_number: '200' }], quote: q, isSold, sections: [{ section_id: 'default' }] });
    await act(async () => {});
    expect(filter).not.toHaveBeenCalled();
    expect(result.current.incompatibleLines).toEqual([]);
  });

  it('removeIncompatible drops the given lines by _key/id and re-opens acknowledgement', async () => {
    const serviceItems = [{ _key: 'a', service_number: '200' }, { id: 'b', service_number: '100' }, { _key: 'c', service_number: '200' }];
    const h = mount({ serviceItems, quote, sections: [{ section_id: 'default' }] });
    await waitFor(() => expect(h.result.current.incompatibleLines.length).toBe(2));
    act(() => h.result.current.acknowledge());
    act(() => h.result.current.bannerProps.onRemove());
    expect(h.items().map((l) => l._key ?? l.id)).toEqual(['b']);
    expect(h.result.current.acknowledged).toBe(false);
    act(() => h.result.current.removeIncompatible([]));
    expect(h.setServiceItems).toHaveBeenCalledTimes(1);
    act(() => h.result.current.bannerProps.onAcknowledge());
    expect(h.result.current.acknowledged).toBe(true);
  });
});

describe('useRenovationCatalog — addFromCatalog', () => {
  it('bumps quantity and total of picked-again lines; appends only lines the quote lacks', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1700000000000);
    const serviceItems = [
      { _key: 'x', service_number: '100', quantity: 2, unit_price: 125.5, total_price: 251 },
      { id: 'y', service_number: '500', section_id: 'sec-2', quantity: 1, unit_price: 10 },
    ];
    const h = mount({ serviceItems, quote, sections, isSold: true });
    act(() => h.result.current.addFromCatalog({
      increments: [{ key: 'x', quantity: 3 }],
      newLines: [
        { service_number: '100', line_item_name: 'Dup in default' }, // already in default -> dropped
        // No section_id on the batch -> de-duplicated against the WHOLE quote, so
        // a service carried by sec-2 is not added again.
        { service_number: '500', line_item_name: 'Same svc, other section' },
        { service_number: '600', line_item_name: 'Brand new' },
        { service_number: '600', line_item_name: 'Brand new twice' }, // duplicate within the batch
      ],
    }));
    const out = h.items();
    expect(out[0]).toMatchObject({ _key: 'x', quantity: 5, total_price: 627.5 });
    expect(out.slice(2).map((l) => [l.line_item_name, l._key])).toEqual([
      ['Brand new', 'catalog-1700000000000-0'],
    ]);
    vi.restoreAllMocks();
  });

  it('new lines aimed at a section are de-duplicated against THAT section only', () => {
    const serviceItems = [{ id: 'y', service_number: '500', section_id: 'sec-2' }, { _key: 'd', service_number: '700' }];
    const h = mount({ serviceItems, quote, sections, isSold: true });
    act(() => h.result.current.addFromCatalog({ newLines: [
      { service_number: '500', section_id: 'sec-2' },
      { service_number: '700', section_id: 'sec-2' },
    ] }));
    expect(h.items().map((l) => l.service_number)).toEqual(['500', '700', '700']);
  });

  it('nothing to add -> setter not called', () => {
    const h = mount({ serviceItems: [], quote, sections, isSold: true });
    act(() => h.result.current.addFromCatalog());
    act(() => h.result.current.addFromCatalog({ newLines: [], increments: [] }));
    expect(h.setServiceItems).not.toHaveBeenCalled();
  });
});
