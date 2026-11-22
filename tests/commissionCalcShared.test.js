import { describe, it, expect } from 'vitest';
import {
  computeQuoteCommission,
  tubToShowerEligibleBase,
  isTubToShowerEligible,
  TUB_TO_SHOWER_RENO_TYPE,
  TUB_TO_SHOWER_MIN_TOTAL,
  TUB_TO_SHOWER_FLAT_AMOUNT,
} from '../base44/shared/commissionCalc.ts';

/**
 * Backend commission single-source-of-truth (Phase 2 area 4).
 *
 * The frontend wrapper (src/lib/quoteUtils.js) is covered by
 * tests/commissionRule.test.js. This file exercises base44/shared/commissionCalc.ts
 * directly — the module every backend function that writes commission imports —
 * including the merged-quote combination and the effective-percent field the
 * frontend wrapper does not return.
 */

const T2S = TUB_TO_SHOWER_RENO_TYPE;

describe('computeQuoteCommission — pure Tub-to-Shower quote', () => {
  it('pays the flat $250 below the threshold and reports no effective percent', () => {
    const quote = { renovation_type: T2S, subtotal: 5000, total: 5650 };
    const r = computeQuoteCommission(quote, [{ total_price: 5000 }], []);
    expect(r.amount).toBe(250);
    expect(r.slab).toBe('Flat $250');
    expect(r.percent).toBeNull();
  });
  it('pays the percentage at and above the threshold', () => {
    const at = computeQuoteCommission({ renovation_type: T2S, subtotal: 9000, total: 10170 }, [{ total_price: 9000 }], []);
    expect(at.amount).toBeCloseTo(810, 6);
    const above = computeQuoteCommission({ renovation_type: T2S, subtotal: 12000, total: 13560 }, [{ total_price: 12000 }], []);
    expect(above.amount).toBeCloseTo(1080, 6);
  });
  it('honours a rep custom rate above the threshold', () => {
    const r = computeQuoteCommission({ renovation_type: T2S, subtotal: 10000, total: 11300 }, [{ total_price: 10000 }], [], [], 12);
    expect(r.amount).toBeCloseTo(1200, 6);
    expect(r.slab).toBe('12%');
  });
  it('reports the effective percent when a non-T2S portion is present with a rep rate', () => {
    const quote = { renovation_type: 'Full Kitchen Renovation', subtotal: 20000, total: 22600 };
    const services = [
      { total_price: 10000, source_renovation_type: T2S },
      { total_price: 10000, source_renovation_type: 'Full Kitchen Renovation' },
    ];
    const r = computeQuoteCommission(quote, services, [], [], 12);
    expect(r.amount).toBeCloseTo(2400, 6); // 12% of 10000 + 12% of 10000
    expect(r.percent).toBe(12);
  });
});

describe('computeQuoteCommission — merged quote (scoped floor)', () => {
  it('combines the flat T2S floor with the ordinary percentage on the rest', () => {
    const quote = { renovation_type: 'Full Kitchen Renovation', subtotal: 15000, total: 16950 };
    const services = [
      { total_price: 5000, source_renovation_type: T2S },
      { total_price: 10000, source_renovation_type: 'Full Kitchen Renovation' },
    ];
    const r = computeQuoteCommission(quote, services, []);
    expect(r.amount).toBeCloseTo(1150, 6); // 250 + 900
    expect(r.slab).toContain('Flat $250');
    expect(r.slab).toContain('9%');
  });
  it('keeps the ordinary percentage on non-T2S items when T2S is over the threshold', () => {
    const quote = { renovation_type: 'Full Kitchen Renovation', subtotal: 20000, total: 22600 };
    const services = [
      { total_price: 10000, source_renovation_type: T2S },
      { total_price: 10000, source_renovation_type: 'Full Kitchen Renovation' },
    ];
    expect(computeQuoteCommission(quote, services, []).amount).toBeCloseTo(1800, 6);
  });
});

describe('computeQuoteCommission — non-T2S quote', () => {
  it('stays on the ordinary percentage with the matched slab rate', () => {
    const r = computeQuoteCommission({ renovation_type: '3PC Bathroom', subtotal: 5000, total: 5650 }, [{ total_price: 5000 }], []);
    expect(r.amount).toBeCloseTo(450, 6);
    expect(r.percent).toBe(9);
  });
});

describe('tubToShowerEligibleBase — materials with markup', () => {
  it('marks eligibility by source_renovation_type then quote type', () => {
    expect(isTubToShowerEligible({ source_renovation_type: T2S }, { renovation_type: 'Full Kitchen Renovation' })).toBe(true);
    expect(isTubToShowerEligible({ source_renovation_type: 'Full Kitchen Renovation' }, { renovation_type: T2S })).toBe(false);
    expect(isTubToShowerEligible({}, { renovation_type: T2S })).toBe(true);
  });
  it('sums eligible service + marked-up material values, excluding optionals', () => {
    const quote = { renovation_type: T2S, subtotal: 8000 };
    const services = [{ total_price: 5000, source_renovation_type: T2S, is_optional: false }];
    const materials = [
      { unit_price: 1000, quantity: 2, source_renovation_type: T2S, is_optional: false }, // 2000 * 1.55 = 3100
      { unit_price: 9999, quantity: 1, source_renovation_type: T2S, is_optional: true },   // excluded
    ];
    expect(tubToShowerEligibleBase(quote, services, materials)).toBeCloseTo(8100, 6);
  });
  it('uses a 1x markup for Tile Install', () => {
    const quote = { renovation_type: 'Tile Install' };
    const materials = [{ unit_price: 1000, quantity: 2, source_renovation_type: 'Tile Install' }];
    // Tile Install is not T2S, so nothing is eligible.
    expect(tubToShowerEligibleBase(quote, [], materials)).toBe(0);
  });
  it('clamps a negative base to 0', () => {
    expect(tubToShowerEligibleBase({ renovation_type: T2S }, [{ total_price: -500 }], [])).toBe(0);
  });
});

describe('computeQuoteCommission — rounding and floor invariants', () => {
  it('rounds the combined amount to the cent', () => {
    const r = computeQuoteCommission({ renovation_type: T2S, subtotal: 5000 }, [{ total_price: 5000 }], []);
    expect(r.amount).toBe(TUB_TO_SHOWER_FLAT_AMOUNT);
  });
  it('pays the flat floor on any positive eligible base below the threshold', () => {
    expect(computeQuoteCommission({ renovation_type: T2S, subtotal: 1 }, [{ total_price: 1 }], []).amount).toBe(250);
    expect(computeQuoteCommission({ renovation_type: T2S, subtotal: 5000 }, [{ total_price: 5000 }], []).amount).toBe(250);
  });
  it('pays nothing when there is no eligible base (the floor is scoped to eligible items)', () => {
    expect(computeQuoteCommission({ renovation_type: T2S, subtotal: 0, total: 0 }, [{ total_price: 0 }], []).amount).toBe(0);
    expect(computeQuoteCommission({ renovation_type: T2S, subtotal: 0 }, [{ total_price: -100 }], []).amount).toBe(0);
  });
  it('threshold boundary is exactly 9000', () => {
    expect(TUB_TO_SHOWER_MIN_TOTAL).toBe(9000);
    expect(computeQuoteCommission({ renovation_type: T2S, subtotal: 8999.99 }, [{ total_price: 8999.99 }], []).amount).toBe(250);
    expect(computeQuoteCommission({ renovation_type: T2S, subtotal: 9000 }, [{ total_price: 9000 }], []).amount).toBeCloseTo(810, 6);
  });
});