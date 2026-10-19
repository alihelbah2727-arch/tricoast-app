/**
 * Shared utility to resolve the display description for a service line item
 * for a given trade. Used by ScopePanel, ScopeSection, and buildTradeScopeHtml.
 *
 * Priority for Plumbing / Electrical / HVAC:
 * 1. Trade-specific Service Catalog description (plumbing_description,
 *    electrical_description, hvac_description) — always wins when it exists so
 *    the scope document reflects the catalog description for that trade.
 * 2. scope_description JSON keyed by trade (manual override) — fallback when no
 *    catalog trade description exists.
 * 3. Generic description or line_item_name as final fallback.
 *
 * Priority for Labour (unchanged):
 * 1. scope_description JSON keyed by trade
 * 2. labour_description
 * 3. Generic description or line_item_name
 */
export function getScopeDesc(s, trade) {
  // Plumbing / Electrical / HVAC: the Service Catalog trade-specific
  // description always takes priority over a manual scope override.
  if (trade === 'Plumbing' && s.plumbing_description) return s.plumbing_description;
  if (trade === 'Electrical' && s.electrical_description) return s.electrical_description;
  if (trade === 'HVAC' && s.hvac_description) return s.hvac_description;

  if (s.scope_description) {
    try {
      const parsed = typeof s.scope_description === 'string'
        ? JSON.parse(s.scope_description)
        : s.scope_description;
      if (parsed[trade]) return parsed[trade];
    } catch {}
  }
  if (trade === 'Labour' && s.labour_description) return s.labour_description;
  return s.description || s.line_item_name || '';
}

/**
 * Determine which trade an item belongs to, matching ScopePanel's getTradeItems logic.
 * Returns the first trade that claims this item, or null.
 */
export function getItemTrade(item) {
  const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];
  const cat = item.service_type || item.category || '';

  // Explicit scope assignment
  if (item.assigned_scopes?.length > 0) return item.assigned_scopes[0];

  // Route by scope_labour_prices — pick the trade with the highest price
  const prices = item.scope_labour_prices || {};
  const byPrice = TRADES.filter(t => (prices[t] || 0) > 0)
    .sort((a, b) => (prices[b] || 0) - (prices[a] || 0));
  if (byPrice.length > 0) return byPrice[0];

  // Exact category match
  if (TRADES.includes(cat)) return cat;

  // Default fallback to Labour
  return 'Labour';
}