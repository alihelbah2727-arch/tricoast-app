import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

/**
 * Book a site-visit appointment for a lead (reuses the existing site-visit
 * mechanism on the Lead entity, which auto-creates a Quote via the existing
 * "Auto-Create Quote on Site Visit Date" workflow). Optionally sends a
 * confirmation email to the customer and consultant.
 *
 * Payload: { lead_id, date (YYYY-MM-DD), time_window, start_time?, end_time?, call_log_id?, send_confirm? }
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { lead_id, date, time_window = 'morning', start_time, end_time, call_log_id, send_confirm = true } = body;
    if (!lead_id || !date) return Response.json({ error: 'lead_id and date required' }, { status: 400 });

    const lead = await base44.asServiceRole.entities.Lead.get(lead_id);
    if (!lead) return Response.json({ error: 'Lead not found' }, { status: 404 });

    const updates: any = {
      site_visit_date: date,
      site_visit_time_window: time_window,
    };
    if (start_time) updates.site_visit_start_time = start_time;
    if (end_time) updates.site_visit_end_time = end_time;
    await base44.asServiceRole.entities.Lead.update(lead_id, updates);

    // Link appointment to the call log.
    if (call_log_id) {
      await base44.asServiceRole.entities.AICallLog.update(call_log_id, {
        appointment_requested: true,
        appointment_id: lead_id,
      });
    }

    // Confirmation emails.
    if (send_confirm) {
      try {
        if (lead.email) {
          await base44.asServiceRole.integrations.Core.SendEmail({
            to: lead.email,
            subject: 'Your Site Visit Confirmation',
            body: `<p>Hi ${lead.customer_name || ''},</p><p>Your site visit is scheduled for <strong>${date}</strong> (${time_window}). A consultant will contact you to confirm the exact time.</p>`,
          });
        }
        const assignedEmail = lead.assigned_to_email;
        if (assignedEmail) {
          await base44.asServiceRole.integrations.Core.SendEmail({
            to: assignedEmail,
            subject: `Site Visit Booked via AI — ${lead.customer_name}`,
            body: `<p>The AI assistant booked a site visit for <strong>${lead.customer_name}</strong> on ${date} (${time_window}). The quote will be created automatically.</p>`,
          });
        }
      } catch { /* non-critical */ }
    }

    return Response.json({ ok: true, lead_id, appointment_id: lead_id, date });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});