import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';

// Called when a LeadActivity record is created.
// If the parent lead is still "New", advance it to "In Progress".
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();

    const leadId = body.lead_id;
    const activityType = body.type;

    if (!leadId) {
      return Response.json({ skipped: true, reason: 'No lead_id in payload' });
    }

    // Only advance on interaction activity types
    const interactionTypes = ['phone_call', 'text', 'email', 'follow_up'];
    if (!interactionTypes.includes(activityType)) {
      return Response.json({ skipped: true, reason: `Activity type "${activityType}" does not trigger progression` });
    }

    const lead = await base44.asServiceRole.entities.Lead.get(leadId);
    if (!lead) {
      return Response.json({ skipped: true, reason: 'Lead not found' });
    }

    if (lead.status !== 'New') {
      return Response.json({ skipped: true, reason: `Lead status is already "${lead.status}"` });
    }

    await base44.asServiceRole.entities.Lead.update(leadId, { status: 'In Progress' });
    console.log(`Lead ${leadId} advanced from New → In Progress (activity: ${activityType})`);

    return Response.json({ success: true, lead_id: leadId, previous_status: 'New', new_status: 'In Progress' });
  } catch (error) {
    console.error('autoProgressLead error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});