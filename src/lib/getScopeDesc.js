/**
 * Shared utility to resolve the display description for a service line item
 * for a given trade. Used by ScopePanel, ScopeSection, and buildTradeScopeHtml.
 *
 * Priority (all trades):
 * 1. scope_description JSON keyed by trade — the per-trade manual override
 *    edited and saved by Scheduling. This MUST win over the catalog copy so
 *    the scope preview/PDF sent to subcontractors reflects the saved edit
 *    rather than the stale catalog description stamped at quote-build time.
 * 2. Trade-specific Service Catalog description (plumbing_description,
 *    electrical_description, hvac_description) — fallback when no override
 *    exists, so scope documents still pull the catalog's current trade wording.
 * 3. labour_description (Labour trade fallback).
 * 4. Generic description or line_item_name as final fallback.
 */
export function getScopeDesc(s, trade) {
  // The scheduling-edited per-trade override always wins — without this,
  // a saved description edit is silently dropped from the scope preview/PDF
  // because the catalog trade description used to take priority.
  if (s.scope_description) {
    try {
      const parsed = typeof s.scope_description === 'string'
        ? JSON.parse(s.scope_description)
        : s.scope_description;
      if (parsed[trade]) return parsed[trade];
    } catch {}
  }

  // Trade-specific Service Catalog description as the fallback.
  if (trade === 'Plumbing' && s.plumbing_description) return s.plumbing_description;
  if (trade === 'Electrical' && s.electrical_description) return s.electrical_description;
  if (trade === 'HVAC' && s.hvac_description) return s.hvac_description;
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

  // An AFS adjustment line belongs to the trade the ORIGINAL job credited
  const afsOriginal = item._afs_original_trade_prices;
  if (afsOriginal) {
    const priced = TRADES.filter(t => afsOriginal[t] !== undefined);
    if (priced.length > 0) return priced[0];
  }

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