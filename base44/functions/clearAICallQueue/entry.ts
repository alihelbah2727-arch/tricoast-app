import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

/**
 * Bulk-clear the AI call queue. Cancels every non-active queue row
 * (queued, paused, routing_exception, failed) so the dashboard queue empties.
 * Active ('calling') and terminal (completed, cancelled, do_not_call) rows
 * are left untouched. In-flight Vapi calls are not affected since only
 * non-calling rows are cleared.
 *
 * Payload: { filters?: { store_number?, region?, consultant_email?, renovation_type? } }
 * Returns: { ok, cleared }
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const filters = body.filters || {};

    const query: Record<string, any> = { status: { $in: ['queued', 'paused', 'routing_exception', 'failed'] } };
    if (filters.store_number) query.store_number = filters.store_number;
    if (filters.region) query.region = filters.region;
    if (filters.consultant_email) query.assigned_to_email = filters.consultant_email;
    if (filters.renovation_type) query.renovation_type = filters.renovation_type;

    const rows = await base44.asServiceRole.entities.AICallQueue.filter(query, '-created_date', 500);

    if (rows.length === 0) return Response.json({ ok: true, cleared: 0 });

    await base44.asServiceRole.entities.AICallQueue.updateMany(
      { id: { $in: rows.map((r) => r.id) } },
      { $set: { status: 'cancelled', locked_by_call_id: null, locked_at: null } },
    );

    return Response.json({ ok: true, cleared: rows.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});