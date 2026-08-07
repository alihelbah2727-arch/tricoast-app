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
      const quote = await base44.asServiceRole.entities.Quote.get(quoteId);
      if (quote && SOLD_STATUSES.includes(quote.status)) emailPending = true;
    } catch {}

    const actorEmail = data.updated_by || data.created_by || 'unknown';
    let actorName = actorEmail;
    try {
      const users = await base44.asServiceRole.entities.User.filter({ email: actorEmail });
      if (users[0]?.full_name) actorName = users[0].full_name;
    } catch {}

    if (event.type === 'create') {
      await base44.asServiceRole.entities.MaterialLineItemLog.create({
        quote_id: quoteId,
        material_line_item_id: data.id,
        material_name: data.material || 'Unknown material',
        actor_email: actorEmail,
        actor_name: actorName,
        action: 'created',
        description: `Added "${data.material || 'item'}" to the material order`,
        changes: null,
        email_pending: emailPending,
        email_sent: false,
      });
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

      await base44.asServiceRole.entities.MaterialLineItemLog.create({
        quote_id: quoteId,
        material_line_item_id: data.id,
        material_name: data.material || 'Unknown material',
        actor_email: actorEmail,
        actor_name: actorName,
        action: 'updated',
        description,
        changes: JSON.stringify(diffs),
        email_pending: emailPending,
        email_sent: false,
      });
    } else if (event.type === 'delete') {
      await base44.asServiceRole.entities.MaterialLineItemLog.create({
        quote_id: quoteId,
        material_line_item_id: data.id,
        material_name: data.material || 'Unknown material',
        actor_email: actorEmail,
        actor_name: actorName,
        action: 'deleted',
        description: `Removed "${data.material || 'item'}" from the material order`,
        changes: null,
        email_pending: emailPending,
        email_sent: false,
      });
    }

    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});