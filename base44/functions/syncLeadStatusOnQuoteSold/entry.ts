import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();
    const leadId = body?.lead_id;
    const quoteId = body?.quote_id;

    if (!leadId) {
      return Response.json({ skipped: 'No lead_id provided' });
    }

    // Re-fetch the lead to confirm it exists and avoid redundant writes
    const lead = await base44.asServiceRole.entities.Lead.get(leadId).catch(() => null);
    if (!lead) {
      return Response.json({ skipped: 'Lead not found', lead_id: leadId });
    }
    if (lead.status === 'Sold') {
      return Response.json({ skipped: 'Lead already Sold', lead_id: leadId });
    }

    await base44.asServiceRole.entities.Lead.update(leadId, { status: 'Sold' });
    console.log(`Synced Lead ${leadId} status to Sold (from Quote ${quoteId || 'N/A'})`);

    return Response.json({
      success: true,
      lead_id: leadId,
      previous_status: lead.status,
      new_status: 'Sold',
    });
  } catch (error) {
    console.error('Error in syncLeadStatusOnQuoteSold:', (error as Error).message);
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}