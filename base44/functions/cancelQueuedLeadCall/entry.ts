import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

/**
 * Cancel a queued/in-progress AI call. Cancels the Vapi call if in-flight, then
 * sets the queue row to cancelled.
 *
 * Payload: { queue_id, reason? }
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { queue_id, reason } = await req.json().catch(() => ({}));
    if (!queue_id) return Response.json({ error: 'queue_id required' }, { status: 400 });

    const q = await base44.asServiceRole.entities.AICallQueue.get(queue_id);
    if (!q) return Response.json({ error: 'Queue row not found' }, { status: 404 });

    // Cancel the Vapi call if in-flight.
    if (q.locked_by_call_id) {
      try {
        const { secrets } = await import('base44:runtime');
        const apiKey = secrets.get('VAPI_API_KEY');
        if (apiKey) {
          await fetch(`https://api.vapi.ai/call/${q.locked_by_call_id}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${apiKey}` },
          });
        }
      } catch { /* best-effort */ }
    }

    await base44.asServiceRole.entities.AICallQueue.update(queue_id, {
      status: 'cancelled',
      locked_by_call_id: null,
      locked_at: null,
    });

    return Response.json({ ok: true, queue_id, reason });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});