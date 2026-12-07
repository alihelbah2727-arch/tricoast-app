import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { readAll } from '../../shared/readAll.ts';
import { maxLeadNumber } from '../../shared/leadNumber.ts';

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

    // Fetch all leads (L19: every lead, not only the newest 10,000), only the fields needed
    const { items: leads, truncated } = await readAll(base44.asServiceRole.entities.Lead, {}, { fields: ['id', 'lead_number', 'created_date'] });
    if (truncated) return Response.json({ error: 'Too many leads to read safely in one run; nothing was changed.' }, { status: 409 });

    // Find the highest existing lead_number (same rule as every other place that numbers leads)
    let maxNumber = maxLeadNumber(leads);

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