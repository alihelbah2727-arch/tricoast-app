import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

// Deletes a RoughMaterialList and every record linked to it across the system:
//   1. RoughMaterialItem rows for the list (the advisor's own line items)
//   2. MaterialLineItem rows that were mirrored onto the job's MaterialOrder when
//      the list was saved — matched precisely via rough_material_list_id for new
//      items, plus a legacy fallback that wipes untagged rough items on the order
//      for full (non-delta) lists generated before the tag existed.
//   3. The RoughMaterialList record itself.
// Authorized for admins and project managers only.
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (user.role !== 'admin' && user.role !== 'project_manager') {
      return Response.json({ error: 'Only admins and project managers can delete rough material lists' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({})) || {};
    const listId = body?.list_id;
    if (!listId) {
      return Response.json({ error: 'list_id is required' }, { status: 400 });
    }

    const list = await base44.asServiceRole.entities.RoughMaterialList.get(listId);
    if (!list) {
      return Response.json({ error: 'Rough material list not found' }, { status: 404 });
    }

    let itemsDeleted = 0;
    let lineItemsDeleted = 0;

    // 1. Delete the advisor's own RoughMaterialItem rows for this list.
    const roughItems = await base44.asServiceRole.entities.RoughMaterialItem.filter({ list_id: listId }, undefined, 500);
    if (roughItems.length) {
      await base44.asServiceRole.entities.RoughMaterialItem.deleteMany({ list_id: listId });
      itemsDeleted = roughItems.length;
    }

    // 2. Delete the mirrored MaterialLineItem rows on the job's MaterialOrder.
    //    Tagged items (new) are matched precisely to this list.
    const tagged = await base44.asServiceRole.entities.MaterialLineItem.filter({ rough_material_list_id: listId }, undefined, 500);
    if (tagged.length) {
      await base44.asServiceRole.entities.MaterialLineItem.deleteMany({ rough_material_list_id: listId });
      lineItemsDeleted += tagged.length;
    }

    // Legacy fallback: for full (non-delta) lists saved before the
    // rough_material_list_id tag existed, wipe untagged rough items on the
    // quote's MaterialOrder. Delta lists never wiped the baseline, so skip this
    // for them to avoid removing items that belong to the baseline list.
    if (list.quote_id && !list.is_delta) {
      const orders = await base44.asServiceRole.entities.MaterialOrder.filter({ quote_id: list.quote_id }, undefined, 20);
      for (const order of orders) {
        const orderRough = await base44.asServiceRole.entities.MaterialLineItem.filter(
          { material_order_id: order.id, material_type: 'Rough' },
          undefined,
          500
        );
        const legacy = orderRough.filter((li) => !li.rough_material_list_id);
        for (const li of legacy) {
          await base44.asServiceRole.entities.MaterialLineItem.delete(li.id);
          lineItemsDeleted++;
        }
      }
    }

    // 3. Delete the list header itself.
    await base44.asServiceRole.entities.RoughMaterialList.delete(listId);

    return Response.json({
      success: true,
      list_id: listId,
      rough_items_deleted: itemsDeleted,
      material_line_items_deleted: lineItemsDeleted,
    });
  } catch (error) {
    console.error('deleteRoughMaterialList error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}