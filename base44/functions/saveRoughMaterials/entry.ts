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

    return Response.json({
      success: true,
      list_id: list.id,
      materials_written: materials.length,
      message: `Saved ${materials.length} rough material items for ${customer_name}`,
    });
  } catch (error) {
    console.error('saveRoughMaterials error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});