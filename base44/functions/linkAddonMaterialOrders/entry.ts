import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

/**
 * One-time admin backfill: links every existing add-on / AFS MaterialOrder to
 * its parent quote's primary MaterialOrder via parent_material_order_id.
 *
 * New add-on POs created after this are linked automatically at creation time
 * (see handleEditPO in MaterialOrders + MaterialOrderCreate prefill). This
 * function handles the historical backlog and is safe to re-run — it only
 * stamps orders that don't already carry a parent link.
 */
export default async function linkAddonMaterialOrders(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') {
      return Response.json({ error: 'Admin only' }, { status: 403 });
    }

    const orders = await base44.asServiceRole.entities.MaterialOrder.list(null, 5000);
    const quotes = await base44.asServiceRole.entities.Quote.list(null, 5000);

    const quoteById = {};
    quotes.forEach((q) => { quoteById[q.id] = q; });

    // Parent quote's primary (oldest) MaterialOrder, keyed by quote_id.
    const primaryOrderByParentQuote = {};
    orders
      .filter((o) => o.quote_id)
      .sort((a, b) => new Date(a.created_date || 0) - new Date(b.created_date || 0))
      .forEach((o) => {
        if (!primaryOrderByParentQuote[o.quote_id]) {
          primaryOrderByParentQuote[o.quote_id] = o;
        }
      });

    const updates = [];
    let alreadyLinked = 0;
    let noParentOrder = 0;

    orders.forEach((o) => {
      if (!o.quote_id) return;
      if (o.parent_material_order_id) { alreadyLinked += 1; return; }
      const q = quoteById[o.quote_id];
      if (!q || !q.parent_quote_id) return; // not an add-on PO
      const parentOrder = primaryOrderByParentQuote[q.parent_quote_id];
      if (!parentOrder || parentOrder.id === o.id) { noParentOrder += 1; return; }
      updates.push({ id: o.id, parent_material_order_id: parentOrder.id });
    });

    let linked = 0;
    // bulkUpdate caps at 500 records per call — batch to be safe.
    for (let i = 0; i < updates.length; i += 500) {
      const batch = updates.slice(i, i + 500);
      await base44.asServiceRole.entities.MaterialOrder.bulkUpdate(batch);
      linked += batch.length;
    }

    return Response.json({
      success: true,
      linked,
      alreadyLinked,
      noParentOrder,
      totalOrders: orders.length,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}