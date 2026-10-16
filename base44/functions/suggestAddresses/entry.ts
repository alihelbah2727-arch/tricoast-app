import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';

const PROVINCES: Record<string, string> = {
  Ontario: 'ON', 'British Columbia': 'BC', Alberta: 'AB', Quebec: 'QC', 'Québec': 'QC', Manitoba: 'MB',
  Saskatchewan: 'SK', 'Nova Scotia': 'NS', 'New Brunswick': 'NB',
  'Newfoundland and Labrador': 'NL', 'Prince Edward Island': 'PE',
};

// Nominatim matches whole words, so expand common abbreviations before searching.
const ABBREVIATIONS: Record<string, string> = {
  st: 'street', ave: 'avenue', av: 'avenue', rd: 'road', dr: 'drive', blvd: 'boulevard', ct: 'court',
  cres: 'crescent', pl: 'place', ln: 'lane', pkwy: 'parkway', hwy: 'highway', cir: 'circle', terr: 'terrace',
  w: 'west', e: 'east', n: 'north', s: 'south',
};

function expandQuery(q: string): string {
  return q
    .replace(/,/g, ' , ')
    .split(/\s+/)
    .map((w) => ABBREVIATIONS[w.toLowerCase().replace(/\.$/, '')] || w)
    .join(' ')
    .replace(/\s+,/g, ',')
    .trim();
}

function parseAddress(item: any): { label: string; city: string; postcode: string; province: string } {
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

async function search(q: string): Promise<any[]> {
  const url = `${NOMINATIM_URL}?format=json&limit=6&addressdetails=1&countrycodes=ca&q=${encodeURIComponent(q)}`;
  const resp = await fetch(url, { headers: { 'User-Agent': 'TriCoast-OS/1.0 (tricoast-os.base44.app)' } });
  if (!resp.ok) return [];
  const data: any = await resp.json();
  return Array.isArray(data) ? data : [];
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const q = (body?.query || '').toString().trim();
    if (q.length < 4) return Response.json({ suggestions: [] });

    const expanded = expandQuery(q);
    let items = await search(expanded);
    // Fall back to the raw text when the expanded form finds nothing.
    if (!items.length && expanded.toLowerCase() !== q.toLowerCase()) items = await search(q);

    const seen = new Set<string>();
    const suggestions: { label: string; lat: number; lng: number; city: string; postcode: string; province: string }[] = [];
    for (const it of items) {
      const lat = parseFloat(it.lat);
      const lng = parseFloat(it.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      const parsed = parseAddress(it);
      if (!parsed.label || seen.has(parsed.label.toLowerCase())) continue;
      seen.add(parsed.label.toLowerCase());
      suggestions.push({ ...parsed, lat, lng });
    }
    return Response.json({ suggestions });
  } catch (error) {
    console.error('suggestAddresses error:', (error as any)?.message);
    return Response.json({ suggestions: [] });
  }
}