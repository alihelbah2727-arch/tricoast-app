import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import { getSettings, isLeadEligible, nextAttemptTime } from '../../shared/aiCalling.ts';

/**
 * Manually retry a failed/paused queue row. Respects max attempts, retry
 * spacing, calling hours, and Do-Not-Call. Re-queues for the next attempt.
 *
 * Payload: { queue_id, force? }
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { queue_id, force } = await req.json().catch(() => ({}));
    if (!queue_id) return Response.json({ error: 'queue_id required' }, { status: 400 });

    const q = await base44.asServiceRole.entities.AICallQueue.get(queue_id);
    if (!q) return Response.json({ error: 'Queue row not found' }, { status: 404 });
    if (q.do_not_call) return Response.json({ ok: false, reason: 'do_not_call' }, { status: 200 });
    if (q.attempts >= q.max_attempts && !force) return Response.json({ ok: false, reason: 'max_attempts_reached' }, { status: 200 });

    const settings = await getSettings(base44);
    const lead = await base44.asServiceRole.entities.Lead.get(q.lead_id);
    const eligibility = isLeadEligible(lead, settings);
    if (!eligibility.eligible && !force) {
      return Response.json({ ok: false, reason: eligibility.reason }, { status: 200 });
    }

    const next = nextAttemptTime(settings);
    await base44.asServiceRole.entities.AICallQueue.update(queue_id, {
      status: 'queued',
      scheduled_call_at: force ? new Date().toISOString() : next,
      next_attempt_after: next,
      last_outcome: '',
    });

    return Response.json({ ok: true, queue_id, scheduled_call_at: force ? new Date().toISOString() : next });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});