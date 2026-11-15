import { describe, it, expect, vi } from 'vitest';
import {
  LEGACY_SECTION_KEY, normalizeSections, isMultiSection, resolveActiveSection,
  sectionKeyOfLine, linesForSection, replaceSectionLines, stampSectionIds,
  sectionLabel, computeSectionTotals, sectionStats, validateQuoteSections,
  newSection, moveSection, duplicateSection, copyLinesToSection, persistQuoteSections,
} from '@/lib/quoteSections';

/**
 * Multi-renovation sections: one quote, several renovations, one contract.
 *
 * These cover the invariants the builder relies on — a legacy single-renovation
 * quote keeps its exact stored shape (one implicit section, lines untagged),
 * every line belongs to exactly one section, section money is calculated from
 * the persisted rows, and section persistence/duplication can never produce a
 * second copy of a section or a line.
 */

const legacyQuote = { id: 'q1', renovation_type: '3PC Bathroom' };
const storedSections = [
  { id: 's1', section_key: 'k1', renovation_type: '3PC Bathroom', name: 'Main Bathroom', sort_order: 1 },
  { id: 's2', section_key: 'k2', renovation_type: 'Full Kitchen Renovation', name: '', sort_order: 0 },
];

describe('legacy single-renovation quotes', () => {
  it('presents one implicit section and never invents records', () => {
    const sections = normalizeSections([], legacyQuote);
    expect(sections).toHaveLength(1);
    expect(sections[0].section_key).toBe(LEGACY_SECTION_KEY);
    expect(sections[0].renovation_type).toBe('3PC Bathroom');
    expect(isMultiSection(sections)).toBe(false);
  });

  it('leaves untagged lines untagged when the section list is written back', () => {
    const sections = normalizeSections([], legacyQuote);
    const lines = [{ _key: 'a', line_item_name: 'Demolition', total_price: 100 }];
    const next = replaceSectionLines(lines, LEGACY_SECTION_KEY, [
      ...lines, { _key: 'b', line_item_name: 'Tile', total_price: 50 },
    ], sections);
    expect(next).toHaveLength(2);
    expect(next.every((l) => l.section_id === undefined)).toBe(true);
  });
});

describe('stored sections', () => {
  it('orders by sort_order and labels repeated types with #N', () => {
    const sections = normalizeSections(storedSections, legacyQuote);
    expect(sections.map((s) => s.section_key)).toEqual(['k2', 'k1']);
    expect(sectionLabel(sections[0], sections)).toBe('Full Kitchen Renovation');
    expect(sectionLabel(sections[1], sections)).toBe('Main Bathroom');

    const sameType = normalizeSections([
      { id: 'a', section_key: 'a', renovation_type: '3PC Bathroom', sort_order: 0 },
      { id: 'b', section_key: 'b', renovation_type: '3PC Bathroom', sort_order: 1 },
    ], legacyQuote);
    expect(sectionLabel(sameType[0], sameType)).toBe('3PC Bathroom #1');
    expect(sectionLabel(sameType[1], sameType)).toBe('3PC Bathroom #2');
  });

  it('assigns every line to exactly one section and tags new rows', () => {
    const sections = normalizeSections(storedSections, legacyQuote);
    const lines = [
      { _key: 'a', line_item_name: 'Vanity', section_id: 'k1', total_price: 500 },
      { _key: 'b', line_item_name: 'Cabinets', section_id: 'k2', total_price: 3000 },
      { _key: 'c', line_item_name: 'Untagged', total_price: 100 },
    ];
    expect(linesForSection(lines, 'k1', sections).map((l) => l._key)).toEqual(['a']);
    // "k2" sorts first, so it is the fallback owner of the untagged row.
    expect(linesForSection(lines, 'k2', sections).map((l) => l._key)).toEqual(['b', 'c']);
    // An untagged line belongs to the first section — it is never lost.
    expect(sectionKeyOfLine(lines[2], sections)).toBe('k2');

    const written = replaceSectionLines(lines, 'k1', [lines[0], { _key: 'd', line_item_name: 'Mirror', total_price: 90 }], sections);
    expect(written.filter((l) => sectionKeyOfLine(l, sections) === 'k1').map((l) => l._key)).toEqual(['a', 'd']);
    expect(written.find((l) => l._key === 'd').section_id).toBe('k1');
    // Rows of other sections are untouched and appear exactly once.
    expect(written.filter((l) => l._key === 'b')).toHaveLength(1);
  });

  it('stamps every line from its resolved section before a save', () => {
    const sections = normalizeSections(storedSections, legacyQuote);
    const stamped = stampSectionIds([{ _key: 'x', line_item_name: 'A' }], sections);
    expect(stamped[0].section_id).toBe('k2');
    // Single-renovation quotes stay unstamped (legacy shape preserved).
    expect(stampSectionIds([{ _key: 'y' }], normalizeSections([], legacyQuote))[0].section_id).toBeUndefined();
  });
});

