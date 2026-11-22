/**
 * Findings covered: M4 (tax label by region in the quote HTML), plus passing
 * checks that raise coverage of the money paths in src/lib/quoteUtils.js.
 *
 * Plain English: the emailed/printed quote (generateQuoteHTML) labels the tax
 * as GST only for the literal regions Calgary/Edmonton, PST+GST only for the
 * literal "British Columbia", and HST for everything else — so a quote in
 * region "Alberta" or "Red Deer" says "+HST" though Alberta has no HST (KNOWN
 * BUG), and Victoria/Kelowna/Vancouver say "+HST" where the BC contract prints
 * GST+PST (which label BC should carry is an owner decision -> CURRENT
 * BEHAVIOUR). The remaining tests pin the quote maths (55% material markup,
 * credits at raw cost, condo 10%, contingency/permit, AFS add-on materials
 * excluded, manual total override) so any change to them is visible.
 */
import { describe, it, expect } from 'vitest';
import {
  calculateQuoteTotals, applyManualTotalOverride, hasManualTotalOverride, resolveQuoteTotal, resolveQuoteTax,
  computeLabourScopeSubtotal, computeCondoCharge, computeTradeCosts, effectiveRenoType, getAddOnType,
  generateQuoteHTML, formatCurrency, generateQuoteNumber,
} from '@/lib/quoteUtils';
import { testQuote } from './fixtures.js';

const taxLabelOf = (html) => (html.match(/\(\+([^)]+)\)<\/span>/) || [])[1];
const quoteHtml = (region) => generateQuoteHTML(testQuote({ region, quote_date: '2026-11-01' }), [], []);

describe('M4 tax label in the customer quote HTML', () => {
  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M4: an "Alberta" or "Red Deer" quote is labelled GST, not HST', () => {
    expect(taxLabelOf(quoteHtml('Alberta'))).toBe('GST');
    expect(taxLabelOf(quoteHtml('Red Deer'))).toBe('GST');
  });

  it('Calgary / Edmonton -> GST, British Columbia -> PST+GST, Ontario -> HST (passing check)', () => {
    expect(taxLabelOf(quoteHtml('Calgary'))).toBe('GST');
    expect(taxLabelOf(quoteHtml('Edmonton'))).toBe('GST');
    expect(taxLabelOf(quoteHtml('British Columbia'))).toBe('PST+GST');
    expect(taxLabelOf(quoteHtml('Ontario'))).toBe('HST');
  });
});

describe('CURRENT BEHAVIOUR — pending owner decision: what tax label do BC sub-regions and Quebec carry on the quote?', () => {
  it('Victoria / Kelowna / Vancouver - Mainland / Quebec / Montreal all print "+HST"', () => {
    ['Victoria', 'Kelowna', 'Vancouver - Mainland', 'Quebec', 'Montreal'].forEach((r) => expect(taxLabelOf(quoteHtml(r)), r).toBe('HST'));
  });
});

describe('generateQuoteHTML content (passing checks)', () => {
  it('lists non-optional services grouped by type and non-optional materials only', () => {
    const html = generateQuoteHTML(testQuote({ notes: 'Test note' }),
      [{ line_item_name: 'Demo', service_type: 'Demolition', description: 'Remove test tub' },
        { line_item_name: 'Optional thing', service_type: 'Custom', is_optional: true, description: 'SHOULD NOT SHOW' }],
      [{ material: 'Test Vanity', unit_price: 100, quantity: 2 }, { material: 'Allowance Tile', material_allowance: 50 },
        { material: 'Optional Mirror', unit_price: 999, is_optional: true }]);
    expect(html).toContain('Remove test tub');
    expect(html).not.toContain('SHOULD NOT SHOW');
    expect(html).toContain('$200.00');
    expect(html).toContain('$50.00');
    expect(html).not.toContain('Optional Mirror');
    expect(html).toContain('Test note');
    expect(html).toContain('$11300.00');
  });
});

