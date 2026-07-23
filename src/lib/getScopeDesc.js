/**
 * Shared utility to resolve the display description for a service line item
 * for a given trade. Used by ScopePanel, ScopeSection, and buildTradeScopeHtml.
 *
 * Priority:
 * 1. scope_description JSON keyed by trade (e.g. { Labour: "...", Plumbing: "..." })
 * 2. Trade-specific description field (plumbing_description, electrical_description, etc.)
 * 3. Generic description or line_item_name as final fallback
 */
export function getScopeDesc(s, trade) {
  // 1. Explicit per-trade scope_description (set via Scope Panel editor) — highest priority
  if (s.scope_description) {
    try {
      const parsed = typeof s.scope_description === 'string'
        ? JSON.parse(s.scope_description)
        : s.scope_description;
      if (parsed[trade]) return parsed[trade];
    } catch {}
  }
  // 2. User-edited description on the line item — takes priority over catalog trade-specific fields
  if (s.description) return s.description;
  // 3. Catalog trade-specific description fields (fallback when no user edit)
  if (trade === 'Plumbing' && s.plumbing_description) return s.plumbing_description;
  if (trade === 'Electrical' && s.electrical_description) return s.electrical_description;
  if (trade === 'HVAC' && s.hvac_description) return s.hvac_description;
  if (trade === 'Labour' && s.labour_description) return s.labour_description;
  return s.line_item_name || '';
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