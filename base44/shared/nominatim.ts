// Shared Nominatim address-lookup helpers used by suggestAddresses and bulkFillLeadLocations.
// Plain module — no Deno.serve; import from functions.

export const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';

export const PROVINCES: Record<string, string> = {
  Ontario: 'ON', 'British Columbia': 'BC', Alberta: 'AB', Quebec: 'QC', 'Québec': 'QC', Manitoba: 'MB',
  Saskatchewan: 'SK', 'Nova Scotia': 'NS', 'New Brunswick': 'NB',
  'Newfoundland and Labrador': 'NL', 'Prince Edward Island': 'PE',
};

const ABBREVIATIONS: Record<string, string> = {
  st: 'street', ave: 'avenue', av: 'avenue', rd: 'road', dr: 'drive', blvd: 'boulevard', ct: 'court',
  cres: 'crescent', pl: 'place', ln: 'lane', pkwy: 'parkway', hwy: 'highway', cir: 'circle', terr: 'terrace',
  w: 'west', e: 'east', n: 'north', s: 'south',
};

export function expandQuery(q: string): string {
  return q
    .replace(/,/g, ' , ')
    .split(/\s+/)
    .map((w) => ABBREVIATIONS[w.toLowerCase().replace(/\.$/, '')] || w)
    .join(' ')
    .replace(/\s+,/g, ',')
    .trim();
}

export interface ParsedAddress {
  label: string;
  city: string;
  postcode: string;
  province: string;
}

export function parseAddress(item: any): ParsedAddress {
  const a = item.address || {};
  const street = [a.house_number, a.road].filter(Boolean).join(' ').trim();
  const city = a.city || a.town || a.village || a.municipality || a.suburb || a.county || '';
  const prov = PROVINCES[a.state] || a.state || '';
  const head = street || a.amenity || a.building || (item.name || '').toString();
  const label = [head, city, [prov, a.postcode].filter(Boolean).join(' ')]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join(', ');
  return { label, city: (city || '').trim(), postcode: (a.postcode || '').trim(), province: (prov || '').trim() };
}

export async function searchNominatim(q: string, limit = 6): Promise<any[]> {
  const url = `${NOMINATIM_URL}?format=json&limit=${limit}&addressdetails=1&countrycodes=ca&q=${encodeURIComponent(q)}`;
  const resp = await fetch(url, { headers: { 'User-Agent': 'TriCoast-OS/1.0 (tricoast-os.base44.app)' } });
  if (!resp.ok) return [];
  const data: any = await resp.json();
  return Array.isArray(data) ? data : [];
}

export function normalizePostal(raw: string): string {
  if (!raw) return '';
  const upper = raw.toUpperCase().replace(/\s+/g, '');
  const m = upper.match(/^([A-Z]\d[A-Z])(\d[A-Z]\d)$/);
  return m ? `${m[1]} ${m[2]}` : upper;
}