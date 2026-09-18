import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import { getSettings } from '../../shared/aiCalling.ts';
import { findBestAppointment as findBest } from '../../shared/routeScheduling.ts';

/**
 * Map "Find Best Appointment" action.
 *
 * Evaluates every eligible consultant across the next N working days and returns
 * the best route-aware appointment options for a lead, ranked by lowest added
 * driving then allocation-rule priority. Booking is done separately via
 * bookAICallAppointment once the user picks an option.
 *
 * Payload: { lead_id, days_ahead? }
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const { lead_id, days_ahead } = body;
    if (!lead_id) return Response.json({ error: 'lead_id required' }, { status: 400 });
    const lead = await base44.asServiceRole.entities.Lead.get(lead_id);
    if (!lead) return Response.json({ error: 'Lead not found' }, { status: 404 });
    const settings = await getSettings(base44);
    const result = await findBest({ base44, lead, settings, daysAhead: days_ahead });
    return Response.json({ ok: true, ...result });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
});