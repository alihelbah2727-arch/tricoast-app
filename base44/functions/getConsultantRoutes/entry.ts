import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import { getSettings } from '../../shared/aiCalling.ts';
import { consultantRoutesForRange } from '../../shared/routeScheduling.ts';

/**
 * Map route visualization + smart-route alerts.
 *
 * For a date range, builds each consultant's ordered same-day appointment
 * sequences with OSRM drive time + route geometry between consecutive stops,
 * and flags any leg over the configured max-drive threshold as inefficient.
 * The Map draws the polylines and surfaces the alerts.
 *
 * Payload: { start_date, end_date }  (YYYY-MM-DD)
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { start_date, end_date, consultant_email } = body;
    if (!start_date || !end_date) return Response.json({ error: 'start_date and end_date required' }, { status: 400 });
    const settings = await getSettings(base44);
    const result = await consultantRoutesForRange({ base44, startDate: start_date, endDate: end_date, settings, consultantEmail: consultant_email });
    return Response.json({ ok: true, ...result });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
});