describe('section money', () => {
  it('adds each section\'s services and marked-up materials from the line rows', () => {
    const totals = computeSectionTotals(
      [{ total_price: 1000 }, { total_price: 500, is_optional: true }],
      [{ unit_price: 100, quantity: 2 }, { material_allowance: 50, quantity: 1 }],
      '3PC Bathroom',
      '3PC Bathroom',
    );
    expect(totals.serviceTotal).toBe(1000);
    expect(totals.materialTotal).toBeCloseTo(250 * 1.55, 2);
    expect(totals.subtotal).toBeCloseTo(1387.5, 2);
    expect(totals.lineCount).toBe(3);
  });

  it('carries no material markup on a Tile Install section and refunds credits at cost', () => {
    const tile = computeSectionTotals([], [{ unit_price: 200, quantity: 1 }], 'Tile Install', 'Tile Install');
    expect(tile.materialTotal).toBe(200);
    const credit = computeSectionTotals([], [{ unit_price: -75, quantity: 1 }], '3PC Bathroom', '3PC Bathroom');
    expect(credit.materialTotal).toBe(-75);
  });

  it('reports per-section stats that sum to the quote\'s own lines', () => {
    const sections = normalizeSections(storedSections, legacyQuote);
    const services = [
      { line_item_name: 'Vanity', section_id: 'k1', total_price: 400 },
      { line_item_name: 'Cabinets', section_id: 'k2', total_price: 3000 },
    ];
    const k1 = sectionStats(sections.find((s) => s.section_key === 'k1'), services, [], sections, '3PC Bathroom');
    const k2 = sectionStats(sections.find((s) => s.section_key === 'k2'), services, [], sections, '3PC Bathroom');
    expect(k1.subtotal).toBe(400);
    expect(k2.subtotal).toBe(3000);
    expect(k1.subtotal + k2.subtotal).toBe(3400);
  });
});

describe('validation', () => {
  it('blocks an untyped or empty section on a multi-renovation quote', () => {
    const sections = normalizeSections(storedSections, legacyQuote);
    expect(validateQuoteSections(sections, [{ line_item_name: 'Vanity', section_id: 'k1' }], [])).toHaveLength(1);
    expect(validateQuoteSections(sections, [
      { line_item_name: 'Vanity', section_id: 'k1' },
    ], [
      { material: 'Cabinets', section_id: 'k2' },
    ])).toHaveLength(0);
    const untyped = sections.map((s) => ({ ...s, renovation_type: '' }));
    expect(validateQuoteSections(untyped, [], [])[0]).toMatch(/renovation type/i);
  });

  it('never blocks a legacy single-section quote', () => {
    expect(validateQuoteSections(normalizeSections([], legacyQuote), [], [])).toHaveLength(0);
  });
});

describe('section actions', () => {
  it('adds, reorders and duplicates with fresh identities', () => {
    const sections = normalizeSections(storedSections, legacyQuote);
    const added = newSection(sections, 'Basement Bath New Build');
    expect(added.section_key).not.toBe(sections[0].section_key);

    const moved = moveSection(sections, 'k1', 'up');
    expect(moved.map((s) => s.section_key)).toEqual(['k1', 'k2']);
    expect(moved.map((s) => s.sort_order)).toEqual([0, 1]);

    const copy = duplicateSection(sections[1], sections);
    expect(copy.section_key).not.toBe('k1');
    expect(copy.id).toBe(null);
    expect(copy.name).toBe('Main Bathroom (copy)');
  });

  it('copies a section\'s lines without reusing record ids', () => {
    const sections = normalizeSections(storedSections, legacyQuote);
    const lines = [{ id: 'r1', _key: 'a', line_item_name: 'Vanity', section_id: 'k1', total_price: 400 }];
    const copied = copyLinesToSection(lines, 'k1', 'k9', sections);
    expect(copied).toHaveLength(1);
    expect(copied[0].id).toBeUndefined();
    expect(copied[0].section_id).toBe('k9');
    expect(copied[0].client_row_id).toBeTruthy();
    // The source row is untouched.
    expect(lines[0].section_id).toBe('k1');
  });
});

describe('persistence', () => {
  const client = () => ({
    entities: {
      QuoteRenovationSection: {
        create: vi.fn(async (payload) => ({ id: `new-${payload.section_key}`, ...payload })),
        update: vi.fn(async (id, payload) => ({ id, ...payload })),
        delete: vi.fn(async (id) => ({ id })),
      },
    },
  });

  it('writes nothing for a legacy single-section quote', async () => {
    const api = client();
    await persistQuoteSections(api, 'q1', normalizeSections([], legacyQuote), []);
    expect(api.entities.QuoteRenovationSection.create).not.toHaveBeenCalled();
    expect(api.entities.QuoteRenovationSection.update).not.toHaveBeenCalled();
  });

  it('updates existing sections in place and creates only new ones', async () => {
    const api = client();
    const sections = normalizeSections(storedSections, legacyQuote);
    sections.push(newSection(sections, 'Basement Bath New Build'));
    await persistQuoteSections(api, 'q1', sections, storedSections);

    expect(api.entities.QuoteRenovationSection.create).toHaveBeenCalledTimes(1);
    expect(api.entities.QuoteRenovationSection.update).toHaveBeenCalledTimes(2);
    expect(api.entities.QuoteRenovationSection.delete).not.toHaveBeenCalled();
    // A repeated save of the same list is still a single creation, never a copy.
    api.entities.QuoteRenovationSection.create.mockClear();
    await persistQuoteSections(api, 'q1', sections, [...storedSections, { id: 'new', section_key: sections[2].section_key }]);
    expect(api.entities.QuoteRenovationSection.create).not.toHaveBeenCalled();
  });

  it('removes sections the builder no longer lists', async () => {
    const api = client();
    const sections = normalizeSections([storedSections[1]], legacyQuote);
    await persistQuoteSections(api, 'q1', sections, storedSections);
    expect(api.entities.QuoteRenovationSection.delete).toHaveBeenCalledWith('s1');
  });
});