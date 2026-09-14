import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import { getSettings, isLeadEligible } from '../../shared/aiCalling.ts';

/**
 * Scheduled queue processor. Finds queued rows whose scheduled_call_at is due,
 * within calling hours, and not locked; starts a call for each (capped per run).
 * Invoke from the "AI Call Queue Processor" workflow.
 *
 * Payload: { max_per_run? }
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const maxPerRun = Number(body.max_per_run) || 10;
    const settings = await getSettings(base44);

    if (!settings.automatic_calling_enabled) {
      return Response.json({ ok: true, processed: 0, reason: 'automatic_calling_disabled' });
    }

    const rows = await base44.asServiceRole.entities.AICallQueue.filter({ status: 'queued' });
    const now = new Date();
    const due = rows.filter((q) => {
      if (q.do_not_call) return false;
      if (q.attempts >= q.max_attempts) return false;
      const sched = q.scheduled_call_at ? new Date(q.scheduled_call_at) : new Date(0);
      return sched <= now;
    });

    let processed = 0;
    const errors: any[] = [];
    for (const q of due) {
      if (processed >= maxPerRun) break;
      try {
        const res = await base44.functions.invoke('startLeadQualificationCall', { queue_id: q.id, source: 'automatic' });
        const d = (res as any).data || res;
        if (d?.ok) processed++;
        else if (d?.reason === 'outside_calling_hours' || d?.reason === 'Lead marked Do Not Call') {
          // skip silently
        }
      } catch (e) {
        errors.push({ queue_id: q.id, error: (e as Error).message });
      }
    }

    return Response.json({ ok: true, processed, considered: due.length, errors });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});