describe('calculateQuoteTotals (passing checks)', () => {
  it('services + materials ×1.55, optional lines excluded, tax on the pre-tax total', () => {
    const t = calculateQuoteTotals(
      [{ total_price: 1000 }, { total_price: 500, is_optional: true }],
      [{ unit_price: 100, quantity: 2 }, { material_allowance: 50 }, { unit_price: 999, is_optional: true }],
      false, 0, 13, false, [],
    );
    expect(t.serviceTotal).toBe(1000);
    expect(t.materialTotal).toBeCloseTo(250 * 1.55, 6);
    expect(t.subtotal).toBeCloseTo(1387.5, 6);
    expect(t.taxAmount).toBeCloseTo(180.375, 6);
    expect(t.total).toBeCloseTo(1567.875, 6);
    expect(t.netCostVariance).toBeCloseTo(137.5, 6);
  });

  it('credits (negative unit_price or allowance) apply at raw cost and can drive the total negative', () => {
    const t = calculateQuoteTotals([], [{ unit_price: -200, quantity: 2 }, { material_allowance: -100 }], false, 0, 13, false, []);
    expect(t.materialTotal).toBe(-500);
    expect(t.total).toBeCloseTo(-565, 6);
    expect(t.monthlyLoan).toBe(0);
  });

  it('Tile Install bills materials at raw cost; AFS add-on ignores material copies', () => {
    expect(calculateQuoteTotals([], [{ unit_price: 100 }], false, 0, 0, false, [], false, 0, false, 0, 'Tile Install').materialTotal).toBe(100);
    expect(calculateQuoteTotals([{ total_price: 50 }], [{ unit_price: 100 }], false, 0, 0, false, [], false, 0, false, 0, 'AFS Add-on').subtotal).toBe(50);
  });

  it('condo 10% of scope labour + services (except 10.10.1001/1002); contingency and permit only when enabled', () => {
    const scope = [{ scope_labour_prices: { Labour: 1000, Plumbing: 500 }, include_management_fee: true }];
    const services = [{ total_price: 2000 }, { total_price: 400, service_number: '10.10.1001' }];
    const t = calculateQuoteTotals(services, [], false, 0, 0, true, scope, true, 300, true, 150);
    expect(t.condoCharge).toBeCloseTo((1500 + 2000) * 0.1, 6);
    expect(t.managementFee).toBeCloseTo(375, 6);
    expect(t.subtotal).toBeCloseTo(2400 + 350 + 300 + 150, 6);
    const off = calculateQuoteTotals(services, [], false, 0, 0, false, scope, false, 300, false, 150);
    expect(off.subtotal).toBe(2400);
  });

  it('price-after-signing difference is tracked separately', () => {
    const t = calculateQuoteTotals([], [{ unit_price: 10, quantity: 2, price_per_unit_sold: 15, retail: 20 }, { price_per_unit_sold: 5, total_allowance: 8 }], false, 0, 0, false, []);
    expect(t.afsDifference).toBe(10 + 3);
  });

  it('bad input returns the zero object instead of throwing', () => {
    expect(calculateQuoteTotals(null, null).total).toBe(0);
  });
});

describe('manual total override (passing checks)', () => {
  it('only finite numbers >= 0 count as an override', () => {
    expect(hasManualTotalOverride({ manual_total_override: 0 })).toBe(true);
    expect(hasManualTotalOverride({ manual_total_override: '' })).toBe(false);
    expect(hasManualTotalOverride({ manual_total_override: 'abc' })).toBe(false);
    expect(hasManualTotalOverride({ manual_total_override: -1 })).toBe(false);
    expect(hasManualTotalOverride(null)).toBe(false);
  });

  it('override total implies tax = override - subtotal, never negative', () => {
    expect(applyManualTotalOverride({ manual_total_override: 11000 }, { subtotal: 10000, total: 11300 })).toMatchObject({ total: 11000, taxAmount: 1000 });
    expect(applyManualTotalOverride({ manual_total_override: 9000 }, { subtotal: 10000 }).taxAmount).toBe(0);
    const calc = { total: 5 };
    expect(applyManualTotalOverride({}, calc)).toBe(calc);
    expect(applyManualTotalOverride(null, calc)).toBe(calc);
    expect(resolveQuoteTotal({ manual_total_override: 500 }, 900)).toBe(500);
    expect(resolveQuoteTotal({}, undefined)).toBe(0);
    expect(resolveQuoteTax({ manual_total_override: 500 }, 99, 450)).toBe(50);
    expect(resolveQuoteTax({}, 99, 450)).toBe(99);
  });
});

