import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import { verifyVapiWebhook, detectOptOut } from '../../shared/aiCalling.ts';

/**
 * Receive Vapi call webhooks. Verifies the shared secret, processes events
 * idempotently (keyed on vapi_call_id + event type), and invokes
 * processLeadCallOutcome for end-of-summary events.
 *
 * Endpoint: https://tricoast-os.base44.app/functions/receiveVapiCallWebhook
 */
Deno.serve(async (req) => {
  try {
    if (!verifyVapiWebhook(req)) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    // Vapi sends { message: { type, call: { id, ... } } } or { type, call } shapes.
    const eventType = body.type || body.message?.type || body.event || 'unknown';
    const callObj = body.call || body.message?.call || body.data?.call || {};
    const vapiCallId = callObj.id || body.callId || body.call_id || '';
    const webhookEventId = body.id || body.message?.id || body.eventId || eventType + ':' + vapiCallId;
    const transcript = callObj.transcript || body.transcript || '';
    const recordingUrl = callObj.recordingUrl || body.recordingUrl || callObj.artifact?.recordingUrl || '';
    const summary = callObj.summary || body.summary || callObj.analysis?.summary || '';
    const structuredAnswers = callObj.structuredData || callObj.analysis?.structuredData || body.structuredData || {};
    const startedAt = callObj.startedAt || callObj.createdAt || body.startedAt;
    const endedAt = callObj.endedAt || body.endedAt || body.ended_at;
    const duration = callObj.durationSeconds || callObj.duration || 0;
    const status = callObj.status || body.status || '';

    if (!vapiCallId) {
      return Response.json({ ok: false, reason: 'no_call_id' }, { status: 200 });
    }

    // Idempotency: find an existing log by vapi_call_id.
    const existing = await base44.asServiceRole.entities.AICallLog.filter({ vapi_call_id: vapiCallId });
    let log = existing[0];

    const optOut = detectOptOut(transcript) || detectOptOut(summary);

    const updateFields: any = {
      webhook_event_id: webhookEventId,
      transcript_text: transcript || log?.transcript_text || '',
      recording_url: recordingUrl || log?.recording_url || '',
      summary: summary || log?.summary || '',
      structured_answers: structuredAnswers || log?.structured_answers || {},
      opt_out_detected: optOut,
      end_time: endedAt || log?.end_time || new Date().toISOString(),
      duration_seconds: Number(duration) || log?.duration_seconds || 0,
    };
    if (startedAt) updateFields.start_time = startedAt;

    // Map Vapi status to our call_status.
    if (status === 'ended' || eventType === 'end-of-call-report' || eventType === 'call-ended') {
      updateFields.call_status = 'answered';
    } else if (status === 'no-answer' || eventType === 'no-answer') {
      updateFields.call_status = 'no_answer';
    } else if (status === 'voicemail' || eventType === 'voicemail') {
      updateFields.call_status = 'voicemail';
    } else if (status === 'failed' || eventType === 'failed') {
      updateFields.call_status = 'failed';
    } else if (status === 'busy') {
      updateFields.call_status = 'busy';
    }
    if (optOut) updateFields.call_status = 'opt_out';

    // On terminal events, fetch the authoritative call object from Vapi so we
    // reliably capture the transcript, analysis (summary + structuredData), the
    // appointment flag, and an accurate duration. The end-of-call-report webhook
    // payload frequently omits these or fires before the analysis completes, so
    // durations and transcripts were landing as 0 / empty without this fetch.
    if (['end-of-call-report', 'call-ended', 'ended', 'no-answer', 'voicemail', 'failed'].includes(eventType)) {
      try {
        const vapiKey = secrets.get('VAPI_API_KEY');
        if (vapiKey && vapiCallId) {
          const vr = await fetch(`https://api.vapi.ai/call/${vapiCallId}`, {
            headers: { Authorization: `Bearer ${vapiKey}` },
          });
          if (vr.ok) {
            const vc: any = await vr.json();
            if (vc.transcript) updateFields.transcript_text = vc.transcript;
            if (vc.analysis?.summary) updateFields.summary = vc.analysis.summary;
            if (vc.analysis?.structuredData && Object.keys(vc.analysis.structuredData).length) {
              updateFields.structured_answers = vc.analysis.structuredData;
              if (vc.analysis.structuredData.appointment_requested) updateFields.appointment_requested = true;
            }
            if (vc.recordingUrl) updateFields.recording_url = vc.recording_url;
            if (vc.startedAt) updateFields.start_time = vc.startedAt;
            if (vc.endedAt) updateFields.end_time = vc.endedAt;
            if (vc.startedAt && vc.endedAt) {
              updateFields.duration_seconds = Math.max(0, Math.round(
                (new Date(vc.endedAt).getTime() - new Date(vc.startedAt).getTime()) / 1000,
              ));
            }
          }
        }
      } catch { /* best-effort enrichment */ }
    }

    if (log) {
      // Only update fields not already set (idempotent on duplicate events).
      await base44.asServiceRole.entities.AICallLog.update(log.id, updateFields);
    } else {
      // Look up the queue row by metadata lead_id fallback: find queue by locked_by_call_id.
      const queues = await base44.asServiceRole.entities.AICallQueue.filter({ locked_by_call_id: vapiCallId });
      const q = queues[0];
      log = await base44.asServiceRole.entities.AICallLog.create({
        lead_id: q?.lead_id || '',
        queue_id: q?.id || '',
        vapi_call_id: vapiCallId,
        consultant_email: q?.assigned_to_email || '',
        consultant_name: q?.assigned_to_name || '',
        store_number: q?.store_number || '',
        direction: 'outbound',
        call_status: updateFields.call_status || 'ringing',
        attempt_number: q?.attempts || 1,
        start_time: startedAt || new Date().toISOString(),
        ...updateFields,
      });
    }

    // On terminal events, process the outcome (scoring, lead update, notifications).
    const terminal = ['end-of-call-report', 'call-ended', 'ended', 'no-answer', 'voicemail', 'failed', 'opt_out']
      .includes(eventType) || ['answered', 'no_answer', 'voicemail', 'failed', 'busy', 'opt_out'].includes(updateFields.call_status);
    if (terminal) {
      await base44.functions.invoke('processLeadCallOutcome', { call_log_id: log.id });
    }

    return Response.json({ ok: true, call_log_id: log.id, event: eventType });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});