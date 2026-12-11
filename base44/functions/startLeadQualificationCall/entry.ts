import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import {
  getSettings, isLeadEligible, resolveConsultant, buildVapiCallPayload, createVapiCall,
  normalizePhone, splitName,
} from '../../shared/aiCalling.ts';

/**
 * Start an AI qualification call for a lead. Ensures a queue row exists (enqueues
 * if needed), locks it, and creates the Vapi call with lead + consultant metadata.
 *
 * Payload: { lead_id, queue_id?, source?, created_by_email? }
 * Returns: { ok, queue_id, call_id }
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { lead_id, queue_id, source = 'manual_call_now', created_by_email, force = false } = body;
    if (!lead_id && !queue_id) return Response.json({ error: 'lead_id or queue_id required' }, { status: 400 });

    const settings = await getSettings(base44);

    let queue;
    if (queue_id) {
      queue = await base44.asServiceRole.entities.AICallQueue.get(queue_id);
      if (!queue) return Response.json({ error: 'Queue row not found' }, { status: 404 });
    } else {
      // Enqueue first (also validates eligibility + routing).
      const enqRes = await base44.functions.invoke('enqueueLeadForAICall', {
        lead_id, source, created_by_email, force,
      });
      const enqData = (enqRes as any).data || enqRes;
      if (!enqData?.ok || !enqData?.queue_id) {
        return Response.json({ ok: false, reason: enqData?.reason || 'enqueue_failed' }, { status: 200 });
      }
      queue = await base44.asServiceRole.entities.AICallQueue.get(enqData.queue_id);
    }

    if (queue.status === 'calling') return Response.json({ ok: false, reason: 'already_calling', queue_id: queue.id }, { status: 200 });
    if (queue.status === 'do_not_call' || queue.do_not_call) return Response.json({ ok: false, reason: 'do_not_call' }, { status: 200 });
    if (queue.status === 'routing_exception') return Response.json({ ok: false, reason: 'routing_exception' }, { status: 200 });
    if (queue.attempts >= queue.max_attempts) return Response.json({ ok: false, reason: 'max_attempts_reached' }, { status: 200 });

    // Re-check eligibility (calling hours, DNC, etc.). Forced manual actions skip
    // the status/qualified/calling-hours gates; DNC is already blocked above.
    const lead = await base44.asServiceRole.entities.Lead.get(queue.lead_id);
    if (!force) {
      const eligibility = isLeadEligible(lead, settings);
      if (!eligibility.eligible) {
        await base44.asServiceRole.entities.AICallQueue.update(queue.id, { status: 'paused' });
        return Response.json({ ok: false, reason: eligibility.reason }, { status: 200 });
      }
    }

    // Consultant details.
    const consultantUser = queue.assigned_to_email
      ? (await base44.asServiceRole.entities.User.filter({ email: queue.assigned_to_email }))[0]
      : undefined;
    const consultant = {
      email: queue.assigned_to_email,
      name: queue.assigned_to_name,
      phone: consultantUser?.phone || '',
      availability: 'business hours',
    };

    const payload = await buildVapiCallPayload({
      lead,
      consultant,
      assistantId: settings.vapi_assistant_id as string,
      phoneNumberId: settings.vapi_phone_number_id as string,
      customerVars: { queue_id: queue.id },
    });

    // Create the Vapi call.
    let callId = '';
    try {
      const vapiRes = await createVapiCall(payload);
      callId = vapiRes.callId;
    } catch (e) {
      await base44.asServiceRole.entities.AICallQueue.update(queue.id, {
        status: 'failed',
        last_outcome: 'failed',
        next_attempt_after: new Date(Date.now() + (Number(settings.retry_interval_hours) || 24) * 3600 * 1000).toISOString(),
      });
      await base44.asServiceRole.entities.AICallLog.create({
        lead_id: queue.lead_id,
        queue_id: queue.id,
        consultant_email: queue.assigned_to_email,
        consultant_name: queue.assigned_to_name,
        store_number: queue.store_number,
        attempt_number: queue.attempts + 1,
        call_status: 'failed',
        failure_reason: (e as Error).message,
        start_time: new Date().toISOString(),
      });
      return Response.json({ ok: false, reason: 'vapi_error', error: (e as Error).message }, { status: 200 });
    }

    // Lock the queue row + create a pending call log.
    const attemptNumber = queue.attempts + 1;
    await base44.asServiceRole.entities.AICallQueue.update(queue.id, {
      status: 'calling',
      attempts: attemptNumber,
      locked_by_call_id: callId,
      locked_at: new Date().toISOString(),
      last_call_id: '',
    });

    const log = await base44.asServiceRole.entities.AICallLog.create({
      lead_id: queue.lead_id,
      queue_id: queue.id,
      vapi_call_id: callId,
      consultant_email: queue.assigned_to_email,
      consultant_name: queue.assigned_to_name,
      store_number: queue.store_number,
      direction: 'outbound',
      call_status: 'ringing',
      attempt_number: attemptNumber,
      start_time: new Date().toISOString(),
    });

    await base44.asServiceRole.entities.AICallQueue.update(queue.id, { last_call_id: log.id });

    return Response.json({ ok: true, queue_id: queue.id, call_id: callId, call_log_id: log.id, attempt: attemptNumber });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});