import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { expandQuery, parseAddress, searchNominatim } from '../../shared/nominatim.ts';

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const q = (body?.query || '').toString().trim();
    if (q.length < 4) return Response.json({ suggestions: [] });

    const expanded = expandQuery(q);
    let items = await searchNominatim(expanded, 6);
    // Fall back to the raw text when the expanded form finds nothing.
    if (!items.length && expanded.toLowerCase() !== q.toLowerCase()) items = await searchNominatim(q, 6);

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