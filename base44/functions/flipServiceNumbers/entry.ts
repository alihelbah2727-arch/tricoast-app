import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// Flips service_number by reversing dash-separated segments
// e.g. "0832-10-10" -> "10-10-0832"
function flipServiceNumber(sn) {
  if (!sn || typeof sn !== 'string') return sn;
  const parts = sn.split('-');
  if (parts.length < 2) return sn;
  return [...parts].reverse().join('-');
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    // entity: "Services" or "ServiceCatalog", skip: offset into records
    const entity = body.entity || 'Services';
    const skip = body.skip || 0;
    const batchSize = 30;

    const sleep = (ms) => new Promise(r => setTimeout(r, ms));

    const items = await base44.asServiceRole.entities[entity].list('created_date', batchSize, skip);
    let updated = 0;

    for (const item of items) {
      const current = item.service_number != null ? item.service_number.toString() : null;
      const flipped = flipServiceNumber(current);
      if (flipped !== current) {
        await base44.asServiceRole.entities[entity].update(item.id, { service_number: flipped });
        updated++;
        await sleep(80);
      }
    }

    return Response.json({
      success: true,
      entity,
      skip,
      processed: items.length,
      updated,
      done: items.length < batchSize,
      nextSkip: skip + items.length,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});