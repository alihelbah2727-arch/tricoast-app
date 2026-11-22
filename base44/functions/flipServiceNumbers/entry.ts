import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

function flipServiceNumber(sn) {
  if (!sn || typeof sn !== 'string') return sn;
  const parts = sn.split('-');
  if (parts.length < 2) return sn;
  return [...parts].reverse().join('-');
}

function needsFlip(sn) {
  if (!sn || typeof sn !== 'string') return false;
  // Must be dash-separated with at least 2 parts
  const parts = sn.split('-');
  if (parts.length < 2) return false;
  // Needs flip if first segment is longer than the last segment
  // e.g. "0011-10-10" -> first="0011"(4) > last="10"(2) => true
  // e.g. "10-10-0011" -> first="10"(2) > last="0011"(4) => false (already correct)
  return parts[0].length > parts[parts.length - 1].length;
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const entity = body.entity || 'Services';
    const region = body.region || null;
    const skip = body.skip || 0;
    const batchSize = 10;

    // Use updated_date ascending to get oldest records (unflipped ones tend to be older)
    let items;
    if (region) {
      items = await base44.asServiceRole.entities[entity].filter({ region }, 'updated_date', batchSize, skip);
    } else {
      items = await base44.asServiceRole.entities[entity].list('updated_date', batchSize, skip);
    }

    let updated = 0;

    for (const item of items) {
      const current = item.service_number != null ? item.service_number.toString() : null;
      if (needsFlip(current)) {
        const flipped = flipServiceNumber(current);
        await base44.asServiceRole.entities[entity].update(item.id, { service_number: flipped });
        await new Promise(r => setTimeout(r, 800));
        updated++;
      }
    }

    const done = items.length < batchSize;
    return Response.json({
      success: true,
      entity,
      region,
      skip,
      processed: items.length,
      updated,
      done,
      nextSkip: skip + items.length,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});