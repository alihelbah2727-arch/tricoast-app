// AFS add-on trade scope pricing.
//
// An AFS add-on records its service changes as adjustment ServiceLineItems whose
// own price is the change-order delta ("Service adjustment — X", "Removed
// service — X"). Those lines carry no trade of their own, so a trade scope
// document must credit them to the trade the ORIGINAL job credited the service
// to, priced at that original job's saved trade scope price — never at the AFS
// line's own delta, and never in the Labour catch-all. A removal keeps its
// credit (negative) direction.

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

/**
 * The trades the ORIGINAL job's scope documents credited this line to, using
 * the same routing the Scope panel applies: explicit scope assignment first,
 * then a trade-specific scope price, then the line's trade category, and only
 * then the Labour catch-all for a line with no trade of its own.
 */
const originalLineTrades = (line) => {
  const prices = line?.scope_labour_prices || {};
  const priced = TRADES.filter((trade) => hasScoped(prices[trade]) && Number(prices[trade]) !== 0);
  const assigned = (Array.isArray(line?.assigned_scopes) ? line.assigned_scopes : [])
    .filter((trade) => TRADES.includes(trade));

  if (assigned.length) {
    const overlap = priced.filter((trade) => assigned.includes(trade));
    return overlap.length ? overlap : assigned;
  }
  if (priced.length) return priced;

  const category = line?.service_type || line?.category || '';
  if (TRADES.includes(category)) return [category];
  return ['Labour'];
};

/**
 * The original job's saved trade scope prices for this line, keyed by trade —
 * only the trades that line was actually credited to. A trade with no saved
 * scope price falls back to the line's unit price, exactly as that trade's
 * scope document priced it; a custom line is never priced from there.
 */
const originalTradeAmounts = (parent) => {
  const quantity = Number(parent?.quantity) || 1;
  const scopedPrices = parent?.scope_labour_prices || {};
  const amounts = {};
  for (const trade of originalLineTrades(parent)) {
    const scoped = scopedPrices[trade];
    const unit = hasScoped(scoped)
      ? (Number(scoped) || 0)
      : (parent?.is_custom ? 0 : (Number(parent?.unit_price) || 0));
    amounts[trade] = (unit * quantity) || 0;
  }
  return amounts;
};

/**
 * Returns the scope-document copy of `services` with every AFS service
 * adjustment line carrying the original job's trade pricing for the trades that
 * job credited. Lines that are not AFS adjustments — or whose original service
 * is no longer on the parent — are returned untouched.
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
    const prices = {};
    for (const [trade, amount] of Object.entries(originalTradeAmounts(original))) {
      prices[trade] = (sign * Math.abs(amount)) || 0;
    }
    return { ...s, _afs_original_trade_prices: prices };
  });
}