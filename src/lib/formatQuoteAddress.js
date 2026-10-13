// Joins the quote's street address with its city and postal code, skipping any
// that are missing. Falls back to just the address when city/postal are blank.
export function formatQuoteAddress(quote) {
  if (!quote) return '';
  return [quote.customer_address, quote.customer_city, quote.customer_postal_code]
    .map(v => (v || '').toString().trim())
    .filter(Boolean)
    .join(', ');
}