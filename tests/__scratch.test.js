import { it } from 'vitest';
import { applyOriginalTradePricing } from '@/lib/afsTradePricing';
import { buildTradeScopeHtml } from '@/lib/buildTradeScopeHtml';

const quote = { customer_name: 'Test', quote_number: 'TC-1', renovation_type: 'AFS Add-on', parent_quote_id: 'p1', tax_rate: 13 };
const adj = { id: 'a1', category: 'AFS Service Adjustment', service_type: 'AFS Service Adjustment', line_item_name: 'Service adjustment — Custom thing', quantity: 1, unit_price: 100, total_price: 100 };

it('scratch', () => {
  const custom = { id: 'p-c', line_item_name: 'Custom thing', quantity: 1, unit_price: 100, is_custom: true, service_type: '' };
  const [c] = applyOriginalTradePricing([adj], [custom]);
  console.log('GAP1 prices', JSON.stringify(c._afs_original_trade_prices));
  for (const trade of ['Plumbing', 'Labour', 'Electrical', 'HVAC']) {
    const html = buildTradeScopeHtml(quote, [c], trade, { showLineAmounts: true });
    console.log('GAP1', trade, 'hasLine=', html.includes('Custom thing'), 'snippet=', (html.match(/\$[-\d,]+\.\d\d/g) || []).join(' '));
  }

  const [u] = applyOriginalTradePricing([adj], [{ id: 'p-x', line_item_name: 'Something else', unit_price: 999 }]);
  console.log('GAP2 same-object=', u === adj, 'prices=', JSON.stringify(u._afs_original_trade_prices));
  for (const trade of ['Plumbing', 'Labour']) {
    const html = buildTradeScopeHtml(quote, [u], trade, { showLineAmounts: true });
    console.log('GAP2', trade, 'hasLine=', html.includes('Custom thing'), 'money=', (html.match(/\$[-\d,]+\.\d\d/g) || []).join(' '));
  }
  console.log(JSON.stringify({ quoteKeys: Object.keys(quote) }));
});
