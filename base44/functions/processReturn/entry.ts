import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const allowedRoles = ['admin', 'po_orderer', 'finance'];
    if (!allowedRoles.includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await req.json();
    const { material_order_id, material_line_item_id, material_name, sku, quantity_returned, unit_cost, reason, notes } = body;

    if (!material_order_id || !material_name || !quantity_returned) {
      return Response.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const cogs_credit_amount = (parseFloat(unit_cost) || 0) * (parseFloat(quantity_returned) || 0);

    // Fetch the PO for context
    const po = await base44.asServiceRole.entities.MaterialOrder.get(material_order_id);
    if (!po) return Response.json({ error: 'PO not found' }, { status: 404 });

    // Create the return record
    const returnRecord = await base44.asServiceRole.entities.MaterialReturn.create({
      material_order_id,
      order_number: po.order_number,
      customer_name: po.customer_name,
      material_line_item_id: material_line_item_id || '',
      material_name,
      sku: sku || '',
      quantity_returned: parseFloat(quantity_returned),
      unit_cost: parseFloat(unit_cost) || 0,
      cogs_credit_amount,
      reason: reason || 'Other',
      notes: notes || '',
      status: 'Pending',
      initiated_by: user.email,
    });

    // Notify finance users about the pending COGS credit
    try {
      const financeUsers = await base44.asServiceRole.entities.User.filter({ role: 'finance' });
      for (const fu of financeUsers) {
        await base44.asServiceRole.integrations.Core.SendEmail({
          to: fu.email,
          subject: `Material Return — COGS Credit Pending: ${po.order_number}`,
          body: `
            <p>A material return has been logged for Purchase Order <strong>${po.order_number}</strong> (${po.customer_name}).</p>
            <p><strong>Material:</strong> ${material_name}${sku ? ` (SKU: ${sku})` : ''}<br/>
            <strong>Quantity Returned:</strong> ${quantity_returned}<br/>
            <strong>Unit Cost:</strong> $${(parseFloat(unit_cost) || 0).toFixed(2)}<br/>
            <strong>COGS Credit Amount:</strong> <strong>$${cogs_credit_amount.toFixed(2)}</strong><br/>
            <strong>Reason:</strong> ${reason || 'Other'}</p>
            ${notes ? `<p><strong>Notes:</strong> ${notes}</p>` : ''}
            <p>Please review and mark this credit as applied in the Purchasing Hub → Returns tab.</p>
            <p>Best regards,<br/>Tri Coast OS</p>
          `,
        });
      }
    } catch (emailErr) {
      console.error('Failed to send return notification email:', emailErr.message);
    }

    return Response.json({ success: true, return_id: returnRecord.id, cogs_credit_amount });
  } catch (error) {
    console.error('processReturn error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
}