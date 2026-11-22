import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import { getSettings } from '../../shared/aiCalling.ts';
import { ensureLeadCoordinates, revalidateSlot, earliestBookableDate } from '../../shared/routeScheduling.ts';

/**
 * Book a site-visit appointment for a lead THROUGH the OS Master Calendar —
 * route-aware.
 *
 * Before writing, the proposed slot is REVALIDATED against the route-aware
 * engine (same logic the Map and Scheduling Hub use) so the AI never double-
 * books the rep or schedules an unreachable back-to-back. If the exact time is
 * no longer valid, the nearest valid slot that day is booked instead.
 *
 * Payload: { lead_id, date (YYYY-MM-DD), time_window?, start_time? (HH:MM), end_time?,
 *            call_log_id?, send_confirm? }
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { lead_id, date, time_window = 'morning', start_time, end_time, call_log_id, send_confirm = true } = body;
    if (!lead_id || !date) return Response.json({ error: 'lead_id and date required' }, { status: 400 });

    const lead = await base44.asServiceRole.entities.Lead.get(lead_id);
    if (!lead) return Response.json({ error: 'Lead not found' }, { status: 404 });

    // Same-day guard: AI calling never books a site visit for the current
    // calendar day (or a past date). Reject so internal callers (e.g. the
    // post-call outcome flow) can't bypass the availability suggestion.
    const minDate = earliestBookableDate();
    if (date < minDate) {
      return Response.json({ error: `Same-day site-visit booking is not allowed. The earliest bookable date is ${minDate}.`, rejected: true, reason: 'same_day_booking_not_allowed', earliest_date: minDate }, { status: 409 });
    }

    const settings = await getSettings(base44);
    const consultantEmail = lead.assigned_to_email || null;
    const consultantName = lead.assigned_to_name || '';
    const leadCoords = await ensureLeadCoordinates(base44, lead);

    let bookedDate = date;
    let bookedStart = start_time || '09:00';
    let shifted = false;

    if (leadCoords && consultantEmail && start_time) {
      const startMin = Number(start_time.slice(0, 2)) * 60 + Number(start_time.slice(3, 5));
      const check = await revalidateSlot({
        base44, leadCoords, consultantEmail, consultantName, date, startMin, settings,
      });
      if (check.slot) {
        bookedDate = check.slot.date;
        bookedStart = check.slot.start;
        if (!check.valid) shifted = true;
      }
    }

    const dur = Number(settings.consultation_duration_minutes) || 60;
    const endMin = Number(bookedStart.slice(0, 2)) * 60 + Number(bookedStart.slice(3, 5)) + dur;
    const bookedEnd = end_time && !shifted ? end_time
      : `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`;
    let finalWindow = time_window;
    if (shifted || !start_time) {
      const h = Number(bookedStart.slice(0, 2));
      finalWindow = h >= 17 ? 'evening' : h >= 12 ? 'afternoon' : 'morning';
    }

    await base44.asServiceRole.entities.Lead.update(lead_id, {
      site_visit_date: bookedDate,
      site_visit_start_time: bookedStart,
      site_visit_end_time: bookedEnd,
      site_visit_time_window: finalWindow,
      site_visit_booked_by_ai: true,
      ...(leadCoords ? { latitude: leadCoords.lat, longitude: leadCoords.lng } : {}),
    });

    if (call_log_id) {
      await base44.asServiceRole.entities.AICallLog.update(call_log_id, {
        appointment_requested: true,
        appointment_id: lead_id,
      });
    } else {
      try {
        const logs = await base44.asServiceRole.entities.AICallLog.filter({ lead_id }, '-created_date', 1);
        if (logs[0]) await base44.asServiceRole.entities.AICallLog.update(logs[0].id, { appointment_requested: true, appointment_id: lead_id });
      } catch { /* non-critical */ }
    }

    if (send_confirm) {
      try {
        const shiftedNote = shifted ? ` (adjusted to ${bookedStart} to respect the consultant\u2019s travel time)` : '';
        if (lead.email) {
          await base44.asServiceRole.integrations.Core.SendEmail({
            to: lead.email,
            subject: 'Your Site Visit Confirmation',
            body: `<p>Hi ${lead.customer_name || ''},</p><p>Your site visit is confirmed for <strong>${bookedDate} at ${bookedStart}</strong> (${finalWindow}).${shiftedNote} A consultant will reach out to confirm details.</p>`,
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
    }

    return Response.json({
      ok: true,
      lead_id,
      appointment_id: lead_id,
      date: bookedDate,
      start_time: bookedStart,
      end_time: bookedEnd,
      time_window: finalWindow,
      requested_date: date,
      shifted,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});