import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { expandQuery, parseAddress, searchNominatim, normalizePostal } from '../../shared/nominatim.ts';

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const leads: Array<{ id: string; address?: string; region?: string; city?: string; postal_code?: string }> =
      Array.isArray(body?.leads) ? body.leads : [];

    const results: Array<{
      leadId: string;
      city: string;
      postal_code: string;
      status: 'found' | 'not_found' | 'no_address';
      confidence: 'high' | 'low';
    }> = [];

    for (const lead of leads) {
      if (!lead || !lead.id) continue;
      const addr = (lead.address || '').trim();
      if (!addr) {
        results.push({ leadId: lead.id, city: '', postal_code: '', status: 'no_address', confidence: 'low' });
        continue;
      }

      // Only lookup fields that are actually missing.
      const needCity = !(lead.city || '').trim();
      const needPostal = !(lead.postal_code || '').trim();
      if (!needCity && !needPostal) {
        results.push({ leadId: lead.id, city: '', postal_code: '', status: 'not_found', confidence: 'low' });
        continue;
      }

      const expanded = expandQuery(addr);
      let items = await searchNominatim(expanded, 1);
      if (!items.length && expanded.toLowerCase() !== addr.toLowerCase()) items = await searchNominatim(addr, 1);

      if (!items.length) {
        results.push({ leadId: lead.id, city: '', postal_code: '', status: 'not_found', confidence: 'low' });
        continue;
      }

      const parsed = parseAddress(items[0]);
      const city = needCity ? parsed.city : '';
      const postal = needPostal ? normalizePostal(parsed.postcode) : '';
      const gotSomething = (needCity ? !!city : true) && (needPostal ? !!postal : true);
      results.push({
        leadId: lead.id,
        city,
        postal_code: postal,
        status: gotSomething ? 'found' : 'not_found',
        confidence: gotSomething ? 'high' : 'low',
      });

      // Nominatim rate limit: max 1 request per second. Sleep ~1.1s between leads.
      await new Promise((r) => setTimeout(r, 1100));
    }

    return Response.json({ results });
  } catch (error) {
    console.error('bulkFillLeadLocations error:', (error as any)?.message);
    return Response.json({ error: 'Failed to look up locations' }, { status: 500 });
  }
}