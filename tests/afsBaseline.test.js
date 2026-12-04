import { describe, it, expect } from 'vitest';
import { afsBaseline } from '@/lib/afsBaseline';

// Regression: a brand-new AFS change order on a job that already had an AFS
// sold cloned the old pre-AFS retail as its baseline, so the previous (already
// sold) change order's deltas were re-billed as fresh charges.
describe('AFS change order baseline', () => {
  it('starts a new add-on at the price the sold AFS already agreed', () => {
    const baseline = afsBaseline({
      isParent: true,
      quantity: 2,
      retail: 800,
      total_allowance: 600,
      unit_price: 400,
      material_allowance: 300,
      price_per_unit_sold: 500,
    });
    expect(baseline.retail).toBe(1000); // 500 × 2, not the 800 pre-AFS retail
    expect(baseline.total_allowance).toBe(1000);
  });

  it('leaves a freshly opened add-on at zero difference until a price is edited', () => {
    const baseline = afsBaseline({ isParent: true, quantity: 1, retail: 400, unit_price: 400, price_per_unit_sold: 500 });
    expect(baseline.retail - 500).toBe(0);
  });

  it('uses the pre-AFS retail on the first AFS for a line never repriced', () => {
    const baseline = afsBaseline({
      isParent: true,
      quantity: 2,
      retail: 800,
      total_allowance: 600,
      unit_price: 400,
      material_allowance: 300,
      price_per_unit_sold: 0,
    });
    expect(baseline.retail).toBe(800);
    expect(baseline.total_allowance).toBe(600);
  });

  it('keeps an AFS archive row on its own frozen baseline', () => {
    const baseline = afsBaseline({ isArchiveRow: true, isParent: true, quantity: 1, retail: 300, total_allowance: 250, price_per_unit_sold: 900 });
    expect(baseline.retail).toBe(300);
    expect(baseline.total_allowance).toBe(250);
  });

  it('never advances a material the rep added inside this change order', () => {
    const baseline = afsBaseline({ isParent: false, quantity: 3, retail: 0, total_allowance: 0, unit_price: 120, material_allowance: 90, price_per_unit_sold: 500 });
    expect(baseline.retail).toBe(360); // 3 × 120
    expect(baseline.total_allowance).toBe(270); // 3 × 90
  });

  it('treats a missing quantity as one and missing prices as zero', () => {
    const baseline = afsBaseline({ isParent: true, unit_price: 250 });
    expect(baseline.quantity).toBe(1);
    expect(baseline.retail).toBe(250);
    expect(baseline.total_allowance).toBe(0);
  });
});