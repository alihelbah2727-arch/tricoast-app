import { describe, it, expect } from 'vitest';
import { applyOriginalTradePricing } from '@/lib/afsTradePricing';
import { buildTradeScopeHtml } from '@/lib/buildTradeScopeHtml';

const quote = { customer_name: 'Test', quote_number: 'TC-1', renovation_type: 'AFS Add-on', parent_quote_id: 'p1', tax_rate: 13 };

// Original job: a plumbing service split across two trades at the trade price.
const originalService = {
  id: 'p-s1', line_item_name: 'Rough-in plumbing', quantity: 1, unit_price: 2000,
  scope_labour_prices: { Plumbing: 700, Labour: 300 },
};

// Original job: a plumbing service with no trade split — it only ever sat in
// the Plumbing scope, at its unit price.
const plumbingOnly = {
  id: 'p-s2', line_item_name: 'Replace shut-off valve', quantity: 1, unit_price: 480,
  service_type: 'Plumbing',
};

const removedAdjustment = {
  id: 'a1', category: 'AFS Service Adjustment', service_type: 'AFS Service Adjustment',
  line_item_name: 'Removed service — Rough-in plumbing', description: 'Removed service — Rough-in plumbing',
  quantity: 1, unit_price: -2000, total_price: -2000,
};

const removedPlumbingOnly = {
  id: 'a3', category: 'AFS Service Adjustment', service_type: 'AFS Service Adjustment',
  line_item_name: 'Removed service — Replace shut-off valve', description: 'Removed service — Replace shut-off valve',
  quantity: 1, unit_price: -480, total_price: -480,
};

const addedService = {
  id: 'a2', category: 'AFS Service Adjustment', service_type: 'AFS Service Adjustment',
  line_item_name: 'Added service — New faucet install', description: 'Added service — New faucet install',
  quantity: 1, unit_price: 450, total_price: 450,
};

describe('AFS trade scope pricing', () => {
  it('credits the original trade prices for a removed service, keeping the credit sign', () => {
    const [priced] = applyOriginalTradePricing([removedAdjustment], [originalService]);
    expect(priced._afs_original_trade_prices).toEqual({ Plumbing: -700, Labour: -300 });
  });

  it('credits only the trade the original job used, using its original scope price', () => {
    const [priced] = applyOriginalTradePricing([removedPlumbingOnly], [plumbingOnly]);
    expect(priced._afs_original_trade_prices).toEqual({ Plumbing: -480 });
  });

  it('leaves added services and non-AFS lines untouched', () => {
    const result = applyOriginalTradePricing([addedService, originalService], [originalService]);
    expect(result[0]).toBe(addedService);
    expect(result[1]).toBe(originalService);
  });

  it('prices the trade document from the original trade price, not the AFS line price', () => {
    const priced = applyOriginalTradePricing([removedAdjustment], [originalService]);
    const html = buildTradeScopeHtml(quote, priced, 'Plumbing', { showLineAmounts: true });
    expect(html).toContain('-$700.00');
    expect(html).not.toContain('-$2,000.00');
  });
});