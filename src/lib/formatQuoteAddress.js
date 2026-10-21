// Joins the quote's street address with its city and postal code, skipping any
// that are missing. Falls back to just the address when city/postal are blank.
export function formatQuoteAddress(quote) {
  if (!quote) return '';
  return [quote.customer_address, quote.customer_city, quote.customer_postal_code]
    .map(v => (v || '').toString().trim())
    .filter(Boolean)
    .join(', ');
}

// Full job address for display: street, city, province and postal code, skipping
// any part that is missing or already carried inside a previous part (some
// addresses arrive pre-joined, e.g. "15478 KILMORE PL SURREY, BC V3S 6N3").
export function formatQuoteFullAddress(quote) {
  if (!quote) return '';
  const parts = [
    quote.customer_address,
    quote.customer_city,
    quote.customer_province || quote.region,
    quote.customer_postal_code,
  ];
  const kept = [];
  const seen = [];
  for (const raw of parts) {
    const value = (raw || '').toString().trim();
    if (!value) continue;
    const lower = value.toLowerCase();
    if (seen.some(s => s.includes(lower))) continue;
    kept.push(value);
    seen.push(lower);
  }
  return kept.join(', ');
}