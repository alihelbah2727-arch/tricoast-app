// New UI: "Get directions" to a job. Opens Google Maps directions to the job's address in a
// new tab (the app already links addresses to Google Maps on the Leads screens). The start
// point is left for the map to fill in from wherever the person is.
export function jobAddress(quote) {
  return [quote?.customer_address, quote?.customer_city, quote?.region, quote?.customer_postal_code]
    .map((v) => String(v || '').trim()).filter(Boolean).join(', ');
}

export function directionsUrl(quote) {
  if (!String(quote?.customer_address || '').trim()) return '';
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(jobAddress(quote))}`;
}
