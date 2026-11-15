import { describe, it, expect } from 'vitest';
import {
  DEFAULT_SECTION_ID,
  normalizeSections,
  withDefaultSection,
  sectionOf,
  rowsForSection,
  sectionLabels,
  sectionRenoType,
  applyToSection,
  removeSectionRows,
  moveSection,
  prepareSectionSave,
  duplicateSectionRows,
} from '../src/lib/quoteSections.js';

const quote = { renovation_type: '3PC Bathroom' };

const saved = [
  { id: 'r2', section_id: 'sec-b', renovation_type: 'Full Kitchen Renovation', name: 'Kitchen', sort_order: 1 },
  { id: 'r1', section_id: 'sec-a', renovation_type: '3PC Bathroom', name: 'Main Bathroom', sort_order: 0 },
];

describe('normalizeSections', () => {
  it('reads a legacy single-renovation quote as one implicit section', () => {
    const sections = normalizeSections([], quote);
    expect(sections).toHaveLength(1);
    expect(sections[0].section_id).toBe(DEFAULT_SECTION_ID);
    // Empty type = follow the quote's renovation type
    expect(sections[0].renovation_type).toBe('');
    expect(sectionRenoType(sections[0], quote)).toBe('3PC Bathroom');
  });

  it('keeps saved sections in their sort order', () => {
    const sections = normalizeSections(saved, quote);
    expect(sections.map((s) => s.section_id)).toEqual(['sec-a', 'sec-b']);
    expect(sections.map((s) => s.sort_order)).toEqual([0, 1]);
    expect(sections[0].record_id).toBe('r1');
  });

  it('ignores duplicate saved rows for the same section id', () => {
    const sections = normalizeSections([...saved, { ...saved[0], id: 'r3' }], quote);
    expect(sections).toHaveLength(2);
  });
});

describe('withDefaultSection', () => {
  it('adds the default section when lines belong to no saved section', () => {
    const list = withDefaultSection(normalizeSections(saved, quote), [{ id: 'l1', line_item_name: 'Demo' }]);
    expect(list.map((s) => s.section_id)).toEqual(['sec-a', 'sec-b', DEFAULT_SECTION_ID]);
  });

  it('does not add it when every line is already sectioned', () => {
    const list = withDefaultSection(normalizeSections(saved, quote), [{ section_id: 'sec-a' }]);
    expect(list).toHaveLength(2);
  });
});

describe('section membership', () => {
  const lines = [
    { id: '1', section_id: 'sec-a', line_item_name: 'A1' },
    { id: '2', section_id: 'sec-b', line_item_name: 'B1' },
    { id: '3', line_item_name: 'legacy' },
  ];

  it('treats unsectioned lines as the default section', () => {
    expect(sectionOf(lines[2])).toBe(DEFAULT_SECTION_ID);
    expect(rowsForSection(lines, DEFAULT_SECTION_ID)).toHaveLength(1);
  });

  it('returns only the requested section', () => {
    expect(rowsForSection(lines, 'sec-a').map((r) => r.id)).toEqual(['1']);
    expect(rowsForSection(lines, 'sec-b').map((r) => r.id)).toEqual(['2']);
  });
});

describe('sectionLabels', () => {
  it('uses the name, else the type, and suffixes repeated types', () => {
    const labels = sectionLabels([
      { section_id: '1', renovation_type: '3PC Bathroom', name: 'Main Bathroom' },
      { section_id: '2', renovation_type: '3PC Bathroom', name: '' },
      { section_id: '3', renovation_type: '3PC Bathroom', name: '' },
      { section_id: '4', renovation_type: 'Full Kitchen Renovation', name: '' },
    ]);
    expect(labels).toEqual(['Main Bathroom', '3PC Bathroom #1', '3PC Bathroom #2', 'Full Kitchen Renovation']);
  });
});

describe('applyToSection', () => {
  const rows = [
    { id: 'a1', section_id: 'sec-a', line_item_name: 'A1' },
    { id: 'b1', section_id: 'sec-b', line_item_name: 'B1' },
    { id: 'a2', section_id: 'sec-a', line_item_name: 'A2' },
  ];

  it('adds a row to one section and stamps its identity', () => {
    const next = applyToSection(rows, 'sec-a', (mine) => [...mine, { _key: 'new', line_item_name: 'A3' }], 'Main Bathroom');
    // The added row joins the END of its own section block; the other section
    // keeps its position and order.
    expect(next.map((r) => r.line_item_name)).toEqual(['A1', 'A2', 'A3', 'B1']);
    const added = next.find((r) => r.line_item_name === 'A3');
    expect(added.section_id).toBe('sec-a');
    expect(added.section_name).toBe('Main Bathroom');
  });

  it('never touches the other section', () => {
    const next = applyToSection(rows, 'sec-a', (mine) => mine.filter((r) => r.id !== 'a1'));
    expect(next.filter((r) => r.section_id === 'sec-b')).toEqual([rows[1]]);
    expect(next.map((r) => r.id)).toEqual(['a2', 'b1']);
  });

  it('edits a row in place without duplicating it', () => {
    const next = applyToSection(rows, 'sec-a', (mine) => mine.map((r) => (r.id === 'a1' ? { ...r, quantity: 3 } : r)));
    expect(next).toHaveLength(3);
    expect(next.find((r) => r.id === 'a1').quantity).toBe(3);
  });

  it('appends a section that has no rows yet', () => {
    const next = applyToSection(rows, 'sec-new', () => [{ _key: 'x', line_item_name: 'New' }]);
    expect(next).toHaveLength(4);
    expect(next[3].section_id).toBe('sec-new');
  });
});

