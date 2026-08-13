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

    // Only standalone POs (no quote link) — never merge job-derived POs
    if (POs.some((p) => p.quote_id)) {
      return Response.json(
        { error: 'POs linked to quotes cannot be merged. Only standalone POs are supported.' },
        { status: 400 }
      );
    }

    // Lock by customer to avoid accidental cross-customer merges
    const customers = new Set(POs.map((p) => (p.customer_name || '').trim().toLowerCase()));
    if (customers.size > 1) {
      return Response.json({ error: 'All POs must belong to the same customer' }, { status: 400 });
    }

    const primary = POs[0];
    const sourceIds = poIds.slice(1);

    // Move line items from sources into the primary PO
    const sourceLineItems = await base44.asServiceRole.entities.MaterialLineItem.filter(
      { material_order_id: { $in: sourceIds } },
      null,
      5000
    );

    if (sourceLineItems.length > 0) {
      await base44.asServiceRole.entities.MaterialLineItem.bulkUpdate(
        sourceLineItems.map((m: any) => ({ id: m.id, material_order_id: primary.id }))
      );
    }

    // Recalculate primary total from all line items now under it
    const primaryLineItems = sourceLineItems.length > 0
      ? await base44.asServiceRole.entities.MaterialLineItem.filter({ material_order_id: primary.id }, null, 5000)
      : await base44.asServiceRole.entities.MaterialLineItem.filter({ material_order_id: { $in: [primary.id] } }, null, 5000);

    const totalAmount = primaryLineItems.reduce(
      (s: number, m: any) => s + (m.total_allowance || (m.unit_price || 0) * (m.quantity || 1)),
      0
    );

    // Merge comments (source comments appended to primary)
    const mergedComments: any[] = [
      ...(primary.comments || []),
      ...POs.slice(1).flatMap((p: any) => (p.comments || [])),
    ];

    await base44.asServiceRole.entities.MaterialOrder.update(primary.id, {
      total_amount: Math.round(totalAmount * 100) / 100,
      comments: mergedComments,
    });

    // Delete the source POs (their line items are now on the primary)
    await Promise.all(
      sourceIds.map((id: string) => base44.asServiceRole.entities.MaterialOrder.delete(id))
    );

    return Response.json({
      success: true,
      mergedPOId: primary.id,
      mergedPONumber: primary.order_number,
      mergedCount: poIds.length,
    });
  } catch (error) {
    console.error('mergePurchaseOrders error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
}