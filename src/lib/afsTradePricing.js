// AFS add-on trade scope pricing.
//
// An AFS add-on records its service changes as adjustment ServiceLineItems whose
// own price is the change-order delta ("Service adjustment — X", "Removed
// service — X"). A trade scope document must credit the trade with the price the
// ORIGINAL job carried for that service, not the delta sitting on the AFS line,
// so AFS adjustment lines are re-priced from the parent quote's service lines
// when a scope document is built. A removal keeps its credit (negative) direction.

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

const AFS_SERVICE_PREFIX = /^(?:(?:added|removed)\s+service|service\s+adjustment)\s*[—–-]\s*/i;

export const isAfsAddOnQuote = (quote) =>
  !!quote?.parent_quote_id && quote?.renovation_type === 'AFS Add-on';

/** The original service name an AFS adjustment line was created from. */
export const afsOriginalServiceName = (lineItemName) =>
  String(lineItemName || '').replace(AFS_SERVICE_PREFIX, '').trim();

const isAfsServiceAdjustment = (s) => !!s && (
  s.category === 'AFS Service Adjustment' ||
  s.service_type === 'AFS Service Adjustment' ||
  AFS_SERVICE_PREFIX.test(String(s.line_item_name || ''))
);

const isCreditLine = (s) =>
  /^removed\s+service/i.test(String(s.line_item_name || '')) ||
  Number(s.total_price ?? s.unit_price ?? 0) < 0;

const hasScoped = (v) => v !== undefined && v !== null && v !== '';

// What the original job's trade scope documents charge each trade for the line.
// A line split across trades only carries a price for the trades it was split
// into; a line with no split is priced as a whole (the scope document's own
// fallback), and a custom line is never priced from its quote-builder price.
const originalTradeAmounts = (parent) => {
  const quantity = Number(parent?.quantity) || 1;
  const scopedPrices = parent?.scope_labour_prices || {};
  const split = TRADES.some((trade) => hasScoped(scopedPrices[trade]));
  const amounts = {};
  for (const trade of TRADES) {
    const scoped = scopedPrices[trade];
    if (split) {
      amounts[trade] = hasScoped(scoped) ? (Number(scoped) || 0) * quantity : 0;
    } else {
      amounts[trade] = parent?.is_custom ? 0 : (Number(parent?.unit_price) || 0) * quantity;
    }
  }
  return amounts;
};

/**
 * Returns the scope-document copy of `services` with every AFS service
 * adjustment line carrying the original job's trade pricing. Lines that are not
 * AFS adjustments — or whose original service is no longer on the parent — are
 * returned untouched.
 */
export function applyOriginalTradePricing(services = [], parentServices = []) {
  if (!services?.length || !parentServices?.length) return services;

  const originalByName = new Map();
  for (const parent of parentServices) {
    const key = String(parent?.line_item_name || '').trim().toLowerCase();
    if (key && !originalByName.has(key)) originalByName.set(key, parent);
  }

  return services.map((s) => {
    if (!isAfsServiceAdjustment(s)) return s;
    const original = originalByName.get(afsOriginalServiceName(s.line_item_name).toLowerCase());
    if (!original) return s;
    const sign = isCreditLine(s) ? -1 : 1;
    const amounts = originalTradeAmounts(original);
    const prices = {};
    for (const trade of TRADES) prices[trade] = (sign * Math.abs(amounts[trade])) || 0;
    return { ...s, _afs_original_trade_prices: prices };
  });
}