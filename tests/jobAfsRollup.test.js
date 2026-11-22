import { describe, it, expect } from 'vitest';
import { isAfsQuote, buildAfsQuotesByParent, afsRollup } from '@/lib/jobAfsRollup';
import { getAddOnType } from '@/lib/quoteUtils';

/**
 * AFS add-on roll-up (Scheduling Hub / job counts).
 *
 * A sold AFS change order is a change on the parent job, never a job of its
 * own. These tests pin the classification the hub and every job count rely on,
 * so an AFS quote can never re-appear as a separate job or lose its money.
 */

const afs = (id, parent, extra = {}) => ({
  id,
  parent_quote_id: parent,
  renovation_type: 'AFS Add-on',
  status: 'Sold',
  total: 500,
  subtotal: 500,
  ...extra,
});

describe('AFS add-on classification', () => {
  it('recognises an AFS change order by its renovation type', () => {
    expect(getAddOnType(afs('a1', 'p1'))).toBe('afs');
    expect(isAfsQuote(afs('a1', 'p1'))).toBe(true);
  });

  it('keeps other add-on contracts in their own bucket', () => {
    expect(getAddOnType({ id: 'c1', parent_quote_id: 'p1', service_total: -400 })).toBe('credit');
    expect(getAddOnType({ id: 'c2', parent_quote_id: 'p1', service_total: 400 })).toBe('addon');
    expect(isAfsQuote({ id: 'c2', parent_quote_id: 'p1', service_total: 400 })).toBe(false);
  });

  it('treats a plain job and a missing record as no add-on', () => {
    expect(getAddOnType({ id: 'j1' })).toBe(null);
    expect(isAfsQuote({ id: 'j1' })).toBe(false);
    expect(isAfsQuote(null)).toBe(false);
    expect(isAfsQuote(undefined)).toBe(false);
  });
});

describe('grouping AFS changes under their parent', () => {
  const quotes = [
    afs('a1', 'p1'),
    afs('a2', 'p1', { total: 250 }),
    afs('a3', 'p2'),
    afs('orphan', null), // no parent: must not be filed under "undefined"
    { id: 'c1', parent_quote_id: 'p1', service_total: 300 }, // a plain add-on
    { id: 'p1', status: 'Sold' },
  ];

  it('files each AFS change under the job it was raised against', () => {
    const map = buildAfsQuotesByParent(quotes);
    expect(Object.keys(map).sort()).toEqual(['p1', 'p2']);
    expect(map.p1.map((q) => q.id)).toEqual(['a1', 'a2']);
    expect(map.p2.map((q) => q.id)).toEqual(['a3']);
  });

  it('never files an AFS change with no parent, or a non-AFS add-on', () => {
    const map = buildAfsQuotesByParent(quotes);
    const allIds = Object.values(map).flat().map((q) => q.id);
    expect(allIds).not.toContain('orphan');
    expect(allIds).not.toContain('c1');
  });

  it('returns an empty map for no quotes', () => {
    expect(buildAfsQuotesByParent([])).toEqual({});
    expect(buildAfsQuotesByParent()).toEqual({});
  });
});

describe('financial roll-up onto the parent job', () => {
  it('adds every AFS amount on top of the parent total', () => {
    const parent = { id: 'p1', total: 10000 };
    const rollup = afsRollup(parent, [afs('a1', 'p1', { total: 500 }), afs('a2', 'p1', { total: 250.5 })]);
    expect(rollup.count).toBe(2);
    expect(rollup.afsTotal).toBe(750.5);
    expect(rollup.contractTotal).toBe(10750.5);
  });

  it('is a no-op when the job has no AFS changes', () => {
    const rollup = afsRollup({ id: 'p1', total: 4200 }, []);
    expect(rollup).toMatchObject({ count: 0, afsTotal: 0, contractTotal: 4200 });
    expect(rollup.afsQuotes).toEqual([]);
  });

  it('tolerates a parent with no total and a change with no amount', () => {
    const rollup = afsRollup({ id: 'p1' }, [afs('a1', 'p1', { total: undefined }), afs('a2', 'p1', { total: '125' })]);
    expect(rollup.afsTotal).toBe(125);
    expect(rollup.contractTotal).toBe(125);
  });
});