/**
 * Catalog scope pricing for a selected line item.
 *
 * A catalog service prices a line three ways: the unit price, the wording, and
 * the trade scope prices (Labour / Plumbing / Electrical / HVAC). The scope
 * prices are what route the line into trade scope documents, so a line that has
 * a unit price but no scope prices silently drops out of every scope. That is
 * what happened to lines loaded from a quote template (templates only stored the
 * unit price) and to lines copied from another quote.
 *
 * These helpers resolve a line name against catalog rows for the quote's own
 * renovation type and region, and turn the matching row into the scope fields a
 * line item stores.
 */
import { labelKey } from '@/lib/dedupeLabels';
import { effectiveRenoType } from '@/lib/quoteUtils';
import { regionMatchesWithFallback } from '@/lib/regionUtils';

export const SCOPE_TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

/** Whether a line's scope prices carry any trade at all. */
export function hasScopePricing(prices) {
  return SCOPE_TRADES.some((trade) => num(prices?.[trade]) > 0);
}

/** The scope fields a line item takes from its catalog row (null when unpriced). */
export function scopeFieldsFromCatalog(row) {
  if (!row) return null;
  const prices = {
    Labour: num(row.labour),
    Plumbing: num(row.plumbing),
    Electrical: num(row.electrical),
    HVAC: num(row.hvac),
  };
  const trades = SCOPE_TRADES.filter((trade) => prices[trade] > 0);
  if (!trades.length) return null;
  return {
    scope_labour_prices: prices,
    assigned_scopes: trades,
    service_number: row.service_number ? String(row.service_number) : '',
  };
}

/**
 * The catalog row a line belongs to: same service name, the quote's renovation
 * type, and the quote's region (with the Quebec → Ontario fallback). A row that
 * carries scope pricing wins over an unpriced duplicate, and the quote's own
 * region wins over a fallback region.
 */
export function pickCatalogRow(rows = [], { name, serviceType = '', renovationType = '', region = '' } = {}) {
  const wanted = labelKey(name);
  if (!wanted) return null;
  const reno = renovationType ? effectiveRenoType(renovationType) : '';
  const match = (row, typeRequired) => {
    if (labelKey(row.line_item) !== wanted) return false;
    if (typeRequired && serviceType && labelKey(row.title) !== labelKey(serviceType)) return false;
    const renoOk = !row.renovation_type || row.renovation_type === 'All' || !reno || row.renovation_type === reno;
    return renoOk && regionMatchesWithFallback(row.region, region);
  };
  // The line's own service section first; a line whose stored section no longer
  // matches its catalog entry still resolves on the name alone.
  let candidates = (rows || []).filter((row) => match(row, true));
  if (!candidates.length) candidates = (rows || []).filter((row) => match(row, false));
  if (!candidates.length) return null;
  const quoteRegion = String(region || '').trim().toLowerCase();
  const score = (row) => (hasScopePricing({
    Labour: row.labour,
    Plumbing: row.plumbing,
    Electrical: row.electrical,
    HVAC: row.hvac,
  }) ? 2 : 0) + (String(row.region || '').trim().toLowerCase() === quoteRegion ? 1 : 0);
  return [...candidates].sort((a, b) => score(b) - score(a))[0];
}