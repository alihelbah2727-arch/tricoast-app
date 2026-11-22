import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import { getSettings, extractVapiToolCall } from '../../shared/aiCalling.ts';
import { ensureLeadCoordinates, findRouteAwareSlots, nextWorkingDates, findBestAppointment, selectSpreadSlots, earliestBookableDate } from '../../shared/routeScheduling.ts';

/**
 * Vapi `checkAvailability` tool target — route-aware.
 *
 * The assistant asks for open site-visit slots; we resolve the lead's
 * coordinates, then compute validated time slots for the assigned consultant
 * on the requested date (and the next working days) using the SAME route-aware
 * engine the Map / Scheduling Hub use. A slot is only returned when the
 * consultant can actually drive to it from their previous appointment and reach
 * their next one. If the assigned rep is fully booked, we fall back to the best
 * options across all eligible consultants.
 *
 * Responds in Vapi's custom-tool shape:
 *   { results: [{ toolCallId, result: "<json string>" }] }
 */
const MAX_OFFERED = 3;

function vapiResult(toolCallId: string, payload: any) {
  return Response.json({ results: [{ toolCallId, result: JSON.stringify(payload) }] });
}

function fmtSlots(slots: any[]): string {
  return slots.map((s) => `${s.date} at ${s.start}`).join(", ");
}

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

    const requested = String(args.RequestedDateTime || args.date || '').slice(0, 10) ||
      new Date().toISOString().slice(0, 10);

    const settings = await getSettings(base44);
    const consultantEmail = lead.assigned_to_email || null;
    const consultantName = lead.assigned_to_name || '';
    const leadCoords = await ensureLeadCoordinates(base44, lead);

    // Same-day guard: never offer a site-visit slot for the current calendar day.
    const minDate = earliestBookableDate();
    const startFrom = requested < minDate ? minDate : requested;
    // Assigned consultant's validated slots starting from the earliest bookable date.
    const dates = nextWorkingDates(startFrom, settings.calling_days, 3);
    let slots: any[] = [];
    if (leadCoords && consultantEmail) {
      for (const date of dates) {
        // Live availability: re-reads the consultant's calendar for each date.
        const daySlots = await findRouteAwareSlots({
          base44, leadCoords, consultantEmail, consultantName, date, settings,
        });
        // Up to 3 times spread across the day, >= 90 min apart; fewer if fewer fit.
        const remaining = MAX_OFFERED - slots.length;
        slots.push(...selectSpreadSlots(daySlots, remaining));
        if (slots.length >= MAX_OFFERED) break;
      }
    }

    // Fallback: if the assigned rep has no valid slots, evaluate all eligible
    // consultants (route-aware) and return the best cross-consultant options.
    if (!slots.length && leadCoords) {
      const best = await findBestAppointment({ base44, lead, settings, daysAhead: 5, minDate });
      slots = best.options.slice(0, MAX_OFFERED);
    }

    if (!slots.length) {
      return vapiResult(toolCallId, {
        available_dates: dates,
        consultant: consultantName || 'a TriCoast consultant',
        renovation_type: lead.renovation_type || '',
        message: `I wasn't able to find a validated site-visit slot right now. Offer these dates as general availability and confirm a time after checking with the consultant: ${dates.join(', ')}.`,
      });
    }

    const offered = slots.map((s) => ({
      date: s.date,
      start: s.start,
      end: s.end,
      consultant: s.consultant_name || consultantName,
      prev_drive_min: s.prev_drive_min,
      next_drive_min: s.next_drive_min,
    }));

    return vapiResult(toolCallId, {
      available_slots: offered,
      available_dates: slots.map((s) => s.date),
      consultant: slots[0]?.consultant_name || consultantName,
      renovation_type: lead.renovation_type || '',
      message: `I have these validated site-visit times available: ${fmtSlots(slots)}. Offer all of them to the customer as specific date-and-time options (they are deliberately spread across the day) and confirm which they prefer. If only one or two times are listed, offer just those. Do not offer any time not in this list.${(slots[0]?.consultant_name || consultantName) ? ` Mention that ${slots[0]?.consultant_name || consultantName}, their assigned consultant, will be doing the site visit.` : ''}`,
    });
  } catch (error) {
    return vapiResult(toolCallId, { error: (error as Error).message });
  }
});