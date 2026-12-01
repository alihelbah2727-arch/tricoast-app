import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { addressVariants } from '../../shared/addressVariants.ts';
import { isInCanada } from '../../shared/geoBounds.ts';

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
const MAX_PER_CALL = 20;
const DELAY_MS = 1100;

function normalizeAddress(a: any): string {
  return (a || '').toString().trim().toLowerCase().replace(/\s+/g, ' ');
}

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const raw: any[] = Array.isArray(body?.addresses) ? body.addresses : [];
    const seen = new Set<string>();
    const unique: { raw: string; key: string }[] = [];
    for (const a of raw) {
      if (typeof a !== 'string' || !a.trim()) continue;
      const key = normalizeAddress(a);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      unique.push({ raw: a, key });
    }
    if (!unique.length) return Response.json({ results: [] });

    const cache: Record<string, { lat: number; lng: number }> = {};
    const staleRowIds: Record<string, string> = {};
    try {
      const cached = await base44.asServiceRole.entities.GeocodeCache.filter({
        address_key: { $in: unique.map((u) => u.key) },
      });
      for (const c of cached || []) {
        if (typeof c.lat === 'number' && typeof c.lng === 'number') {
          // A stored point outside Canada is a bad match from an earlier lookup (a
          // same-named place abroad). It is not trusted; the address is looked up
          // again below and that same row is corrected in place — nothing is deleted.
          if (isInCanada(c.lat, c.lng)) cache[c.address_key] = { lat: c.lat, lng: c.lng };
          else staleRowIds[c.address_key] = c.id;
        }
      }
    } catch (e) {
      /* cache miss is non-fatal */
    }

    const uncached = unique.filter((u) => !cache[u.key]).slice(0, MAX_PER_CALL);
    for (const u of uncached) {
      // Try the address as typed, then simpler variants (no unit prefix, no postal code, + Canada).
      for (const variant of addressVariants(u.raw).slice(0, 6)) {
        try {
          const url = `${NOMINATIM_URL}?format=json&limit=1&countrycodes=ca&q=${encodeURIComponent(variant)}`;
          const resp = await fetch(url, {
            headers: { 'User-Agent': 'TriCoast-OS/1.0 (tricoast-os.base44.app)' },
          });
          if (resp.ok) {
            const data: any = await resp.json();
            if (Array.isArray(data) && data.length && data[0].lat && data[0].lon) {
              const lat = parseFloat(data[0].lat);
              const lng = parseFloat(data[0].lon);
              // Only a Canadian point is accepted — anything else is a wrong match
              // and would send the job to a store thousands of km away.
              if (!isInCanada(lat, lng)) continue;
              cache[u.key] = { lat, lng };
              try {
                if (staleRowIds[u.key]) {
                  await base44.asServiceRole.entities.GeocodeCache.update(staleRowIds[u.key], {
                    lat,
                    lng,
                    source: 'nominatim',
                  });
                } else {
                  await base44.asServiceRole.entities.GeocodeCache.create({
                    address_key: u.key,
                    lat,
                    lng,
                    source: 'nominatim',
                  });
                }
              } catch {
                /* ignore duplicate / create error */
              }
            }
          }
        } catch {
          /* skip individual geocode failure */
        }
        await new Promise((r) => setTimeout(r, DELAY_MS));
        if (cache[u.key]) break;
      }
    }

    const results = unique.map((u) => ({
      address: u.raw,
      key: u.key,
      ...(cache[u.key] || {}),
    }));
    return Response.json({ results });
  } catch (error) {
    console.error('geocodeAddresses error:', (error as any)?.message);
    return Response.json({ error: (error as any)?.message || 'error' }, { status: 500 });
  }
}