import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

/**
 * AI call detail.
 *
 * Two modes:
 *  - { call_log_id } → one attempt (recording, transcript, summary, structured
 *    answers, score, activity, assignment, follow-ups). Recordings + full
 *    transcripts are gated to admin/sales_manager/data_admin; the assigned
 *    consultant gets summary-only.
 *  - { lead_id, child_lead_ids? } → every attempt for a lead (and its child
 *    leads) with the full detail payload, for the consultant who owns the lead
 *    (or covers it) as well as privileged roles.
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { call_log_id, lead_id, child_lead_ids } = body || {};

    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const isPrivileged = ['admin', 'sales_manager', 'data_admin'].includes(user.role);
    const email = String(user.email || '').toLowerCase();
    const ownsLead = (lead: any) =>
      !!lead && [lead.assigned_to_email, lead.coverage_rep_email]
        .filter(Boolean)
        .some((e: string) => String(e).toLowerCase() === email);

    // ── Lead mode: the full call log for a lead, for its consultant ───────────
    if (lead_id) {
      const lead = await base44.asServiceRole.entities.Lead.get(lead_id).catch(() => null);
      if (!lead) return Response.json({ error: 'Lead not found' }, { status: 404 });
      if (!isPrivileged && !ownsLead(lead)) {
        return Response.json({ error: 'Forbidden' }, { status: 403 });
      }

      // Read each lead's attempts separately: the service-role filter does not
      // reliably apply $in, and a lead has only a handful of child records.
      const ids = [lead.id, ...(Array.isArray(child_lead_ids) ? child_lead_ids : [])].filter(Boolean);
      const pages = await Promise.all(
        ids.map((id) => base44.asServiceRole.entities.AICallLog.filter({ lead_id: id }, '-start_time', 200)),
      );
      const logs = pages
        .flat()
        .sort((a: any, b: any) => new Date(b.start_time || b.created_date || 0).getTime()
          - new Date(a.start_time || a.created_date || 0).getTime());

      return Response.json({
        logs: logs.map((log: any) => ({
          ...log,
          can_view_recording: !!log.vapi_call_id,
        })),
        lead: {
          id: lead.id, customer_name: lead.customer_name, phone: lead.phone, email: lead.email,
          renovation_type: lead.renovation_type, store_number: lead.store_number, region: lead.region,
          site_visit_date: lead.site_visit_date, ai_do_not_call: lead.ai_do_not_call,
        },
        can_view_recording: true,
      });
    }

    // ── Single call mode ─────────────────────────────────────────────────────
    if (!call_log_id) return Response.json({ error: 'call_log_id required' }, { status: 400 });

    const log = await base44.asServiceRole.entities.AICallLog.get(call_log_id);
    if (!log) return Response.json({ error: 'Call log not found' }, { status: 404 });

    const isAssignedConsultant = user.email === log.consultant_email;
    if (!isPrivileged && !isAssignedConsultant) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const lead = log.lead_id ? await base44.asServiceRole.entities.Lead.get(log.lead_id) : null;
    const queue = log.queue_id ? await base44.asServiceRole.entities.AICallQueue.get(log.queue_id) : null;
    const audits = await base44.asServiceRole.entities.AICallAssignmentAudit.filter({ lead_id: log.lead_id });
    const actionPins = await base44.asServiceRole.entities.ActionPin.filter({ item_id: `ai-call-${log.id}` });

    return Response.json({
      log: {
        ...log,
        recording_url: isPrivileged ? log.recording_url : undefined,
        transcript_text: isPrivileged ? log.transcript_text : undefined,
      },
      lead: lead ? {
        id: lead.id, customer_name: lead.customer_name, phone: lead.phone, email: lead.email,
        renovation_type: lead.renovation_type, store_number: lead.store_number, region: lead.region,
        site_visit_date: lead.site_visit_date, ai_do_not_call: lead.ai_do_not_call,
      } : null,
      queue,
      assignments: audits,
      follow_ups: actionPins,
      can_view_recording: isPrivileged,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});