import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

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

    // Get all PO orderer users to notify
    const allUsers = await base44.asServiceRole.entities.User.list('full_name', 200);
    const poOrderers = allUsers.filter(u => u.role === 'po_orderer');

    if (poOrderers.length === 0) {
      return Response.json({ message: 'No po_orderer users found', notified: 0 });
    }

    const eligiblePoOrderers = await filterRecipientsByNotificationRule(base44, 'material_eta', poOrderers);

    // Avoid duplicate notifications — check existing unread ETA notifications
    const existingNotifs = await base44.asServiceRole.entities.Notification.filter({ type: 'po_message', read: false });
    const recentlyNotified = new Set(existingNotifs.map(n => n.message?.includes('ETA') ? n.message : null).filter(Boolean));

    let notified = 0;

    for (const mat of onlineMaterials) {
      const etaDate = new Date(mat.eta);
      if (isNaN(etaDate)) continue;

      const isOverdue = etaDate < now;
      const isWithin48h = !isOverdue && etaDate <= in48h;

      if (!isOverdue && !isWithin48h) continue;

      // Determine reference number and customer name for context
      let referenceNumber = null;
      let customerName = null;

      if (mat.quote_id && quoteMap[mat.quote_id]) {
        const q = quoteMap[mat.quote_id];
        referenceNumber = q.quote_number;
        customerName = q.customer_name;
      } else if (mat.material_order_id && orderMap[mat.material_order_id]) {
        const o = orderMap[mat.material_order_id];
        referenceNumber = o.order_number;
        customerName = o.customer_name;
      }

      const etaFormatted = etaDate.toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' });
      const status = isOverdue ? 'OVERDUE' : 'due within 48 hours';
      const notifMessage = `Material ETA ${status}: "${mat.material}"${referenceNumber ? ` (${referenceNumber})` : ''}${customerName ? ` — ${customerName}` : ''} — ETA: ${etaFormatted}`;

      if (recentlyNotified.has(notifMessage)) continue;

      // Notify all PO orderers
      for (const orderer of eligiblePoOrderers) {
        await base44.asServiceRole.entities.Notification.create({
          user_email: orderer.email,
          type: 'po_message',
          message: notifMessage,
          read: false,
        });
        notified++;
      }
    }

    return Response.json({ message: `ETA notifications sent`, notified });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});