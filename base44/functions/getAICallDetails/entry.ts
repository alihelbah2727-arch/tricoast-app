import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

/**
 * Single call detail (recording, transcript, summary, structured answers, score,
 * activity, assignment, follow-ups). Recordings + full transcripts are gated to
 * admin/sales_manager/data_admin; the assigned consultant gets summary-only.
 *
 * Payload: { call_log_id }
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { call_log_id } = await req.json().catch(() => ({}));
    if (!call_log_id) return Response.json({ error: 'call_log_id required' }, { status: 400 });

    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const log = await base44.asServiceRole.entities.AICallLog.get(call_log_id);
    if (!log) return Response.json({ error: 'Call log not found' }, { status: 404 });

    const isPrivileged = ['admin', 'sales_manager', 'data_admin'].includes(user.role);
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