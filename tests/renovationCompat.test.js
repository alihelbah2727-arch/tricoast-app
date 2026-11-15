import { describe, expect, it } from 'vitest';
import { incompatibleServiceLines, groupByRenovationType } from '../src/lib/renovationCompat.js';

// A second renovation section on the same quote keeps its own renovation type, so
// its lines must never be reported as not matching the quote's first type.
const quote = { renovation_type: '3PC Bathroom' };
const sections = [
  { section_id: 'sec-a', renovation_type: '3PC Bathroom' },
  { section_id: 'sec-b', renovation_type: '4 Piece Bathroom' },
];

const catalogRows = [
  { service_number: '10.10.11', renovation_type: '3PC Bathroom' },
  { service_number: '10.10.12', renovation_type: '4 Piece Bathroom' },
  { service_number: '10.10.13', renovation_type: 'All' },
];

const line = (number, sectionId) => ({ service_number: number, section_id: sectionId, line_item_name: number });

describe('incompatibleServiceLines', () => {
  it('accepts a line that matches its own section, not the quote type', () => {
    const lines = [line('10.10.12', 'sec-b')];
    expect(incompatibleServiceLines({ serviceItems: lines, sections, quote, catalogRows })).toEqual([]);
  });

  it('flags a line whose service does not belong to its section', () => {
    const lines = [line('10.10.11', 'sec-b')];
    expect(incompatibleServiceLines({ serviceItems: lines, sections, quote, catalogRows })).toHaveLength(1);
  });

  it('matches legacy quotes with no sections against the quote type', () => {
    expect(incompatibleServiceLines({ serviceItems: [line('10.10.11', null)], sections: [], quote, catalogRows })).toEqual([]);
    expect(incompatibleServiceLines({ serviceItems: [line('10.10.12', null)], sections: [], quote, catalogRows })).toHaveLength(1);
  });

  it('accepts All-type services and ignores services missing from the catalog', () => {
    const lines = [line('10.10.13', 'sec-b'), line('99.99.99', 'sec-a')];
    expect(incompatibleServiceLines({ serviceItems: lines, sections, quote, catalogRows })).toEqual([]);
  });

  it('follows the quote type when a section carries none of its own', () => {
    const ownTypes = [{ section_id: 'sec-c', renovation_type: '' }];
    const lines = [line('10.10.11', 'sec-c')];
    expect(incompatibleServiceLines({ serviceItems: lines, sections: ownTypes, quote, catalogRows })).toEqual([]);
  });
});

describe('groupByRenovationType', () => {
  it('groups flagged lines by the type their section misses', () => {
    const lines = [line('10.10.11', 'sec-b'), line('10.10.12', 'sec-a')];
    const groups = groupByRenovationType(lines, sections, quote);
    expect(groups.map((g) => g.renovationType).sort()).toEqual(['3PC Bathroom', '4 Piece Bathroom']);
    expect(groups.every((g) => g.lines.length === 1)).toBe(true);
  });
});