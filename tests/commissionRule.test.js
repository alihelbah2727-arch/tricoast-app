import { describe, it, expect } from 'vitest';
import {
  getCommission,
  tubToShowerFlatAmount,
  TUB_TO_SHOWER_RENO_TYPE,
  TUB_TO_SHOWER_MIN_TOTAL,
  TUB_TO_SHOWER_FLAT_AMOUNT,
} from '../src/lib/quoteUtils.js';

/**
 * Regression tests for the Tub to Shower commission floor.
 *
 * The rule: below $9,000 of pre-tax project value the consultant is paid a flat
 * $250; at or above $9,000 the usual commission percentage applies to that same
 * pre-tax value. Every other renovation type keeps the ordinary percentage.
 */

const TUB = TUB_TO_SHOWER_RENO_TYPE; // 'Tub to Shower Conversion'

describe('Tub to Shower commission floor', () => {
  it('exposes the agreed threshold and flat amount', () => {
    expect(TUB_TO_SHOWER_MIN_TOTAL).toBe(9000);
    expect(TUB_TO_SHOWER_FLAT_AMOUNT).toBe(250);
    expect(TUB).toBe('Tub to Shower Conversion');
  });

  it('pays a flat $250 below the threshold', () => {
    expect(getCommission(6270.42, [], null, 5549.05, 0, TUB)).toEqual({ slab: 'Flat $250', amount: 250 });
  });

  it('pays the full percentage at exactly the threshold', () => {
    expect(getCommission(10170, [], null, 9000, 0, TUB).amount).toBeCloseTo(810, 6);
  });

  it('pays the full percentage above the threshold', () => {
    expect(getCommission(13560, [], null, 12000, 0, TUB).amount).toBeCloseTo(1080, 6);
  });

  it('keeps the rep custom rate above the threshold', () => {
    expect(getCommission(11300, [], 12, 10000, 0, TUB).amount).toBeCloseTo(1200, 6);
  });

  it('keeps the commission slab above the threshold', () => {
    const slabs = [{ min_total: 0, max_total: 2000000, rate: 10 }];
    expect(getCommission(11300, slabs, null, 10000, 0, TUB)).toEqual({ slab: '10%', amount: 1000 });
  });

  it('applies the floor below the threshold whatever rate is configured', () => {
    const slabs = [{ min_total: 0, max_total: 2000000, rate: 12 }];
    expect(getCommission(5650, slabs, 12, 5000, 0, TUB).amount).toBe(250);
  });

  it('compares the pre-tax value, not the tax-inclusive total', () => {
    // $8,800 pre-tax / $9,944 with tax → still under the threshold.
    expect(getCommission(9944, [], null, 8800, 0, TUB).amount).toBe(250);
    // $9,100 pre-tax → over the threshold, so the percentage applies to the pre-tax value.
    expect(tubToShowerFlatAmount(10283, 9100, TUB)).toBeNull();
    expect(getCommission(10283, [], null, 9100, 0, TUB).amount).toBeCloseTo(819, 6);
  });

  it('falls back to the total when no pre-tax value is stored', () => {
    expect(tubToShowerFlatAmount(8800, null, TUB)).toBe(250);
    expect(tubToShowerFlatAmount(8800, undefined, TUB)).toBe(250);
    expect(tubToShowerFlatAmount(12000, null, TUB)).toBeNull();
  });

  it('leaves every other renovation type on the ordinary percentage', () => {
    expect(getCommission(5650, [], null, 5000, 0, '3PC Bathroom')).toEqual({ slab: '9%', amount: 450 });
    expect(getCommission(5650, [], null, 5000, 0, 'Full Kitchen Renovation').amount).toBeCloseTo(450, 6);
    // No renovation type supplied at all (legacy callers) keeps the old behaviour.
    expect(getCommission(5650, [], null, 5000).amount).toBeCloseTo(450, 6);
    expect(tubToShowerFlatAmount(5000, 5000, 'AFS Add-on')).toBeNull();
    expect(tubToShowerFlatAmount(5000, 5000, null)).toBeNull();
  });

  it('never pays less than the floor or a negative amount', () => {
    expect(getCommission(0, [], null, 0, 0, TUB).amount).toBe(250);
    expect(getCommission(5650, [], null, -100, 0, TUB).amount).toBe(250);
  });
});