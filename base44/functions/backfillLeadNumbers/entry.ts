import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (user.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    // Fetch all leads
    const leads = await base44.asServiceRole.entities.Lead.list('-created_date', 10000);
    
    // Find the highest existing lead_number
    let maxNumber = 1000;
    leads.forEach(lead => {
      if (lead.lead_number) {
        const num = parseInt(lead.lead_number, 10);
        if (!isNaN(num) && num > maxNumber) {
          maxNumber = num;
        }
      }
    });

    // Filter leads without lead_number and assign sequentially
    const leadsToUpdate = leads.filter(lead => !lead.lead_number);
    
    // Sort by created_date to assign numbers in order
    leadsToUpdate.sort((a, b) => new Date(a.created_date) - new Date(b.created_date));
    
    const updates = [];
    leadsToUpdate.forEach(lead => {
      maxNumber++;
      updates.push({ id: lead.id, lead_number: maxNumber.toString() });
    });

    // Bulk update in batches of 500
    let updatedCount = 0;
    for (let i = 0; i < updates.length; i += 500) {
      const batch = updates.slice(i, i + 500);
      await base44.asServiceRole.entities.Lead.bulkUpdate(batch);
      updatedCount += batch.length;
    }

    return Response.json({ 
      success: true, 
      updated_count: updatedCount,
      next_lead_number: (maxNumber + 1).toString()
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});