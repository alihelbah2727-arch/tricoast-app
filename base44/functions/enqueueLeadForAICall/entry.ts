import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import { getSettings, isLeadEligible, resolveConsultant, nextAttemptTime } from '../../shared/aiCalling.ts';

/**
 * Enqueue a lead for an AI qualification call. Creates/reuses an AICallQueue row,
 * runs consultant routing (reusing autoAssignRep), writes an assignment audit,
 * and updates the Lead assignment when a new consultant is chosen.
 *
 * Payload: { lead_id, source ("automatic"|"manual_call_now"|"manual_queue"),
 *            created_by_email?, scheduled_call_at?, priority? }
 * Used by: manual "Add to AI Call Queue", the auto-enqueue workflow, and
 * startLeadQualificationCall.
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { lead_id, source = 'manual_queue', created_by_email, scheduled_call_at, priority = 'normal', force = false } = body;
    if (!lead_id) return Response.json({ error: 'lead_id is required' }, { status: 400 });

    const lead = await base44.asServiceRole.entities.Lead.get(lead_id);
    if (!lead) return Response.json({ error: 'Lead not found' }, { status: 404 });

    const settings = await getSettings(base44);
    // Automatic enqueuing requires the global toggle; manual actions do not.
    if (source === 'automatic' && !settings.automatic_calling_enabled) {
      return Response.json({ ok: false, reason: 'automatic_calling_disabled' }, { status: 200 });
    }
    // Do-Not-Call is always a hard block, even for forced manual actions.
    if (lead.ai_do_not_call) {
      return Response.json({ ok: false, reason: 'do_not_call' }, { status: 200 });
    }
    // Manual admin actions (force) bypass the status/qualified/calling-hours gates.
    // Automatic enqueues skip the calling-hours gate so after-hours leads are
    // deferred (queued) for the processor to pick up next calling window.
    const eligibility = isLeadEligible(
      lead,
      settings,
      undefined,
      source === "automatic" ? { skipCallingHours: true } : undefined,
    );
    if (!eligibility.eligible && !force) {
      return Response.json({ ok: false, reason: eligibility.reason }, { status: 200 });
    }

    // Reuse an existing non-terminal queue row for this lead.
    const existing = await base44.asServiceRole.entities.AICallQueue.filter({ lead_id });
    const active = existing.find((q) => !['completed', 'cancelled', 'do_not_call'].includes(q.status));
    if (active) {
      return Response.json({ ok: true, queue_id: active.id, status: active.status, reused: true });
    }

    // Consultant routing.
    const consultant = await resolveConsultant(base44, lead);
    if (!consultant.email) {
      // Routing exception — create queue row in routing_exception + notify admins.
      const queue = await base44.asServiceRole.entities.AICallQueue.create({
        lead_id,
        lead_number: lead.lead_number,
        customer_name: lead.customer_name,
        phone: lead.phone,
        store_number: lead.store_number,
        store_name: lead.store_name,
        region: lead.region,
        renovation_type: lead.renovation_type,
        assigned_to_email: null,
        assigned_to_name: null,
        status: 'routing_exception',
        source,
        created_by_email,
        priority,
        scheduled_call_at: scheduled_call_at || new Date().toISOString(),
        consent_to_call: !lead.ai_do_not_call,
        consent_source: lead.source || 'manual',
      });
      const escalationEmails = settings.escalation_contact_emails?.length ? settings.escalation_contact_emails : [];
      for (const e of escalationEmails) {
        await base44.asServiceRole.entities.Notification.create({
          user_email: e, type: 'ai_call',
          message: `Routing exception for lead ${lead.customer_name} — no consultant available.`,
        });
      }
      return Response.json({ ok: false, queue_id: queue.id, reason: 'routing_exception' });
    }

    // Persist consultant on the lead if newly assigned.
    let previousEmail = lead.assigned_to_email || null;
    if (!lead.assigned_to_email) {
      await base44.asServiceRole.entities.Lead.update(lead.id, {
        assigned_to_email: consultant.email,
        assigned_to_name: consultant.name,
        assigned_at: new Date().toISOString(),
      });
    }

    const maxAttempts = Number(settings.max_attempts) || 3;
    const queue = await base44.asServiceRole.entities.AICallQueue.create({
      lead_id,
      lead_number: lead.lead_number,
      customer_name: lead.customer_name,
      phone: lead.phone,
      store_number: lead.store_number,
      store_name: lead.store_name,
      region: lead.region,
      renovation_type: lead.renovation_type,
      assigned_to_email: consultant.email,
      assigned_to_name: consultant.name,
      status: 'queued',
      source,
      created_by_email,
      priority,
      max_attempts: maxAttempts,
      attempts: 0,
      scheduled_call_at: scheduled_call_at || new Date().toISOString(),
      consent_to_call: !lead.ai_do_not_call,
      consent_source: lead.source || 'manual',
    });

    await base44.asServiceRole.entities.AICallAssignmentAudit.create({
      lead_id,
      queue_id: queue.id,
      store_number: lead.store_number,
      consultant_email: consultant.email,
      consultant_name: consultant.name,
      allocation_score: consultant.score,
      assignment_reason: consultant.reason,
      previous_consultant_email: previousEmail,
      assigned_at: new Date().toISOString(),
      is_automatic: source === 'automatic',
      performed_by_email: created_by_email || null,
    });

    return Response.json({ ok: true, queue_id: queue.id, consultant_email: consultant.email, consultant_name: consultant.name });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});