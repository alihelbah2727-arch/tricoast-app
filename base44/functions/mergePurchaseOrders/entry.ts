import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { poIds } = await req.json();
    if (!Array.isArray(poIds) || poIds.length < 2) {
      return Response.json({ error: 'At least 2 POs are required to merge' }, { status: 400 });
    }

    // Fetch all POs (service role — purchasing may have POs created_by other users)
    const POs = await Promise.all(
      poIds.map((id: string) =>
        base44.asServiceRole.entities.MaterialOrder.filter({ id }).then((r: any[]) => r[0])
      )
    );
    if (POs.some((p) => !p)) {
      return Response.json({ error: 'One or more POs not found' }, { status: 404 });
    }

    // Lock by customer to avoid accidental cross-customer merges
    const customers = new Set(POs.map((p) => (p.customer_name || '').trim().toLowerCase()));
    if (customers.size > 1) {
      return Response.json({ error: 'All POs must belong to the same customer' }, { status: 400 });
    }

    const primary = POs[0];
    const sourceIds = poIds.slice(1);

    // Link each source PO as a child of the primary (Main PO). Line items stay where
    // they are — the Main PO + its children together represent the job's materials.
    await Promise.all(
      sourceIds.map((id: string) =>
        base44.asServiceRole.entities.MaterialOrder.update(id, {
          parent_material_order_id: primary.id,
        })
      )
    );

    return Response.json({
      success: true,
      mergedPOId: primary.id,
      mergedPONumber: primary.order_number,
      childCount: sourceIds.length,
    });
  } catch (error) {
    console.error('mergePurchaseOrders error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
}