import { describe, it, expect } from 'vitest';
import {
  AFS_ADDITION_COLOR,
  AFS_NEUTRAL_COLOR,
  AFS_REMOVAL_COLOR,
  afsRowColor,
  afsServiceRowTitle,
  afsSortChangeRows,
  isAfsAdditionRow,
  isAfsRemovalRow,
  splitAfsLineDescription,
  stripAfterSigning,
} from '@/lib/afsChangeRows';

/**
 * AFS contract change lines.
 *
 * The AFS contract and the customer-facing quote link must show a change order
 * the same way every time: what was removed first, then what was added, then
 * detail adjustments. These tests pin that ordering, the wording cleanup and
 * the description parsing so an internal phrase never reaches a customer.
 */

const removal = (name) => ({ line_item_name: name });
const addition = (name) => ({ line_item_name: name });

describe('classifying change rows', () => {
  it('reads removals and additions from the line wording', () => {
    expect(isAfsRemovalRow(removal('Removed after signing - Tile labour'))).toBe(true);
    expect(isAfsRemovalRow(removal('Removed service - Vanity'))).toBe(true);
    expect(isAfsRemovalRow(addition('Added after signing - Tile labour'))).toBe(false);

    expect(isAfsAdditionRow(addition('Added after signing - Tile labour'))).toBe(true);
    expect(isAfsAdditionRow(addition('Added service - Vanity'))).toBe(true);
    expect(isAfsAdditionRow(removal('Removed service - Vanity'))).toBe(false);
  });

  it('treats anything else as a neutral adjustment', () => {
    expect(isAfsRemovalRow({ line_item_name: 'Price adjustment' })).toBe(false);
    expect(isAfsAdditionRow({ line_item_name: 'Price adjustment' })).toBe(false);
    expect(isAfsRemovalRow({})).toBe(false);
    expect(isAfsAdditionRow(undefined)).toBe(false);
  });

  it('colours removals red, additions green and the rest neutral', () => {
    expect(afsRowColor(removal('Removed after signing - Tile'))).toBe(AFS_REMOVAL_COLOR);
    expect(afsRowColor(addition('Added after signing - Tile'))).toBe(AFS_ADDITION_COLOR);
    expect(afsRowColor({ line_item_name: 'Note' })).toBe(AFS_NEUTRAL_COLOR);
  });
});

describe('ordering the change rows', () => {
  it('shows removals, then additions, then adjustments', () => {
    const rows = [
      { id: 'n1', line_item_name: 'Note' },
      { id: 'a1', line_item_name: 'Added after signing - Vanity' },
      { id: 'r1', line_item_name: 'Removed after signing - Tile' },
      { id: 'a2', line_item_name: 'Added service - Mirror' },
      { id: 'r2', line_item_name: 'Removed service - Vanity' },
    ];
    expect(afsSortChangeRows(rows).map((r) => r.id)).toEqual(['r1', 'r2', 'a1', 'a2', 'n1']);
  });

  it('keeps the order within a group and never mutates the input', () => {
    const rows = [
      { id: 'a2', line_item_name: 'Added service - Mirror' },
      { id: 'a1', line_item_name: 'Added after signing - Vanity' },
    ];
    const sorted = afsSortChangeRows(rows);
    expect(sorted.map((r) => r.id)).toEqual(['a2', 'a1']);
    expect(rows.map((r) => r.id)).toEqual(['a2', 'a1']);
    expect(afsSortChangeRows([])).toEqual([]);
    expect(afsSortChangeRows()).toEqual([]);
  });
});

describe('customer-facing wording', () => {
  it('drops the internal "after signing" phrase', () => {
    expect(stripAfterSigning('Removed after signing - Tile labour')).toBe('Removed - Tile labour');
    expect(stripAfterSigning('Added AFTER SIGNING - Vanity')).toBe('Added - Vanity');
  });

  it('collapses the whitespace the removal leaves behind', () => {
    expect(stripAfterSigning('Tile after signing  labour')).toBe('Tile labour');
    expect(stripAfterSigning('')).toBe('');
    expect(stripAfterSigning(undefined)).toBe('');
  });
});

describe('parsing an AFS change description', () => {
  it('splits the note, the SKU and the material description', () => {
    expect(
      splitAfsLineDescription({
        description: 'Add DensShield (SKU: 1001234567) · per sheet || 1/2 in. DensShield Tile Backer',
      })
    ).toEqual({
      mainDesc: 'Add DensShield (SKU: 1001234567) · per sheet',
      matDesc: '1/2 in. DensShield Tile Backer',
      sku: '1001234567',
    });
  });

  it('treats a missing SKU as empty, never the literal "n/a"', () => {
    expect(splitAfsLineDescription({ description: 'Add labour (SKU: n/a)' })).toEqual({
      mainDesc: 'Add labour (SKU: n/a)',
      matDesc: '',
      sku: '',
    });
  });

  it('handles a description with no SKU and no material part', () => {
    expect(splitAfsLineDescription({ description: 'Labour adjustment' })).toEqual({
      mainDesc: 'Labour adjustment',
      matDesc: '',
      sku: '',
    });
    expect(splitAfsLineDescription({})).toEqual({ mainDesc: '', matDesc: '', sku: '' });
    expect(splitAfsLineDescription(undefined)).toEqual({ mainDesc: '', matDesc: '', sku: '' });
  });
});

describe('service change line wording', () => {
  it('prints the description instead of the catalog line-item name', () => {
    expect(
      afsServiceRowTitle({
        line_item_name: 'Added service - Vanity install',
        description: 'Supply and install 36 in. vanity with quartz top',
      })
    ).toBe('Supply and install 36 in. vanity with quartz top');
  });

  it('drops the material-description tail from a service line', () => {
    expect(
      afsServiceRowTitle({ line_item_name: 'Added service - Tile', description: 'Tile labour || porcelain' })
    ).toBe('Tile labour');
  });

  it('falls back to the line-item name only when the description is empty', () => {
    expect(afsServiceRowTitle({ line_item_name: 'Added service - Vanity install', description: '' })).toBe(
      'Added service - Vanity install'
    );
    expect(afsServiceRowTitle({ line_item_name: 'Added service - Vanity install', description: '   ' })).toBe(
      'Added service - Vanity install'
    );
    expect(afsServiceRowTitle({ line_item_name: 'Vanity install' })).toBe('Vanity install');
  });
});