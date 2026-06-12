/**
 * Maps a user-facing region (e.g. "Calgary", "Edmonton") to the
 * pricing region stored in the service catalog (e.g. "Alberta").
 */
export const REGION_TO_PRICING_REGION = {
  'calgary': 'alberta',
  'edmonton': 'alberta',
};

/**
 * Returns the pricing region for a given region string.
 * Calgary and Edmonton both resolve to Alberta pricing.
 */
export function getPricingRegion(region) {
  if (!region) return '';
  const key = region.trim().toLowerCase();
  return REGION_TO_PRICING_REGION[key] || key;
}

/**
 * Returns true if a catalog item's region matches the quote's region,
 * accounting for Calgary/Edmonton → Alberta mapping.
 */
export function regionMatches(catalogRegion, quoteRegion) {
  if (!catalogRegion || !quoteRegion) return true;
  const catalogNorm = catalogRegion.trim().toLowerCase();
  const quoteNorm = quoteRegion.trim().toLowerCase();
  const quotePricing = getPricingRegion(quoteRegion);

  return (
    catalogNorm === 'all' ||
    catalogNorm === quoteNorm ||
    catalogNorm === quotePricing ||
    catalogNorm.includes(quoteNorm) ||
    quoteNorm.includes(catalogNorm) ||
    catalogNorm.includes(quotePricing) ||
    quotePricing.includes(catalogNorm)
  );
}