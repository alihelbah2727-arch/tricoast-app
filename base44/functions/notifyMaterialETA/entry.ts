import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    // This is a scheduled function — use service role
    const allMaterials = await base44.asServiceRole.entities.MaterialLineItem.list('-created_date', 2000);
    const onlineMaterials = allMaterials.filter(m => m.source === 'Online' && m.eta);

    if (onlineMaterials.length === 0) {
      return Response.json({ message: 'No online materials with ETA found', notified: 0 });
    }

    // Get all related quotes and material orders in one pass
    const quoteIds = [...new Set(onlineMaterials.filter(m => m.quote_id).map(m => m.quote_id))];
    const orderIds = [...new Set(onlineMaterials.filter(m => m.material_order_id).map(m => m.material_order_id))];

    const [quotes, materialOrders] = await Promise.all([
      quoteIds.length > 0
        ? Promise.all(quoteIds.map(id => base44.asServiceRole.entities.Quote.filter({ id }))).then(r => r.flat())
        : Promise.resolve([]),
      orderIds.length > 0
        ? base44.asServiceRole.entities.MaterialOrder.list('-created_date', 500)
        : Promise.resolve([]),
    ]);

    const quoteMap = {};
    quotes.forEach(q => { quoteMap[q.id] = q; });

    const orderMap = {};
    materialOrders.forEach(o => { orderMap[o.id] = o; });

    const now = new Date();
    const in48h = new Date(now.getTime() + 48 * 60 * 60 * 1000);

    // Track which (salesRepEmail, materialId) pairs were already notified recently
    // to avoid duplicate notifications — check existing unread notifications
    const existingNotifs = await base44.asServiceRole.entities.Notification.filter({ type: 'po_message', read: false });
    const recentlyNotified = new Set(existingNotifs.map(n => n.message?.includes('ETA') ? n.message : null).filter(Boolean));

    let notified = 0;

    for (const mat of onlineMaterials) {
      const etaDate = new Date(mat.eta);
      if (isNaN(etaDate)) continue;

      const isOverdue = etaDate < now;
      const isWithin48h = !isOverdue && etaDate <= in48h;

      if (!isOverdue && !isWithin48h) continue;

      // Determine the sales rep email and reference number
      let salesRepEmail = null;
      let referenceNumber = null;
      let customerName = null;

      if (mat.quote_id && quoteMap[mat.quote_id]) {
        const q = quoteMap[mat.quote_id];
        salesRepEmail = q.sales_rep_email;
        referenceNumber = q.quote_number;
        customerName = q.customer_name;
      } else if (mat.material_order_id && orderMap[mat.material_order_id]) {
        const o = orderMap[mat.material_order_id];
        // Standalone POs don't have a sales rep — notify the order's created_by user
        salesRepEmail = o.created_by;
        referenceNumber = o.order_number;
        customerName = o.customer_name;
      }

      if (!salesRepEmail) continue;

      const etaFormatted = etaDate.toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' });
      const status = isOverdue ? 'OVERDUE' : 'due within 48 hours';
      const notifMessage = `Material ETA ${status}: "${mat.material}"${referenceNumber ? ` (${referenceNumber})` : ''}${customerName ? ` — ${customerName}` : ''} — ETA: ${etaFormatted}`;

      // Skip if we already have an unread notification with the same message
      if (recentlyNotified.has(notifMessage)) continue;

      await base44.asServiceRole.entities.Notification.create({
        user_email: salesRepEmail,
        type: 'po_message',
        message: notifMessage,
        read: false,
      });

      notified++;
    }

    return Response.json({ message: `ETA notifications sent`, notified });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});