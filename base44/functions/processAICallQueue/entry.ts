import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import { getSettings, isLeadEligible, nextAttemptTime } from '../../shared/aiCalling.ts';

/**
 * Scheduled queue processor. Finds queued rows whose scheduled_call_at is due,
 * within calling hours, and not locked; starts a call for each (capped per run).
 * Also recovers calls stuck in `calling` longer than the staleness window — when
 * the end-of-call webhook is missed (or the Vapi side never reported a terminal
 * event) the queue row would otherwise stay locked forever and block retries.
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

    // --- Stuck-call recovery (runs regardless of the automatic toggle) ---
    const STUCK_MINUTES = 15;
    const stuckCutoff = new Date(Date.now() - STUCK_MINUTES * 60 * 1000);
    let recovered = 0;
    const callingRows = await base44.asServiceRole.entities.AICallQueue.filter({ status: 'calling' });
    for (const q of callingRows) {
      const lockedAt = q.locked_at ? new Date(q.locked_at) : (q.created_date ? new Date(q.created_date) : null);
      if (!lockedAt || lockedAt > stuckCutoff) continue; // still within the live window
      const exhausted = (q.attempts || 0) >= (q.max_attempts || 3);
      const queuePatch: any = {
        locked_by_call_id: null,
        locked_at: null,
        last_outcome: 'no_answer',
      };
      if (exhausted) {
        queuePatch.status = 'failed';
      } else {
        queuePatch.status = 'queued';
        const nxt = nextAttemptTime(settings);
        queuePatch.scheduled_call_at = nxt;
        queuePatch.next_attempt_after = nxt;
      }
      await base44.asServiceRole.entities.AICallQueue.update(q.id, queuePatch);
      // Mark the in-progress call log as no_answer so it isn't reported as live.
      if (q.last_call_id) {
        try {
          const lg = await base44.asServiceRole.entities.AICallLog.get(q.last_call_id);
          if (lg && ['queued', 'ringing', 'answered'].includes(lg.call_status)) {
            await base44.asServiceRole.entities.AICallLog.update(lg.id, {
              call_status: 'no_answer',
              end_time: new Date().toISOString(),
            });
          }
        } catch { /* best-effort */ }
      }
      recovered++;
    }

    if (!settings.automatic_calling_enabled) {
      return Response.json({ ok: true, processed: 0, recovered, reason: 'automatic_calling_disabled' });
    }

    const now = new Date();
    const rows = await base44.asServiceRole.entities.AICallQueue.filter({
      status: 'queued',
      do_not_call: { $ne: true },
      $or: [
        { scheduled_call_at: { $lte: now.toISOString() } },
        { scheduled_call_at: null },
      ],
    });
    // attempts vs max_attempts compares two fields of the same record, so it
    // stays here; everything else is filtered in the read.
    const due = rows.filter((q) => q.attempts < q.max_attempts);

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

    return Response.json({ ok: true, processed, recovered, considered: due.length, errors });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});