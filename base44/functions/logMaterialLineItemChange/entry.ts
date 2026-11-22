import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const TRACKED_FIELDS = ['material', 'sku', 'store', 'source', 'eta', 'quantity', 'qty_unit', 'unit_price', 'material_allowance', 'retail', 'price_per_unit_sold', 'total_allowance', 'description', 'vendor_name'];

const FIELD_LABELS = {
  material: 'Material',
  sku: 'SKU',
  store: 'Store',
  source: 'Source',
  eta: 'ETA',
  quantity: 'Quantity',
  qty_unit: 'Qty Unit',
  unit_price: 'Unit Price',
  material_allowance: 'Material Allowance',
  retail: 'Retail',
  price_per_unit_sold: 'Price Per Unit Sold',
  total_allowance: 'Total Allowance',
  description: 'Description',
  vendor_name: 'Vendor',
};

const SOLD_STATUSES = ['Sold', 'Sold Paid in Full', 'Ready for Scheduling'];

// Retry transient rate-limit errors with exponential backoff so bursts of
// material change events don't fail the audit log.
async function withRetry(fn, attempts = 5) {
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i === attempts - 1) throw e;
      const msg = (e?.message || '').toLowerCase();
      if (msg.includes('rate limit') || msg.includes('429') || msg.includes('too many requests')) {
        await new Promise(r => setTimeout(r, 200 * Math.pow(2, i)));
        continue;
      }
      throw e;
    }
  }
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();
    const { event, data, old_data } = body;

    if (!data) return Response.json({ ok: true });

    const quoteId = data.quote_id;
    if (!quoteId) return Response.json({ ok: true });

    // Check if this is a sold quote to flag for email digest
    let emailPending = false;
    try {
      const quote = await withRetry(() => base44.asServiceRole.entities.Quote.get(quoteId));
      if (quote && SOLD_STATUSES.includes(quote.status)) emailPending = true;
    } catch {}

    let actorEmail = data.updated_by || data.created_by || 'unknown';
    // Service-role backend functions write via asServiceRole, so the entity event
    // carries the platform service account email instead of the real user. Surface
    // "System" rather than the raw base44 email on the activity feed.
    const isServiceAccount = typeof actorEmail === 'string' && (actorEmail.includes('@no-reply.base44.com') || actorEmail.startsWith('service+'));
    if (isServiceAccount) actorEmail = 'system';
    let actorName = actorEmail === 'system' ? 'System' : actorEmail;
    if (actorEmail !== 'system') {
      try {
        const users = await withRetry(() => base44.asServiceRole.entities.User.filter({ email: actorEmail }));
        if (users[0]?.full_name) actorName = users[0].full_name;
      } catch {}
    }

    const baseLog = {
      quote_id: quoteId,
      material_line_item_id: data.id,
      material_name: data.material || 'Unknown material',
      actor_email: actorEmail,
      actor_name: actorName,
      email_sent: false,
    };

    if (event.type === 'create') {
      await withRetry(() => base44.asServiceRole.entities.MaterialLineItemLog.create({
        ...baseLog,
        action: 'created',
        description: `Added "${data.material || 'item'}" to the material order`,
        changes: null,
        email_pending: emailPending,
      }));
    } else if (event.type === 'update' && old_data) {
      const diffs = {};
      for (const field of TRACKED_FIELDS) {
        const oldVal = old_data[field];
        const newVal = data[field];
        if (String(oldVal ?? '') !== String(newVal ?? '')) {
          diffs[field] = { old: oldVal, new: newVal };
        }
      }
      if (Object.keys(diffs).length === 0) return Response.json({ ok: true });

      const changedLabels = Object.keys(diffs).map(f => FIELD_LABELS[f] || f);
      const description = `Updated ${changedLabels.join(', ')} on "${data.material || 'item'}"`;

      await withRetry(() => base44.asServiceRole.entities.MaterialLineItemLog.create({
        ...baseLog,
        action: 'updated',
        description,
        changes: JSON.stringify(diffs),
        email_pending: emailPending,
      }));
    } else if (event.type === 'delete') {
      await withRetry(() => base44.asServiceRole.entities.MaterialLineItemLog.create({
        ...baseLog,
        action: 'deleted',
        description: `Removed "${data.material || 'item'}" from the material order`,
        changes: null,
        email_pending: emailPending,
      }));
    }

    return Response.json({ ok: true });
  } catch (error) {
    console.error('logMaterialLineItemChange error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});