describe('removeSectionRows', () => {
  it('drops only that section', () => {
    const rows = [{ section_id: 'a' }, { section_id: 'b' }, {}];
    expect(removeSectionRows(rows, 'a')).toHaveLength(2);
    expect(removeSectionRows(rows, DEFAULT_SECTION_ID)).toHaveLength(2);
  });
});

describe('moveSection', () => {
  const sections = normalizeSections(saved, quote);
  it('reorders and renumbers', () => {
    const next = moveSection(sections, 'sec-b', -1);
    expect(next.map((s) => s.section_id)).toEqual(['sec-b', 'sec-a']);
    expect(next.map((s) => s.sort_order)).toEqual([0, 1]);
  });
  it('ignores moves past either end', () => {
    expect(moveSection(sections, 'sec-a', -1).map((s) => s.section_id)).toEqual(['sec-a', 'sec-b']);
    expect(moveSection(sections, 'sec-b', 1).map((s) => s.section_id)).toEqual(['sec-a', 'sec-b']);
  });
});

describe('prepareSectionSave', () => {
  const sections = [
    { section_id: 'sec-a', renovation_type: '3PC Bathroom', name: 'Main Bathroom', sort_order: 0 },
    { section_id: 'sec-b', renovation_type: 'Full Kitchen Renovation', name: '', sort_order: 1 },
  ];

  it('stamps every line with its section, label and renovation type', () => {
    const out = prepareSectionSave(sections, [
      { id: 's1', section_id: 'sec-a', line_item_name: 'Demo' },
      { id: 's2', section_id: 'sec-b', line_item_name: 'Cabinets' },
    ], [{ id: 'm1', section_id: 'sec-b', material: 'Sink' }], quote);

    expect(out.services.map((s) => s.section_id)).toEqual(['sec-a', 'sec-b']);
    expect(out.services.map((s) => s.section_name)).toEqual(['Main Bathroom', 'Full Kitchen Renovation']);
    expect(out.materials[0].section_id).toBe('sec-b');
    // Never stamped: the merged-quote contract builders switch to grouped output
    // as soon as a line carries it, which would rewrite existing contracts.
    expect(out.services.every((s) => s.source_renovation_type === undefined)).toBe(true);
  });

  it('keeps identical lines in different sections distinguishable (duplicate guard key)', () => {
    const dup = { line_item_name: 'Labour', unit_price: 100, quantity: 1 };
    const out = prepareSectionSave(sections, [
      { ...dup, section_id: 'sec-a' },
      { ...dup, section_id: 'sec-b' },
    ], [], quote);
    const keys = out.services.map((s) => `${s.line_item_name}|${s.unit_price}|${s.section_id}`);
    expect(new Set(keys).size).toBe(2);
  });

  it('puts unsectioned legacy lines in the default section instead of dropping them', () => {
    const out = prepareSectionSave(sections, [{ id: 'l1', line_item_name: 'Old line' }], [], quote);
    expect(out.services[0].section_id).toBe(DEFAULT_SECTION_ID);
    expect(out.sections.some((s) => s.section_id === DEFAULT_SECTION_ID)).toBe(true);
  });

  it('creates one default section for a quote that has none', () => {
    const out = prepareSectionSave([], [{ id: 'l1', line_item_name: 'Old line' }], [], quote);
    expect(out.sections).toHaveLength(1);
    expect(out.services[0].section_id).toBe(DEFAULT_SECTION_ID);
    expect(out.services[0].section_name).toBe('3PC Bathroom');
  });
});

describe('duplicateSectionRows', () => {
  it('copies the lines into the new section with fresh identities', () => {
    const rows = [
      { id: 'a1', client_row_id: 'cid-a1', section_id: 'a', line_item_name: 'A1', created_date: 'x' },
      { id: 'b1', section_id: 'b', line_item_name: 'B1' },
    ];
    const copies = duplicateSectionRows(rows, 'a', 'a2', 'Bathroom #2');
    expect(copies).toHaveLength(1);
    expect(copies[0].section_id).toBe('a2');
    expect(copies[0].section_name).toBe('Bathroom #2');
    expect(copies[0].id).toBeUndefined();
    expect(copies[0].client_row_id).toBeUndefined();
    expect(copies[0].created_date).toBeUndefined();
    expect(copies[0]._key).toBeTruthy();
  });
});