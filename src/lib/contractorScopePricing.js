/**
 * Subcontractor scope pricing lookups.
 *
 * A SubcontractorScopePrice row holds one subcontractor's custom price for one
 * catalog service and one trade scope. Quote scope pricing and job/trade
 * assignment resolve through these helpers so an override always wins and the
 * standard catalog price stays the fallback.
 */

export const SCOPE_TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

const CATALOG_FIELD = { Labour: 'labour', Plumbing: 'plumbing', Electrical: 'electrical', HVAC: 'hvac' };

const norm = (v) => String(v ?? '').trim().toLowerCase();

/** Build a lookup for O(1) override resolution from a list of override rows. */
export function buildScopePriceIndex(rows = []) {
  const byServiceNumber = new Map();
  const byLineItem = new Map();
  (rows || []).forEach(row => {
    if (!row || !SCOPE_TRADES.includes(row.trade)) return;
    if (row.custom_price === null || row.custom_price === undefined || row.custom_price === '') return;
    const price = Number(row.custom_price);
    if (!Number.isFinite(price)) return;
    const sub = norm(row.subcontractor_name);
    if (!sub) return;
    if (row.service_number) byServiceNumber.set(`${sub}|${norm(row.service_number)}|${row.trade}`, price);
    if (row.line_item) byLineItem.set(`${sub}|${norm(row.line_item)}|${row.trade}`, price);
  });
  return { byServiceNumber, byLineItem };
}

/** The contractor's custom price for a quote line item + trade, or null when none. */
export function findContractorScopePrice(index, contractorName, item, trade) {
  if (!index || !contractorName || !item) return null;
  const sub = norm(contractorName);
  const serviceNumber = item.service_number ?? item.serviceNumber;
  if (serviceNumber) {
    const hit = index.byServiceNumber.get(`${sub}|${norm(serviceNumber)}|${trade}`);
    if (hit != null) return hit;
  }
  const lineItem = item.line_item_name || item.line_item;
  if (lineItem) {
    const hit = index.byLineItem.get(`${sub}|${norm(lineItem)}|${trade}`);
    if (hit != null) return hit;
  }
  return null;
}

/**
 * Scope-price patch to merge into a ServiceLineItem update: the contractor's
 * override for this trade when one exists, otherwise nothing (standard price
 * stays untouched).
 */
export function contractorScopePricePatch(index, contractorName, item, trade) {
  const price = findContractorScopePrice(index, contractorName, item, trade);
  if (price == null) return {};
  return { scope_labour_prices: { ...(item.scope_labour_prices || {}), [trade]: price } };
}

/** Standard catalog scope price for a trade, shown next to the override input. */
export function standardScopePrice(catalogItem, trade) {
  const field = CATALOG_FIELD[trade];
  return field ? Number(catalogItem?.[field] || 0) : 0;
}