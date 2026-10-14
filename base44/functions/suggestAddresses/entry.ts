import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';

const PHOTON_URL = 'https://photon.komoot.io/api/';

const PROVINCES: Record<string, string> = {
  Ontario: 'ON', 'British Columbia': 'BC', Alberta: 'AB', Quebec: 'QC', Manitoba: 'MB',
  Saskatchewan: 'SK', 'Nova Scotia': 'NS', 'New Brunswick': 'NB',
  'Newfoundland and Labrador': 'NL', 'Prince Edward Island': 'PE',
};

function formatSuggestion(p: any): string {
  const street = [p.housenumber, p.street || (p.housenumber ? '' : p.name)].filter(Boolean).join(' ').trim();
  const city = p.city || p.town || p.village || p.district || p.county || '';
  const prov = PROVINCES[p.state] || p.state || '';
  const head = street || p.name || '';
  return [head, city, [prov, p.postcode].filter(Boolean).join(' ')]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join(', ');
}

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const q = (body?.query || '').toString().trim();
    if (q.length < 3) return Response.json({ suggestions: [] });

    // Bias results toward the user's area when the client sends a map centre.
    const lat = Number(body?.lat);
    const lon = Number(body?.lon);
    const bias = Number.isFinite(lat) && Number.isFinite(lon) ? `&lat=${lat}&lon=${lon}` : '';

    const url = `${PHOTON_URL}?q=${encodeURIComponent(q)}&limit=8&lang=en${bias}`;
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'TriCoast-OS/1.0 (tricoast-os.base44.app)' },
    });
    if (!resp.ok) return Response.json({ suggestions: [] });
    const data: any = await resp.json();

    const seen = new Set<string>();
    const suggestions: { label: string; lat: number; lng: number }[] = [];
    for (const f of data?.features || []) {
      const p = f?.properties || {};
      if (p.countrycode && p.countrycode !== 'CA') continue;
      const coords = f?.geometry?.coordinates;
      if (!Array.isArray(coords)) continue;
      const label = formatSuggestion(p);
      if (!label || seen.has(label.toLowerCase())) continue;
      seen.add(label.toLowerCase());
      suggestions.push({ label, lat: coords[1], lng: coords[0] });
    }
    return Response.json({ suggestions });
  } catch (error) {
    console.error('suggestAddresses error:', (error as any)?.message);
    return Response.json({ suggestions: [] });
  }
}