describe('labour scope / condo / trade costs (passing checks)', () => {
  const services = [
    { line_item_name: 'Framing', assigned_scopes: ['Labour'], scope_labour_prices: { Labour: 800 }, quantity: 1 },
    { line_item_name: 'Hidden', assigned_scopes: ['Labour'], scope_labour_prices: { Labour: 999 }, is_hidden_from_subcontractor: true },
    { line_item_name: 'Optional', assigned_scopes: ['Labour'], scope_labour_prices: { Labour: 999 }, is_optional: true },
    { line_item_name: 'Unpriced general', unit_price: 100, quantity: 2 },
    { line_item_name: 'Custom unpriced', is_custom: true, unit_price: 100 },
    { line_item_name: 'Plumbing only', service_type: 'Plumbing', scope_labour_prices: { Plumbing: 300 } },
    { line_item_name: '', unit_price: 5000 },
  ];
  const scope = [{ line_item_name: 'Scope extra', trade: 'Electrical', scope_labour_prices: { Electrical: 200 } }];

  it('labour subtotal skips hidden, optional, unnamed and other-trade lines', () => {
    expect(computeLabourScopeSubtotal(services, scope)).toBe(800 + 200 + 0);
    expect(computeCondoCharge(services, scope, true)).toBeCloseTo(100, 6);
    expect(computeCondoCharge(services, scope, false)).toBe(0);
  });

  it('trade costs apply the $750 minimum to non-labour trades and put condo on Labour only', () => {
    const r = computeTradeCosts(services, scope, true);
    expect(r.breakdown.Plumbing).toBe(750);
    expect(r.breakdown.Electrical).toBe(750);
    expect(r.condoCharge).toBeCloseTo(100, 6);
  });
});

// Found while writing these tests (not in the review): computeTradeCosts (and
// buildTradeScopeHtml / the payables helpers) count OPTIONAL lines in a trade's
// cost, while computeLabourScopeSubtotal / the condo charge / the quote total
// exclude them.
describe('CURRENT BEHAVIOUR — pending owner decision: does an optional (not purchased) line count toward the subcontractor trade cost?', () => {
  it('optional $999 Labour line is in the trade cost (800 + 999 + 100 condo) but not in the labour subtotal (800 + 200)', () => {
    const services = [
      { line_item_name: 'Framing', assigned_scopes: ['Labour'], scope_labour_prices: { Labour: 800 } },
      { line_item_name: 'Optional', assigned_scopes: ['Labour'], scope_labour_prices: { Labour: 999 }, is_optional: true },
    ];
    const scope = [{ line_item_name: 'Scope extra', trade: 'Labour', scope_labour_prices: { Labour: 200 } }];
    expect(computeLabourScopeSubtotal(services, scope)).toBe(1000);
    const r = computeTradeCosts(services, scope, true);
    expect(r.breakdown.Labour).toBeCloseTo(800 + 999 + 200 + 100, 6);
  });
});

describe('small helpers (passing checks)', () => {
  it('effectiveRenoType maps Home Renos to kitchen', () => {
    expect(effectiveRenoType('Home Renos')).toBe('Full Kitchen Renovation');
    expect(effectiveRenoType('Powder Room')).toBe('Powder Room');
    expect(effectiveRenoType('')).toBe('');
  });

  it('getAddOnType', () => {
    expect(getAddOnType({ renovation_type: 'AFS Add-on' })).toBe('afs');
    expect(getAddOnType({ parent_quote_id: 'p', service_total: -10 })).toBe('credit');
    expect(getAddOnType({ parent_quote_id: 'p', service_total: 10 })).toBe('addon');
    expect(getAddOnType({})).toBeNull();
    expect(getAddOnType(null)).toBeNull();
  });

  it('formatCurrency drops the $ and formats en-CA; generateQuoteNumber prefixes TC', () => {
    expect(formatCurrency(1234.5)).toBe('1,234.50');
    expect(formatCurrency(null)).toBe('0.00');
    expect(generateQuoteNumber('L-1')).toBe('TC-L-1');
    expect(generateQuoteNumber()).toMatch(/^TC-\d{8}-\d{4}$/);
  });
});
