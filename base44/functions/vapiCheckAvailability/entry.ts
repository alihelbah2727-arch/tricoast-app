import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import { getSettings, findNextAvailableSlot } from '../../shared/aiCalling.ts';

/**
 * Vapi `checkAvailability` tool target.
 *
 * Vapi calls this when the assistant needs open site-visit slots. The lead is
 * identified from call.metadata.lead_id (set in buildVapiCallPayload), so the
 * assistant never needs to know the lead id. Availability is resolved against
 * the same OS Master Calendar records (Lead site visits, Quote job/trade
 * starts, follow-ups) that findNextAvailableSlot uses, so offered slots never
 * clash with the assigned consultant's existing commitments.
 *
 * Responds in Vapi's custom-tool shape:
 *   { results: [{ toolCallId, result: "<json string>" }] }
 * Vapi requires `result` to be a STRING and the `toolCallId` to match the
 * request — returning a bare `{ result: {...} }` object yields "No result
 * returned" and the assistant tells the customer it can't access scheduling.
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
    // Fallback: if metadata wasn't passed, resolve the lead from the Vapi call id
    // via our AICallLog (which stores vapi_call_id + lead_id).
    if (!lead_id && call.id) {
      const ll = await base44.asServiceRole.entities.AICallLog.filter({ vapi_call_id: call.id }, '-created_date', 1).catch(() => []);
      if (ll[0]?.lead_id) lead_id = ll[0].lead_id;
    }
    if (!lead_id) return vapiResult(body, { error: 'No lead context available.' });

    const lead = await base44.asServiceRole.entities.Lead.get(lead_id);
    if (!lead) return vapiResult(body, { error: 'Lead not found.' });

    // Parse the tool call arguments (Vapi sends arguments as a JSON string).
    const toolArgs = body.message?.toolCalls?.[0]?.function?.arguments;
    const args = (typeof toolArgs === 'string' ? JSON.parse(toolArgs) : toolArgs) || {};
    const requested = String(args.RequestedDateTime || args.date || '').slice(0, 10) ||
      new Date().toISOString().slice(0, 10);

    const settings = await getSettings(base44);
    const consultantEmail = lead.assigned_to_email || null;

    // Collect the next 3 free dates, advancing past each found slot.
    const slots: string[] = [];
    let cursor = requested;
    for (let i = 0; i < 3; i++) {
      const { date } = await findNextAvailableSlot(base44, consultantEmail, cursor, settings);
      if (!slots.includes(date)) slots.push(date);
      const d = new Date(date + 'T00:00:00');
      d.setDate(d.getDate() + 1);
      cursor = d.toISOString().slice(0, 10);
    }

    return vapiResult(body, {
      available_dates: slots,
      consultant: lead.assigned_to_name || 'a TriCoast consultant',
      renovation_type: lead.renovation_type || '',
      message: `The next available site-visit dates are ${slots.join(', ')}. Offer these to the customer as time windows (morning/afternoon) and confirm their choice.`,
    });
  } catch (error) {
    return vapiResult(body, { error: (error as Error).message });
  }
});