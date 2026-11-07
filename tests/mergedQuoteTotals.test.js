import { describe, it, expect } from 'vitest';
import { pickMergedTotals } from '@/lib/mergedQuoteTotals';

/**
 * Merged quote totals.
 *
 * A merged quote is a normal quote: what it is worth is what its own lines add
 * up to. These tests pin that, plus the one carry-over the copied lines cannot
 * reproduce (permit / contingency / condo money built from the sources' scope).
 */

const calculated = (over = {}) => ({
  serviceTotal: 8000,
  materialTotal: 2000,
  subtotal: 10000,
  taxAmount: 1300,
  total: 11300,
  ...over,
});
const combined = (over = {}) => ({
  serviceTotal: 8000,
  materialTotal: 2000,
  subtotal: 10000,
  taxAmount: 1300,
  total: 11300,
  ...over,
});

describe('pickMergedTotals', () => {
  it('uses the merged quote’s own line items when nothing extra was carried', () => {
    expect(pickMergedTotals(calculated(), combined())).toEqual(calculated());
  });

  it('falls back to the source sum when the merged quote has no lines', () => {
    expect(pickMergedTotals(calculated({ total: 0 }), combined({ total: 5000 }))).toEqual(combined({ total: 5000 }));
    expect(pickMergedTotals(undefined, combined())).toEqual(combined());
  });

  it('carries the source-only fees on top of the line items', () => {
    // Sources carried a $500 permit outside their service/material lines.
    const result = pickMergedTotals(calculated(), combined({ subtotal: 10500, total: 11865 }));
    expect(result.subtotal).toBe(10500);
    expect(result.taxAmount).toBeCloseTo(1365, 2);
    expect(result.total).toBeCloseTo(11865, 2);
  });

  it('counts a fee only once when the merged quote already computes it', () => {
    const result = pickMergedTotals(calculated({ subtotal: 10500, taxAmount: 1365, total: 11865 }), combined({ subtotal: 10500 }));
    expect(result.subtotal).toBe(10500);
    expect(result.total).toBeCloseTo(11865, 2);
  });

  it('never reduces the merged total when the sources carry less', () => {
    const result = pickMergedTotals(calculated(), combined({ subtotal: 9000, total: 10170 }));
    expect(result).toEqual(calculated());
  });

  it('treats missing numbers as zero instead of NaN', () => {
    const result = pickMergedTotals(calculated(), { serviceTotal: 8000, materialTotal: 2000, subtotal: 10500 });
    expect(result.subtotal).toBe(10500);
    expect(Number.isNaN(result.total)).toBe(false);
  });
});