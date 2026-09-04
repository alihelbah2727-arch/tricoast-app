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

    // 1. Create the rough material list header (for Advisor display)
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

    // 2. Bulk create RoughMaterialItem records (for Advisor display)
    const roughItems = materials.map((m, idx) => ({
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

    for (let i = 0; i < roughItems.length; i += 25) {
      await base44.asServiceRole.entities.RoughMaterialItem.bulkCreate(roughItems.slice(i, i + 25));
    }

    console.log(`Created ${materials.length} RoughMaterialItem records for list ${list.id}`);

    // 3. If we have a quote_id, find or create the MaterialOrder for this quote,
    //    then save rough materials as MaterialLineItem records linked to it.
    if (quote_id && quote_number) {
      // Find existing MaterialOrder by quote_id first (most reliable), then fall back to order_number
      let materialOrders = await base44.asServiceRole.entities.MaterialOrder.filter({ quote_id });
      let materialOrder = materialOrders[0] || null;

      if (!materialOrder) {
        // Also try matching by order_number as fallback
        const byOrderNumber = await base44.asServiceRole.entities.MaterialOrder.filter({ order_number: quote_number });
        materialOrder = byOrderNumber[0] || null;
      }

      if (!materialOrder) {
        // Create a new MaterialOrder linked to the quote
        materialOrder = await base44.asServiceRole.entities.MaterialOrder.create({
          order_number: quote_number,
          quote_id,
          customer_name,
          order_date: new Date().toISOString().split('T')[0],
          status: 'Incomplete',
          total_amount: 0,
        });
        console.log(`Created MaterialOrder ${materialOrder.id} for quote ${quote_number}`);
      }

      // Remove previously saved rough material items for this order to avoid duplication
      const existingItems = await base44.asServiceRole.entities.MaterialLineItem.filter({ material_order_id: materialOrder.id });
      const roughExisting = existingItems.filter(item => item.material_type === 'Rough');
      for (const item of roughExisting) {
        await base44.asServiceRole.entities.MaterialLineItem.delete(item.id);
      }

      // Save rough materials as MaterialLineItem records with material_type: 'Rough'
      // NOTE: do NOT set quote_id here — that would cause them to appear in the finished materials tab.
      // They are linked only via material_order_id (the rough materials section).
      const lineItems = materials.map((m, idx) => ({
        material_order_id: materialOrder.id,
        material_type: 'Rough',
        material: m.description || '',
        description: m.notes || '',
        sku: m.sku || '',
        colour: m.colour || '',
        quantity: (typeof m.store_qty === 'number' ? m.store_qty : 0) + (typeof m.shop_qty === 'number' ? m.shop_qty : 0) || 1,
        unit_price: typeof m.unit_price === 'number' ? m.unit_price : 0,
        material_allowance: typeof m.unit_price === 'number' ? m.unit_price : 0,
        total_allowance: (typeof m.unit_price === 'number' ? m.unit_price : 0) * ((typeof m.store_qty === 'number' ? m.store_qty : 0) + (typeof m.shop_qty === 'number' ? m.shop_qty : 0) || 1),
        source: 'Stock',
      }));

      for (let i = 0; i < lineItems.length; i += 25) {
        await base44.asServiceRole.entities.MaterialLineItem.bulkCreate(lineItems.slice(i, i + 25));
      }

      console.log(`Saved ${lineItems.length} Rough MaterialLineItems to MaterialOrder ${materialOrder.id}`);

      // Return the material order id so callers can reference it
      return Response.json({
        success: true,
        list_id: list.id,
        material_order_id: materialOrder.id,
        materials_written: materials.length,
        message: `Saved ${materials.length} rough material items for ${customer_name}`,
      });
    }

    return Response.json({
      success: true,
      list_id: list.id,
      materials_written: materials.length,
      message: `Saved ${materials.length} rough material items for ${customer_name} (no MaterialOrder linked)`,
    });
  } catch (error) {
    console.error('saveRoughMaterials error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});