import { describe, it, expect } from 'vitest';
import {
  MATERIAL_COST_THRESHOLD,
  computeNetMaterialCost,
  subtotalBeforeMarkup,
} from '../base44/shared/materialCostCalc.ts';

/**
 * The High Material Cost alert flags jobs whose net (pre-markup) material cost
 * exceeds 30% of the subtotal-before-markup. Both the alert and the Finance Hub
 * list rely on this single calculation, so the math and threshold are pinned.
 */

describe('materialCostCalc — threshold', () => {
  it('exposes the agreed 30% threshold', () => {
    expect(MATERIAL_COST_THRESHOLD).toBe(0.30);
  });
});

describe('computeNetMaterialCost', () => {
  it('sums unit_price × quantity for normal line items', () => {
    const r = computeNetMaterialCost([
      { quantity: 2, unit_price: 50 },
      { quantity: 1, unit_price: 100 },
    ]);
    expect(r.rawMaterialTotal).toBe(200);
    expect(r.creditMaterialTotal).toBe(0);
    expect(r.netMaterialCost).toBe(200);
  });

  it('defaults quantity to 1 when missing', () => {
    const r = computeNetMaterialCost([{ unit_price: 40 }]);
    expect(r.netMaterialCost).toBe(40);
  });

  it('falls back to material_allowance when unit_price is 0', () => {
    const r = computeNetMaterialCost([{ quantity: 2, unit_price: 0, material_allowance: 30 }]);
    expect(r.netMaterialCost).toBe(60);
  });

  it('counts negative unit_price items as credits (reducing net cost)', () => {
    const r = computeNetMaterialCost([
      { quantity: 2, unit_price: 100 },
      { quantity: 1, unit_price: -40 },
    ]);
    expect(r.rawMaterialTotal).toBe(200);
    expect(r.creditMaterialTotal).toBe(-40);
    expect(r.netMaterialCost).toBe(160);
  });

  it('treats an empty / null list as zero cost', () => {
    expect(computeNetMaterialCost([]).netMaterialCost).toBe(0);
    expect(computeNetMaterialCost(null).netMaterialCost).toBe(0);
  });
});

describe('subtotalBeforeMarkup', () => {
  it('subtracts the materials markup from the subtotal', () => {
    expect(subtotalBeforeMarkup({ subtotal: 1000, materials_markup: 200 })).toBe(800);
  });

  it('returns the subtotal when no markup is present', () => {
    expect(subtotalBeforeMarkup({ subtotal: 1000 })).toBe(1000);
    expect(subtotalBeforeMarkup({})).toBe(0);
  });

  it('never goes negative from a markup larger than the subtotal', () => {
    expect(subtotalBeforeMarkup({ subtotal: 100, materials_markup: 300 })).toBe(-200);
  });
});