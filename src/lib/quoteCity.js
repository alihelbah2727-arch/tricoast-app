// Resolve the job's city for display.
// Stored city first (Quote.customer_city, then the source Lead's city), and for
// older quotes that never stored one, the city segment of the formatted address
// (e.g. "5836 Tenth Line West, Mississauga, ON" -> "Mississauga").
export function resolveQuoteCity(quote, lead) {
  const stored = (quote?.customer_city || lead?.city || '').trim();
  if (stored) return stored;
  const address = (quote?.customer_address || lead?.address || '').trim();
  const parts = address.split(',').map(p => p.trim()).filter(Boolean);
  // Only infer when the address ends with province / postal code.
  return parts.length >= 3 ? parts[parts.length - 2] : '';
}

export default resolveQuoteCity;