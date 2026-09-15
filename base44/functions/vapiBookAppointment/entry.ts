import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import { getSettings, findNextAvailableSlot } from '../../shared/aiCalling.ts';

/**
 * Vapi `bookAppointment` tool target.
 *
 * Books the site visit on the lead's Master Calendar (Lead.site_visit_date),
 * resolving the chosen date against the assigned consultant's existing OS
 * commitments via findNextAvailableSlot so the AI cannot double-book the rep.
 * The lead is identified from call.metadata.lead_id (set in
 * buildVapiCallPayload).
 *
 * Tool args (from the Vapi bookAppointment tool): DateandTimeOfBooking
 * "YYYY-MM-DDTHH:mm", plus Name/Email/store/ServiceRequested (informational).
 *
 * Responds in Vapi's custom-tool shape:
 *   { results: [{ toolCallId, result: "<json string>" }] }
 * Vapi requires `result` to be a STRING and the `toolCallId` to match the
 * request.
 */
function vapiResult(body: any, payload: any) {
  const toolCallId = body?.message?.toolCalls?.[0]?.id || body?.message?.toolCallId || '';
  return Response.json({ results: [{ toolCallId, result: JSON.stringify(payload) }] });
}

Deno.serve(async (req) => {
  let body: any = {};
  try {
    const base44 = createClientFromRequest(req);
    body = await req.json().catch(() => ({}));

    const call = body.call || {};
    let lead_id = call.metadata?.lead_id || body.lead_id;
    // Fallback: resolve lead from the Vapi call id via our AICallLog if metadata
    // wasn't included in the tool-call webhook.
    if (!lead_id && call.id) {
      const ll = await base44.asServiceRole.entities.AICallLog.filter({ vapi_call_id: call.id }, '-created_date', 1).catch(() => []);
      if (ll[0]?.lead_id) lead_id = ll[0].lead_id;
    }
    if (!lead_id) return vapiResult(body, { error: 'No lead context available.' });

    const lead = await base44.asServiceRole.entities.Lead.get(lead_id);
    if (!lead) return vapiResult(body, { error: 'Lead not found.' });

    const toolArgs = body.message?.toolCalls?.[0]?.function?.arguments;
    const args = (typeof toolArgs === 'string' ? JSON.parse(toolArgs) : toolArgs) || {};
    const raw = String(args.DateandTimeOfBooking || args.date || '');
    const date = raw.slice(0, 10) || new Date().toISOString().slice(0, 10);
    const startTime = raw.length > 10 ? raw.slice(11, 16) : undefined;

    // Derive a time window from the hour if provided.
    let time_window = 'morning';
    if (startTime) {
      const h = Number(startTime.slice(0, 2));
      if (h >= 12 && h < 17) time_window = 'afternoon';
      else if (h >= 17) time_window = 'evening';
    }

    const settings = await getSettings(base44);
    const consultantEmail = lead.assigned_to_email || null;
    const { date: bookedDate, shifted } = await findNextAvailableSlot(base44, consultantEmail, date, settings);

    const updates: any = {
      site_visit_date: bookedDate,
      site_visit_time_window: time_window,
    };
    if (startTime) updates.site_visit_start_time = startTime;
    await base44.asServiceRole.entities.Lead.update(lead_id, updates);

    // Link the most recent AI call log for this lead (best-effort).
    try {
      const logs = await base44.asServiceRole.entities.AICallLog.filter({ lead_id }, '-created_date', 1);
      if (logs[0]) {
        await base44.asServiceRole.entities.AICallLog.update(logs[0].id, {
          appointment_requested: true,
          appointment_id: lead_id,
        });
      }
    } catch { /* non-critical */ }

    // Confirmation emails (best-effort).
    try {
      const shiftedNote = shifted ? ` (adjusted from the requested ${date} to avoid a calendar conflict)` : '';
      if (lead.email) {
        await base44.asServiceRole.integrations.Core.SendEmail({
          to: lead.email,
          subject: 'Your Site Visit Confirmation',
          body: `<p>Hi ${lead.customer_name || ''},</p><p>Your site visit is scheduled for <strong>${bookedDate}</strong> (${time_window}). A consultant will contact you to confirm the exact time.</p>`,
        });
      }
      if (consultantEmail) {
        await base44.asServiceRole.integrations.Core.SendEmail({
          to: consultantEmail,
          subject: `Site Visit Booked via AI — ${lead.customer_name}`,
          body: `<p>The AI assistant booked a site visit for <strong>${lead.customer_name}</strong> on ${bookedDate} (${time_window})${shiftedNote}. The appointment is on your Master Calendar; the quote will be created automatically.</p>`,
        });
      }
    } catch { /* non-critical */ }

    return vapiResult(body, {
      success: true,
      booked_date: bookedDate,
      requested_date: date,
      shifted,
      time_window,
      message: `Site visit booked for ${bookedDate} (${time_window})${shifted ? ` — adjusted from ${date} to avoid a calendar conflict` : ''}.`,
    });
  } catch (error) {
    return vapiResult(body, { error: (error as Error).message });
  }
});