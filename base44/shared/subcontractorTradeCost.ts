// Shared subcontractor trade-cost rules. Used by getSubcontractorPayables (Finance
// payables) and getSubcontractorInvoicing (subcontractor invoice reconciliation) so
// both screens measure a job's trade cost from the same scope pricing.

// Trades that carry a stored subcontractor price on a service line item.
export const TRADE_SCOPES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];
// Same $750 trade minimum the Scheduling scope editor and Reporting apply.
export const TRADE_MINIMUM = 750;
export const MINIMUM_TRADES = ['Plumbing', 'Electrical', 'HVAC'];

export const normalizeName = (value: any) => String(value || '').replace(/\s+/g, ' ').trim();
export const nameKey = (value: any) => normalizeName(value).toLowerCase();

export const emptyTradeTotals = () => {
  const acc: Record<string, number> = {};
  TRADE_SCOPES.forEach((trade) => { acc[trade] = 0; });
  return acc;
};

// Adds one line item's per-trade cost (base price × quantity, plus the 25%
// management fee when the line carries it) to a job's trade totals.
export function addLineCost(tradeTotalsByJob: any, jobId: string, line: any, feeTotalsByJob?: any) {
  const prices = line?.scope_labour_prices || {};
  const quantity = Number(line?.quantity) || 1;
  const hasFee = line?.include_management_fee === true;
  if (!tradeTotalsByJob[jobId]) tradeTotalsByJob[jobId] = emptyTradeTotals();
  const totals = tradeTotalsByJob[jobId];
  if (feeTotalsByJob && !feeTotalsByJob[jobId]) feeTotalsByJob[jobId] = emptyTradeTotals();
  const fees = feeTotalsByJob ? feeTotalsByJob[jobId] : null;
  TRADE_SCOPES.forEach((trade) => {
    const unit = Number(prices[trade]) || 0;
    if (unit <= 0) return;
    const base = unit * quantity;
    const fee = hasFee ? base * 0.25 : 0;
    totals[trade] += base + fee;
    if (fees) fees[trade] += fee;
  });
}

// Applies the trade minimums to a job's trade totals in place.
export function applyTradeMinimums(tradeTotalsByJob: any) {
  Object.values(tradeTotalsByJob || {}).forEach((totals: any) => {
    MINIMUM_TRADES.forEach((trade) => {
      if (totals[trade] > 0 && totals[trade] < TRADE_MINIMUM) totals[trade] = TRADE_MINIMUM;
    });
  });
}

// Tax applied to a trade scope document, matching the scope PDF: GST in Alberta,
// PST+GST in BC, otherwise the quote's own rate (13% HST by default).
export function taxInfoForQuote(quote: any) {
  const region = quote?.region;
  if (['Alberta', 'Calgary', 'Edmonton'].includes(region)) return { rate: 5, label: 'GST' };
  if (region === 'British Columbia') return { rate: 12, label: 'PST+GST' };
  const rate = Number(quote?.tax_rate);
  return { rate: rate > 0 ? rate : 13, label: 'HST' };
}

// A quote's own customer-facing value (manual override wins, as everywhere else).
export const effectiveTotal = (quote: any) => {
  const override = quote?.manual_total_override;
  if (override !== null && override !== undefined && Number(override) !== 0) return Number(override);
  return Number(quote?.total) || 0;
};

// Walks AFS add-ons / add-on contracts up to the true main job they belong to.
export function resolveRootJobId(quote: any, quoteById: Map<string, any>) {
  let current = quote;
  const seen = new Set([quote?.id]);
  while (current?.parent_quote_id && quoteById.has(current.parent_quote_id) && !seen.has(current.parent_quote_id)) {
    seen.add(current.parent_quote_id);
    current = quoteById.get(current.parent_quote_id);
  }
  return current?.id || quote?.id;
}