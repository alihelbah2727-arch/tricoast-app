import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import { getSettings, extractVapiToolCall } from '../../shared/aiCalling.ts';
import { ensureLeadCoordinates, revalidateSlot, earliestBookableDate, nextWorkingDates, findRouteAwareSlots, selectSpreadSlots, findBestAppointment } from '../../shared/routeScheduling.ts';

/**
 * Vapi `bookAppointment` tool target — route-aware.
 *
 * Books the site visit on the lead's Master Calendar (Lead.site_visit_date +
 * start/end times). Before writing, the chosen slot is REVALIDATED against the
 * route-aware engine so the AI can never double-book the rep or schedule an
 * unreachable back-to-back. If the exact time is no longer valid, the nearest
 * valid slot that day is booked and the customer is told the adjusted time.
 *
 * Tool args: DateandTimeOfBooking "YYYY-MM-DDTHH:mm".
 *
 * Responds in Vapi's custom-tool shape:
 *   { results: [{ toolCallId, result: "<json string>" }] }
 */
function vapiResult(toolCallId: string, payload: any) {
  return Response.json({ results: [{ toolCallId, result: JSON.stringify(payload) }] });
}

function windowFromHour(h: number): string {
  if (h >= 17) return 'evening';
  if (h >= 12) return 'afternoon';
  return 'morning';
}

const MAX_OFFERED = 3;

Deno.serve(async (req) => {
  let body: any = {};
  let toolCallId = '';
  try {
    const base44 = createClientFromRequest(req);
    body = await req.json().catch(() => ({}));

    const extracted = extractVapiToolCall(body);
    const { call, args } = extracted;
    toolCallId = extracted.toolCallId;
    let lead_id = call.metadata?.lead_id || body.lead_id;
    if (!lead_id && call.id) {
      const ll = await base44.asServiceRole.entities.AICallLog.filter({ vapi_call_id: call.id }, '-created_date', 1).catch(() => []);
      if (ll[0]?.lead_id) lead_id = ll[0].lead_id;
    }
    if (!lead_id) return vapiResult(toolCallId, { error: 'No lead context available.' });

    const lead = await base44.asServiceRole.entities.Lead.get(lead_id);
    if (!lead) return vapiResult(toolCallId, { error: 'Lead not found.' });

    const raw = String(args.DateandTimeOfBooking || args.date || '');
    const date = raw.slice(0, 10) || new Date().toISOString().slice(0, 10);
    const startTime = raw.length > 10 ? raw.slice(11, 16) : undefined;

    const settings = await getSettings(base44);
    const consultantEmail = lead.assigned_to_email || null;
    const consultantName = lead.assigned_to_name || '';
    const leadCoords = await ensureLeadCoordinates(base44, lead);

    // Same-day guard: AI calling never books a site visit for the current
    // calendar day (or a past date). Reject and return the next eligible slots
    // instead of creating the appointment.
    const minDate = earliestBookableDate();
    if (date < minDate) {
      let altSlots: any[] = [];
      if (leadCoords && consultantEmail) {
        const altDates = nextWorkingDates(minDate, settings.calling_days, 3);
        for (const d of altDates) {
          const daySlots = await findRouteAwareSlots({ base44, leadCoords, consultantEmail, consultantName, date: d, settings });
          const remaining = MAX_OFFERED - altSlots.length;
          altSlots.push(...selectSpreadSlots(daySlots, remaining));
          if (altSlots.length >= MAX_OFFERED) break;
        }
      }
      if (!altSlots.length && leadCoords) {
        const best = await findBestAppointment({ base44, lead, settings, daysAhead: 5, minDate });
        altSlots = best.options.slice(0, MAX_OFFERED);
      }
      const offered = altSlots.map((s) => ({ date: s.date, start: s.start, end: s.end, consultant: s.consultant_name || consultantName }));
      return vapiResult(toolCallId, {
        success: false,
        rejected: true,
        reason: 'same_day_booking_not_allowed',
        earliest_date: minDate,
        available_slots: offered,
        message: `I can't book a site visit for today. The earliest I can schedule is ${minDate}. Offer the customer these times instead: ${offered.length ? offered.map((s) => `${s.date} at ${s.start}`).join(', ') : 'please check with the consultant for the next available opening'}.`,
      });
    }

    let bookedDate = date;
    let bookedStart = startTime || '09:00';
    let shifted = false;
    let shiftReason = '';

    // Revalidate the requested slot against the route-aware engine before booking.
    if (leadCoords && consultantEmail && startTime) {
      const startMin = Number(startTime.slice(0, 2)) * 60 + Number(startTime.slice(3, 5));
      const check = await revalidateSlot({
        base44, leadCoords, consultantEmail, consultantName, date, startMin, settings,
      });
      if (check.slot) {
        bookedDate = check.slot.date;
        bookedStart = check.slot.start;
        if (!check.valid) { shifted = true; shiftReason = 'adjusted to the nearest valid time to respect the consultant\u2019s travel'; }
      }
    }

    const dur = Number(settings.consultation_duration_minutes) || 60;
    const endMin = Number(bookedStart.slice(0, 2)) * 60 + Number(bookedStart.slice(3, 5)) + dur;
    const bookedEnd = `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`;
    const time_window = windowFromHour(Number(bookedStart.slice(0, 2)));

    await base44.asServiceRole.entities.Lead.update(lead_id, {
      site_visit_date: bookedDate,
      site_visit_start_time: bookedStart,
      site_visit_end_time: bookedEnd,
      site_visit_time_window: time_window,
      site_visit_booked_by_ai: true,
      ...(leadCoords ? { latitude: leadCoords.lat, longitude: leadCoords.lng } : {}),
    });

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
      const shiftedNote = shifted ? ` (note: ${shiftReason})` : '';
      if (lead.email) {
        await base44.asServiceRole.integrations.Core.SendEmail({
          to: lead.email,
          subject: 'Your Site Visit Confirmation',
          body: `<p>Hi ${lead.customer_name || ''},</p><p>Your site visit is confirmed for <strong>${bookedDate} at ${bookedStart}</strong> (${time_window}).${shiftedNote} A consultant will reach out to confirm details.</p>`,
        });
      }
      if (consultantEmail) {
        await base44.asServiceRole.integrations.Core.SendEmail({
          to: consultantEmail,
          subject: `Site Visit Booked via AI — ${lead.customer_name}`,
          body: `<p>The AI assistant booked a site visit for <strong>${lead.customer_name}</strong> on ${bookedDate} at ${bookedStart}${shiftedNote}. Travel time was validated against your existing appointments; the appointment is on your Master Calendar and the quote will be created automatically.</p>`,
        });
      }
    } catch { /* non-critical */ }

    return vapiResult(toolCallId, {
      success: true,
      booked_date: bookedDate,
      booked_start: bookedStart,
      booked_end: bookedEnd,
      requested_date: date,
      shifted,
      time_window,
      consultant: consultantName,
      message: `Site visit booked for ${bookedDate} at ${bookedStart}${shifted ? ` — ${shiftReason}` : ''}.${consultantName ? ` Tell the customer that ${consultantName}, their assigned consultant, will be conducting the site visit.` : ''}`,
    });
  } catch (error) {
    return vapiResult(toolCallId, { error: (error as Error).message });
  }
});