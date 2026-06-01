import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

// Converts "10-10-0086" → "10.10.86" (hyphens to dots, strip leading zeros from each segment)
function normalizeServiceNumber(sn) {
  if (!sn || typeof sn !== 'string') return sn;
  // Only process if it contains hyphens (old format)
  if (!sn.includes('-')) return sn;
  return sn
    .split('-')
    .map(seg => String(parseInt(seg, 10))) // removes leading zeros
    .join('.');
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (user?.role !== 'admin') {
      return Response.json({ error: 'Admin access required' }, { status: 403 });
    }

    // Parse offset from request body
    const body = await req.json().catch(() => ({}));
    const offset = body.offset || 0;
    const batchSize = 100;

    // Fetch one batch
    const batch = await base44.asServiceRole.entities.Services.list(null, batchSize, offset);

    // Find ones with hyphens in this batch
    const toFix = batch.filter(s => s.service_number && s.service_number.includes('-'));

    // Update them in small chunks to avoid rate limits
    const chunkSize = 10;
    let updatedCount = 0;
    for (let i = 0; i < toFix.length; i += chunkSize) {
      const chunk = toFix.slice(i, i + chunkSize);
      await Promise.all(chunk.map(s => {
        const fixed = normalizeServiceNumber(s.service_number);
        return base44.asServiceRole.entities.Services.update(s.id, { service_number: fixed });
      }));
      updatedCount += chunk.length;
      if (i + chunkSize < toFix.length) {
        await new Promise(r => setTimeout(r, 800));
      }
    }

    return Response.json({
      fixed: updatedCount,
      batchSize: batch.length,
      offset,
      hasMore: batch.length === batchSize,
      examples: toFix.slice(0, 5).map(s => ({ before: s.service_number, after: normalizeServiceNumber(s.service_number) }))
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});