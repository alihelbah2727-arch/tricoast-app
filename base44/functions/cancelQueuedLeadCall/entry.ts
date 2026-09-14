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

    // Mark Do-Not-Call when requested so the queue row + lead both reflect the
    // customer's opt-out, instead of just cancelling the queue row.
    const markDNC = reason === 'do_not_call';
    await base44.asServiceRole.entities.AICallQueue.update(queue_id, {
      status: markDNC ? 'do_not_call' : 'cancelled',
      do_not_call: markDNC ? true : q.do_not_call,
      opt_out_at: markDNC ? new Date().toISOString() : q.opt_out_at,
      locked_by_call_id: null,
      locked_at: null,
    });

    if (markDNC) {
      try {
        await base44.asServiceRole.entities.Lead.update(q.lead_id, {
          ai_do_not_call: true,
          ai_opt_out_at: new Date().toISOString(),
        });
      } catch { /* best-effort lead update */ }
    }

    return Response.json({ ok: true, queue_id, reason });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});