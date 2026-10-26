import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import { getSettings, computeQualificationScore, outcomeFromScore, nextAttemptTime } from '../../shared/aiCalling.ts';

/**
 * Process the outcome of an AI call: score the qualification, update the lead
 * (status, last-contacted, opt-out), update the queue row, create a notification
 * to the consultant, create a follow-up action item, and append to lead activity.
 *
 * Payload: { call_log_id }
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { call_log_id } = await req.json().catch(() => ({}));
    if (!call_log_id) return Response.json({ error: 'call_log_id required' }, { status: 400 });

    const log = await base44.asServiceRole.entities.AICallLog.get(call_log_id);
    if (!log) return Response.json({ error: 'Call log not found' }, { status: 404 });

    const settings = await getSettings(base44);
    const lead = log.lead_id ? await base44.asServiceRole.entities.Lead.get(log.lead_id) : null;

    // Opt-out handling: hard stop immediately.
    if (log.opt_out_detected) {
      if (lead) {
        await base44.asServiceRole.entities.Lead.update(lead.id, {
          ai_do_not_call: true,
          ai_opt_out_at: new Date().toISOString(),
        });
      }
      await base44.asServiceRole.entities.AICallQueue.update(log.queue_id, {
        status: 'do_not_call',
        do_not_call: true,
        opt_out_at: new Date().toISOString(),
        last_outcome: 'opt_out',
        locked_by_call_id: null,
        locked_at: null,
      });
      await base44.asServiceRole.entities.AICallLog.update(log.id, {
        qualification_outcome: 'Do Not Call',
        call_status: 'opt_out',
      });
      return Response.json({ ok: true, outcome: 'Do Not Call' });
    }

    // Map call status to a base outcome when no score yet.
    let outcome = '';
    let score = 0;
    let explanation = '';

    // Qualification guard: voicemail, no-answer, busy, failed, wrong-number and
    // opt-out attempts never reached a live conversation, so no qualification
    // score is computed or stored for them. The attempt is recorded as Voicemail
    // / No Answer (below) regardless of any transcript or scoring output, so it
    // can never be counted as Qualified or Hot Lead.
    const nonContactStatuses = ['no_answer', 'voicemail', 'busy', 'failed', 'wrong_number', 'opt_out'];
    const isNonContact = nonContactStatuses.includes(log.call_status);
    if (lead && !isNonContact) {
      const scoring = computeQualificationScore({
        answers: log.structured_answers || {},
        lead,
        settings,
      });
      score = scoring.score;
      explanation = scoring.explanation;
    }

    const statusMap: Record<string, string> = {
      no_answer: 'No Answer',
      voicemail: 'Voicemail',
      busy: 'No Answer',
      failed: 'No Answer',
      wrong_number: 'Wrong Number',
    };

    if (log.call_status === 'answered' || log.call_status === 'transferred') {
      const scoreOutcome = outcomeFromScore(score, settings);
      // "Qualified" is reserved for a successfully booked site visit.
      // appointment_id is set by the booking tool (bookAICallAppointment /
      // vapiBookAppointment) only when a site_visit_date is actually booked.
      // appointment_requested alone (customer asked, booking didn't complete)
      // and transfer_attempted (live transfer) do NOT qualify a lead.
      const siteVisitBooked = !!(log.appointment_id);
      if (siteVisitBooked) {
        outcome = 'Qualified';
      } else if (scoreOutcome === 'Qualified') {
        // Score says Qualified but no visit was booked — downgrade to the
        // next non-qualified tier so "Qualified" stays gated on a booking.
        outcome = 'Nurture';
      } else {
        outcome = scoreOutcome;
      }
    } else if (log.call_status === 'no_answer' || log.call_status === 'busy' || log.call_status === 'failed') {
      outcome = 'No Answer';
    } else if (log.call_status === 'voicemail') {
      outcome = 'Voicemail';
    } else if (log.call_status === 'opt_out') {
      outcome = 'Do Not Call';
    } else {
      outcome = statusMap[log.call_status] || outcomeFromScore(score, settings);
    }

    // Human-review escalation triggers.
    if (log.structured_answers && JSON.stringify(log.structured_answers).toLowerCase().match(/leak|emergency|safety|complaint/)) {
      outcome = 'Human Review Required';
    }

    await base44.asServiceRole.entities.AICallLog.update(log.id, {
      qualification_outcome: outcome,
      qualification_score: score,
      score_explanation: explanation,
    });

    // Generate an end-of-call summary when Vapi didn't provide one, so every
    // call log carries a concise human-readable summary for the timeline,
    // notifications, and consultant email.
    if (!log.summary) {
      try {
        if (log.transcript_text) {
          const llmRes: any = await base44.asServiceRole.integrations.Core.InvokeLLM({
            prompt: `You are summarizing an outbound AI qualification call from TriCoast Renovations to a homeowner lead.\n\nLead: ${lead?.customer_name || 'Unknown'} — ${lead?.renovation_type || 'renovation'}${lead?.region ? ' in ' + lead.region : ''}.\nCall outcome: ${outcome} (qualification score ${score}/100).\nStructured answers captured: ${JSON.stringify(log.structured_answers || {})}\n\nTranscript:\n${log.transcript_text}\n\nWrite a concise 3-5 sentence end-of-call summary covering: whether the customer was reached, their project interest and timeline, budget readiness, any appointment request or callback needed, and the recommended next step. Use only details present in the transcript; do not invent information.`,
            response_json_schema: {
              type: "object",
              properties: { summary: { type: "string" } },
              required: ["summary"],
            },
          });
          const generated = llmRes?.summary || '';
          if (generated) {
            log.summary = generated;
            await base44.asServiceRole.entities.AICallLog.update(log.id, { summary: generated });
          }
        } else {
          // No transcript — build a minimal summary from the outcome + answers.
          const parts = [`Call ended — ${outcome}.`];
          if (score) parts.push(`Qualification score ${score}/100.`);
          const ans = log.structured_answers || {};
          if (Object.keys(ans).length) {
            parts.push('Captured: ' + Object.entries(ans).map(([k, v]) => `${k}: ${v}`).join('; ') + '.');
          }
          log.summary = parts.join(' ');
          await base44.asServiceRole.entities.AICallLog.update(log.id, { summary: log.summary });
        }
      } catch { /* summary generation is best-effort */ }
    }

    // Update the lead.
    if (lead) {
      const leadUpdates: any = {};
      if (log.call_status === 'answered') {
        leadUpdates.ai_last_contacted_at = new Date().toISOString();
      }
      if (['Hot Lead', 'Qualified'].includes(outcome)) {
        leadUpdates.ai_qualified_at = new Date().toISOString();
        if (lead.status === 'New') leadUpdates.status = 'In Progress';
      }
      if (outcome === 'Wrong Number') {
        // Leave status; record on lead notes.
      }
      if (Object.keys(leadUpdates).length) {
        await base44.asServiceRole.entities.Lead.update(lead.id, leadUpdates);
      }

      // Append to lead conversation/activity timeline.
      const convo = Array.isArray(lead.conversation) ? [...lead.conversation] : [];
      convo.push({
        sender: 'AI Assistant',
        sender_role: 'sales_rep',
        content: `AI call ${log.attempt_number}: ${outcome}${score > 0 ? ` (score ${score})` : ''}. ${log.summary || ''}`.trim(),
        timestamp: new Date().toISOString(),
      });
      await base44.asServiceRole.entities.Lead.update(lead.id, { conversation: convo });
    }

    // Update queue row.
    const queueUpdates: any = {
      last_outcome: outcome.toLowerCase().replace(/ /g, '_'),
      locked_by_call_id: null,
      locked_at: null,
      last_contacted_at: log.call_status === 'answered' ? new Date().toISOString() : undefined,
    };
    const stopOutcomes = ['Hot Lead', 'Qualified', 'Do Not Call', 'Wrong Number'];
    const stopStatuses = ['do_not_call'];
    // No-answer and voicemail both retry (subject to max attempts, retry
    // spacing, and calling hours, enforced by the scheduled queue processor).
    const retryOutcomes = ['No Answer', 'Voicemail', 'Callback Requested'];
    if (stopOutcomes.includes(outcome) || log.appointment_requested) {
      queueUpdates.status = 'completed';
    } else if (retryOutcomes.includes(outcome)) {
      const q = await base44.asServiceRole.entities.AICallQueue.get(log.queue_id);
      if (q && q.attempts >= q.max_attempts) {
        queueUpdates.status = 'failed';
      } else {
        queueUpdates.status = 'queued';
        queueUpdates.scheduled_call_at = nextAttemptTime(settings);
        queueUpdates.next_attempt_after = nextAttemptTime(settings);
      }
    } else if (stopStatuses.includes(log.call_status)) {
      queueUpdates.status = 'do_not_call';
    } else {
      queueUpdates.status = 'completed';
    }
    await base44.asServiceRole.entities.AICallQueue.update(log.queue_id, queueUpdates);

    // Alert on no-answer / voicemail so the assigned consultant knows the call
    // didn't connect. A lightweight in-app nudge fires on every classification;
    // when retries are exhausted (queue -> failed) we also email the consultant
    // and notify escalation contacts. Repeated provider events for the same
    // call are deduped upstream by the webhook idempotency key.
    if (['No Answer', 'Voicemail'].includes(outcome) && log.consultant_email) {
      const exhausted = queueUpdates.status === 'failed';
      try {
        await base44.asServiceRole.entities.Notification.create({
          user_email: log.consultant_email,
          type: 'ai_call',
          message: exhausted
            ? `AI call to ${lead?.customer_name || 'a lead'} — ${outcome}. Max attempts reached; manual follow-up needed.`
            : `AI call to ${lead?.customer_name || 'a lead'} — ${outcome}. Retry scheduled.`,
        });
      } catch { /* notification best-effort */ }
      if (exhausted) {
        const escalateTo: string[] = Array.isArray(settings.escalation_contact_emails) ? settings.escalation_contact_emails : [];
        for (const email of escalateTo) {
          try {
            await base44.asServiceRole.entities.Notification.create({
              user_email: email,
              type: 'ai_call',
              message: `AI call queue for ${lead?.customer_name || 'a lead'} exhausted (${log.attempt_number} attempts, last: ${outcome}). Manual follow-up recommended.`,
            });
          } catch { /* best-effort */ }
        }
        try {
          await base44.asServiceRole.integrations.Core.SendEmail({
            to: log.consultant_email,
            subject: `AI Lead Call — ${outcome}: ${lead?.customer_name || 'Lead'} (max attempts reached)`,
            body: `<p>The AI assistant attempted to reach a lead assigned to you but could not connect after ${log.attempt_number} attempt(s).</p>
              <p><strong>Customer:</strong> ${lead?.customer_name || ''}<br/>
              <strong>Last outcome:</strong> ${outcome}<br/>
              <strong>Summary:</strong> ${log.summary || '—'}</p>
              <p>Please follow up manually.</p>`,
          });
        } catch { /* email non-critical */ }
      }
    }

    // Notify the assigned consultant when action is required.
    const actionRequired = ['Hot Lead', 'Qualified', 'Callback Requested', 'Human Review Required'].includes(outcome);
    if (actionRequired && log.consultant_email) {
      await base44.asServiceRole.entities.Notification.create({
        user_email: log.consultant_email,
        type: 'ai_call',
        message: `AI call with ${lead?.customer_name || 'a lead'} — ${outcome} (score ${score}). Follow-up required.`,
      });

      // Follow-up action item (ActionPin on the quote if one exists, else a Lead note).
      if (outcome === 'Hot Lead' || outcome === 'Qualified') {
        // Find an existing quote for this lead to pin the action.
        const quotes = await base44.asServiceRole.entities.Quote.filter({ lead_id: log.lead_id });
        const qt = quotes[0];
        if (qt) {
          await base44.asServiceRole.entities.ActionPin.create({
            item_id: `ai-call-${log.id}`,
            quote_id: qt.id,
            quote_customer_name: lead?.customer_name || '',
            message: `AI-qualified lead (${outcome}, score ${score}). Contact the customer to book a site visit.`,
            target_roles: [],
            pinned_by_name: 'AI Assistant',
            pinned_by_email: 'ai@tricoast.local',
            is_active: true,
          });
        }
      }

      // Email the consultant if configured.
      try {
        if (log.consultant_email) {
          await base44.asServiceRole.integrations.Core.SendEmail({
            to: log.consultant_email,
            subject: `AI Lead Call — ${outcome}: ${lead?.customer_name || 'Lead'}`,
            body: `<p>The AI assistant qualified a lead assigned to you.</p>
              <p><strong>Customer:</strong> ${lead?.customer_name || ''}<br/>
              <strong>Outcome:</strong> ${outcome}<br/>
              <strong>Score:</strong> ${score}/100<br/>
              <strong>Summary:</strong> ${log.summary || '—'}</p>
              <p>Please follow up promptly.</p>`,
          });
        }
      } catch { /* email non-critical */ }
    }

    return Response.json({ ok: true, outcome, score, explanation });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});