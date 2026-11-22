import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

/**
 * Bulk-delete specific AI call queue rows by id.
 * Guards against deleting rows that are currently 'calling' (in-flight Vapi calls).
 *
 * Payload: { queue_ids: string[] }
 * Returns: { ok, deleted, skipped }
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const queueIds: string[] = Array.isArray(body.queue_ids) ? body.queue_ids : [];

    if (queueIds.length === 0) {
      return Response.json({ ok: true, deleted: 0, skipped: 0 });
    }

    // Load the rows to guard against deleting in-flight calls.
    const rows = await base44.asServiceRole.entities.AICallQueue.filter(
      { id: { $in: queueIds } },
      '-created_date',
      500,
    );

    const safeIds = rows.filter((r) => r.status !== 'calling').map((r) => r.id);
    const skipped = rows.length - safeIds.length;

    if (safeIds.length > 0) {
      await base44.asServiceRole.entities.AICallQueue.deleteMany({ id: { $in: safeIds } });
    }

    return Response.json({ ok: true, deleted: safeIds.length, skipped });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});