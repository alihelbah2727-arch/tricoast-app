// @vitest-environment jsdom
/**
 * Module covered: src/hooks/useQuoteSections.js (real lib/quoteSections, lib/quoteLoad).
 * Findings: none new; relates to the multi-section quote work (D27 area).
 * Plain English: a quote can be split into renovation sections. Each editor only
 * sees and edits its own section's lines; adding / renaming / moving / duplicating
 * / removing a section marks the quote dirty, collapsing does not; the last section
 * can never be removed; switching to another quote starts from that quote's sections.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useState } from 'react';
import { renderHook, act, cleanup } from '@testing-library/react';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('sonner', () => ({ toast }));
import useQuoteSections from '@/hooks/useQuoteSections';

afterEach(cleanup);
beforeEach(() => { toast.success.mockReset(); toast.error.mockReset(); });

function mount(init = {}) {
  const markDirty = vi.fn();
  const hook = renderHook((props) => {
    const [svc, setSvc] = useState(init.services || []);
    const [mat, setMat] = useState(init.materials || []);
    const s = useQuoteSections({
      id: 'q1', isNew: false, quote: { renovation_type: '3PC Bathroom' }, markDirty,
      serviceItems: svc, materialItems: mat, setServiceItems: setSvc, setMaterialItems: setMat,
      ...props,
    });
    return { ...s, svc, mat };
  }, { initialProps: init.props || {} });
  return { ...hook, markDirty };
}

const saved = [
  { id: 'r2', section_id: 'kit', renovation_type: 'Full Kitchen Renovation', name: '', sort_order: 1 },
  { id: 'r1', section_id: 'bath', renovation_type: '3PC Bathroom', name: 'Main Bath', sort_order: 0 },
];
const loaded = { props: { existingQuote: [{ id: 'q1' }], existingSections: saved, existingSectionsReady: true } };

describe('useQuoteSections — loading and labels', () => {
  it('a new quote shows one implicit section labelled by the quote renovation type', () => {
    const { result } = mount({ props: { isNew: true } });
    expect(result.current.sectionList).toHaveLength(1);
    expect(result.current.activeSectionId).toBe('default');
    expect(result.current.labels).toEqual(['3PC Bathroom']);
    expect(result.current.activeLabel).toBe('3PC Bathroom');
    expect(result.current.activeRenoType).toBe('3PC Bathroom');
  });

  it('loads saved sections in sort order, first one active; does not load before the sections read is ready', () => {
    const notReady = mount({ props: { existingQuote: [{ id: 'q1' }], existingSections: saved, existingSectionsReady: false } });
    expect(notReady.result.current.sectionList.map((s) => s.section_id)).toEqual(['default']);
    const { result } = mount(loaded);
    expect(result.current.sectionList.map((s) => s.section_id)).toEqual(['bath', 'kit']);
    expect(result.current.labels).toEqual(['Main Bath', 'Full Kitchen Renovation']);
    expect(result.current.activeSectionId).toBe('bath');
  });

  it('an empty quote read ([]) is not a quote -> nothing loaded', () => {
    const { result } = mount({ props: { existingQuote: [], existingSections: saved, existingSectionsReady: true } });
    expect(result.current.sectionList.map((s) => s.section_id)).toEqual(['default']);
  });

  it('switching to another quote id resets to the default section', () => {
    const h = mount(loaded);
    act(() => h.result.current.setActiveId('kit'));
    h.rerender({ ...loaded.props, id: 'q2', existingQuote: undefined });
    expect(h.result.current.activeSectionId).toBe('default');
  });
});

describe('useQuoteSections — scoped editing', () => {
  const services = [
    { id: 's1', section_id: 'bath', line_item_name: 'Tub' },
    { id: 's2', section_id: 'kit', line_item_name: 'Cabinets' },
    { id: 's3', section_id: 'bath', line_item_name: 'Tile' },
  ];

  it('the editor sees only the active section; its edits never touch another section', () => {
    const h = mount({ ...loaded, services });
    expect(h.result.current.sectionServices.map((s) => s.id)).toEqual(['s1', 's3']);
    act(() => h.result.current.setSectionServices((rows) => [...rows.filter((r) => r.id !== 's1'), { line_item_name: 'Vanity' }]));
    expect(h.result.current.svc.map((s) => s.line_item_name)).toEqual(['Tile', 'Vanity', 'Cabinets']);
    expect(h.result.current.svc[1]).toMatchObject({ section_id: 'bath', section_name: 'Main Bath' });
    act(() => h.result.current.setActiveId('kit'));
    expect(h.result.current.sectionServices.map((s) => s.id)).toEqual(['s2']);
    act(() => h.result.current.setSectionMaterials([{ material: 'Quartz' }]));
    expect(h.result.current.mat).toEqual([{ material: 'Quartz', section_id: 'kit', section_name: 'Full Kitchen Renovation' }]);
  });

  it('unsectioned legacy lines add the default section so they stay reachable', () => {
    const { result } = mount({ ...loaded, services: [{ id: 'legacy', line_item_name: 'Old line' }] });
    expect(result.current.sectionList.map((s) => s.section_id)).toEqual(['bath', 'kit', 'default']);
    // Quirk (lib/quoteSections.js sectionLabels): the "#n" suffix counts NAMED
    // sections of the same type too, so the only unnamed 3PC section reads "#1".
    expect(result.current.labels[2]).toBe('3PC Bathroom #1');
  });
});

describe('useQuoteSections — section actions', () => {
  it('addSection appends, activates it and marks dirty; rename and move mark dirty too', () => {
    const h = mount(loaded);
    act(() => h.result.current.addSection({ renovation_type: '3PC Bathroom', name: '' }));
    const list = h.result.current.sectionList;
    expect(list).toHaveLength(3);
    expect(h.result.current.activeSectionId).toBe(list[2].section_id);
    // Same quirk: "Main Bath" is also a 3PC Bathroom, so the new unnamed one reads "#1".
    expect(h.result.current.labels).toEqual(['Main Bath', 'Full Kitchen Renovation', '3PC Bathroom #1']);
    act(() => h.result.current.renameSection({ section_id: 'kit', name: 'Kitchen' }));
    expect(h.result.current.labels[1]).toBe('Kitchen');
    act(() => h.result.current.moveSectionTo('kit', -1));
    expect(h.result.current.sectionList.map((s) => [s.section_id, s.sort_order])).toEqual([['kit', 0], ['bath', 1], [list[2].section_id, 2]]);
    expect(h.markDirty).toHaveBeenCalledTimes(3);
  });

  it('collapsing is a view preference: does not mark dirty, and works on the implicit section', () => {
    const h = mount({ props: { isNew: true } });
    act(() => h.result.current.toggleSection({ section_id: 'default', is_collapsed: false }));
    expect(h.result.current.sectionList[0].is_collapsed).toBe(true);
    expect(h.markDirty).not.toHaveBeenCalled();
  });

  it('duplicateSection copies the lines under a new identity (ids dropped), inserts after the original', () => {
    const services = [{ id: 's1', section_id: 'bath', line_item_name: 'Tub', created_by: 'x', client_row_id: 'c1' }];
    const materials = [{ id: 'm1', section_id: 'bath', material: 'Tile' }, { id: 'm2', section_id: 'kit', material: 'Quartz' }];
    const h = mount({ ...loaded, services, materials });
    act(() => h.result.current.duplicateSection(h.result.current.sectionList[0]));
    const list = h.result.current.sectionList;
    expect(list.map((s) => s.name)).toEqual(['Main Bath', 'Main Bath copy', '']);
    const newId = list[1].section_id;
    expect(h.result.current.activeSectionId).toBe(newId);
    const dupSvc = h.result.current.svc.find((s) => s.section_id === newId);
    expect(dupSvc).toMatchObject({ line_item_name: 'Tub', section_name: 'Main Bath copy' });
    expect(dupSvc.id).toBeUndefined();
    expect(dupSvc.client_row_id).toBeUndefined();
    expect(h.result.current.mat.filter((m) => m.section_id === newId).map((m) => m.material)).toEqual(['Tile']);
    expect(toast.success).toHaveBeenCalledWith('Section duplicated with 2 lines');
  });

  it('duplicating an empty unnamed section says "Section duplicated" and leaves lines alone', () => {
    const h = mount(loaded);
    act(() => h.result.current.duplicateSection({ section_id: 'kit', renovation_type: 'Full Kitchen Renovation', name: '  ' }));
    expect(toast.success).toHaveBeenCalledWith('Section duplicated');
    expect(h.result.current.svc).toEqual([]);
  });

  it('one line duplicated -> singular toast', () => {
    const h = mount({ ...loaded, services: [{ id: 's1', section_id: 'bath' }] });
    act(() => h.result.current.duplicateSection(h.result.current.sectionList[0]));
    expect(toast.success).toHaveBeenCalledWith('Section duplicated with 1 line');
  });

  it('removeSection deletes the section and its lines; the active one moves to the first remaining', () => {
    const services = [{ id: 's1', section_id: 'bath' }, { id: 's2', section_id: 'kit' }];
    const h = mount({ ...loaded, services });
    act(() => h.result.current.removeSection({ section_id: 'bath' }));
    expect(h.result.current.sectionList.map((s) => s.section_id)).toEqual(['kit']);
    expect(h.result.current.svc.map((s) => s.id)).toEqual(['s2']);
    expect(h.result.current.activeSectionId).toBe('kit');
    expect(h.markDirty).toHaveBeenCalledTimes(1);
  });

  it('the last section can never be removed (error toast, nothing changes)', () => {
    const h = mount({ services: [{ id: 's1' }], props: { isNew: true } });
    act(() => h.result.current.removeSection({ section_id: 'default' }));
    expect(toast.error).toHaveBeenCalledWith('A quote keeps at least one renovation section. Remove its lines instead.');
    expect(h.result.current.svc).toHaveLength(1);
    expect(h.markDirty).not.toHaveBeenCalled();
  });

  it('add-dialog visibility is plain state', () => {
    const h = mount();
    expect(h.result.current.showAddDialog).toBe(false);
    act(() => h.result.current.setShowAddDialog(true));
    expect(h.result.current.showAddDialog).toBe(true);
  });
});
