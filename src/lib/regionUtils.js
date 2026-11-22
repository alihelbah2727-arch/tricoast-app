/**
 * Maps sub-regions to their parent pricing region.
 * Sub-regions can have their own catalog entries (Option 1: catalog-level differentiation).
 * If no sub-region-specific entry exists, the parent region pricing is used as a fallback.
 */
export const REGION_TO_PRICING_REGION = {
  // Alberta sub-regions
  'calgary': 'alberta',
  'edmonton': 'alberta',
  'red deer': 'alberta',
  // British Columbia sub-regions
  'vancouver - mainland': 'british columbia',
  'victoria': 'british columbia',
  'kelowna': 'british columbia',
  // Ontario sub-regions
  'gta': 'ontario',
  'ottawa': 'ontario',
  // Quebec sub-regions
  'montreal': 'quebec',
  'quebec city': 'quebec',
};

/**
 * Returns the parent pricing region for a given sub-region string.
 * If not a sub-region, returns the region itself.
 */
export function getPricingRegion(region) {
  if (!region) return '';
  const key = region.trim().toLowerCase();
  return REGION_TO_PRICING_REGION[key] || key;
}

/**
 * Returns a display-ready parent region for a given raw region string.
 * Consolidates sub-regions (Calgary/Edmonton → Alberta, GTA → Ontario, etc.)
 * and title-cases the result for chart/table labels.
 */
export function getDisplayRegion(region) {
  if (!region) return '';
  const pricing = getPricingRegion(region);
  return pricing.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

/**
 * Returns true if a catalog item's region matches the quote's region.
 * Priority: exact sub-region match > parent region match > "all" wildcard.
 * This allows sub-regions to have their own specific pricing in the catalog,
 * while falling back to the parent region pricing if no specific entry exists.
 */
export function regionMatches(catalogRegion, quoteRegion) {
  if (!catalogRegion || !quoteRegion) return true;
  const catalogNorm = catalogRegion.trim().toLowerCase();
  const quoteNorm = quoteRegion.trim().toLowerCase();
  const quotePricing = getPricingRegion(quoteRegion);

  return (
    catalogNorm === 'all' ||
    catalogNorm === quoteNorm ||        // exact sub-region match (e.g. catalog: "Montreal", quote: "Montreal")
    catalogNorm === quotePricing        // parent region fallback (e.g. catalog: "Quebec", quote: "Montreal")
  );
}

/**
 * True if a catalog row matches the quote's region. Quebec has no dedicated
 * service catalog, so Quebec quotes also match Ontario catalog rows — letting
 * Quebec quotes pull every Ontario service for the selected renovation type.
 */
export function regionMatchesWithFallback(catalogRegion, quoteRegion) {
  if (regionMatches(catalogRegion, quoteRegion)) return true;
  const isQuebec = (r) => {
    if (!r) return false;
    const k = r.trim().toLowerCase();
    return ['quebec', 'québec', 'qc', 'montreal', 'montréal', 'quebec city', 'québec city'].includes(k);
  };
  return isQuebec(quoteRegion) && regionMatches(catalogRegion, 'Ontario');
}