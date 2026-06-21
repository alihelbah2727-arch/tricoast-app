import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { customer_name, quote_id, quote_number, created_by, date_created, materials } = body;

    if (!customer_name) {
      return Response.json({ error: 'customer_name is required' }, { status: 400 });
    }
    if (!materials || !Array.isArray(materials) || materials.length === 0) {
      return Response.json({ error: 'materials array is required and must not be empty' }, { status: 400 });
    }

    // Create the rough material list header
    const list = await base44.asServiceRole.entities.RoughMaterialList.create({
      quote_id: quote_id || '',
      quote_number: quote_number || '',
      customer_name,
      created_by: created_by || user.full_name || user.email,
      date_created: date_created || new Date().toISOString().split('T')[0],
      status: 'final',
      item_count: materials.length,
    });

    console.log(`Created RoughMaterialList ${list.id} for ${customer_name}`);

    // Bulk create material items in batches of 25
    const allItems = materials.map((m, idx) => ({
      list_id: list.id,
      description: m.description || '',
      sku: m.sku || '',
      store_qty: typeof m.store_qty === 'number' ? m.store_qty : 0,
      shop_qty: typeof m.shop_qty === 'number' ? m.shop_qty : 0,
      colour: m.colour || '',
      unit: m.unit || '',
      unit_price: typeof m.unit_price === 'number' ? m.unit_price : 0,
      notes: m.notes || '',
      sort_order: idx,
    }));

    for (let i = 0; i < allItems.length; i += 25) {
      const batch = allItems.slice(i, i + 25);
      await base44.asServiceRole.entities.RoughMaterialItem.bulkCreate(batch);
    }

    console.log(`Created ${materials.length} RoughMaterialItem records for list ${list.id}`);

    // Auto-create a MaterialOrder (PO) for this rough materials list
    let materialOrderId = null;
    try {
      // Fetch quote details if quote_id is provided
      let quote = null;
      if (quote_id) {
        const quotes = await base44.asServiceRole.entities.Quote.filter({ id: quote_id });
        quote = quotes?.[0] || null;
      }

      const poOrderNumber = quote_number ? `RM-${quote_number}` : `RM-${list.id.substring(0, 8)}`;
      const totalAmount = materials.reduce((sum, m) => {
        const qty = (m.store_qty || 0) + (m.shop_qty || 0);
        return sum + (qty * (m.unit_price || 0));
      }, 0);

      const materialOrder = await base44.asServiceRole.entities.MaterialOrder.create({
        order_number: poOrderNumber,
        customer_name: customer_name,
        customer_email: quote?.customer_email || '',
        customer_phone: quote?.customer_phone || '',
        customer_address: quote?.customer_address || '',
        order_date: new Date().toISOString().split('T')[0],
        status: 'Incomplete',
        total_amount: totalAmount,
        target_store_number: quote?.store_number || '',
        target_store_name: quote?.store_name || '',
        notes: `Auto-generated from rough materials list for quote ${quote_number || customer_name}`,
      });

      materialOrderId = materialOrder.id;
      console.log(`Created MaterialOrder ${materialOrder.id} (${poOrderNumber}) for rough materials list ${list.id}`);

      // Create MaterialLineItems linked to the new MaterialOrder only (no quote_id so they don't appear in finished materials)
      const lineItems = materials.map((m) => {
        const qty = (m.store_qty || 0) + (m.shop_qty || 0);
        const unitPrice = typeof m.unit_price === 'number' ? m.unit_price : 0;
        return {
          material_order_id: materialOrder.id,
          material: m.description || 'Unknown Material',
          sku: m.sku || '',
          quantity: qty || 1,
          unit_price: unitPrice,
          material_allowance: unitPrice,
          total_allowance: qty * unitPrice,
          description: m.notes || '',
          source: 'Stock',
        };
      });

      for (let i = 0; i < lineItems.length; i += 25) {
        const batch = lineItems.slice(i, i + 25);
        await base44.asServiceRole.entities.MaterialLineItem.bulkCreate(batch);
      }

      console.log(`Created ${lineItems.length} MaterialLineItem records for MaterialOrder ${materialOrder.id}`);
    } catch (poError) {
      console.error('Failed to auto-create MaterialOrder (non-fatal):', poError.message);
    }

    return Response.json({
      success: true,
      list_id: list.id,
      material_order_id: materialOrderId,
      materials_written: materials.length,
      message: `Saved ${materials.length} rough material items for ${customer_name}${materialOrderId ? ' and created PO' : ''}`,
    });
  } catch (error) {
    console.error('saveRoughMaterials error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});