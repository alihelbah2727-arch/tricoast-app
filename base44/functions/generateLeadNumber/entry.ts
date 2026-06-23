import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Fetch all leads to find the highest lead_number
    const leads = await base44.asServiceRole.entities.Lead.list('-created_date', 10000);
    
    // Extract numeric lead numbers and find the max
    let maxNumber = 1000; // Start at 1000, so first lead will be 1001
    leads.forEach(lead => {
      if (lead.lead_number) {
        const num = parseInt(lead.lead_number, 10);
        if (!isNaN(num) && num > maxNumber) {
          maxNumber = num;
        }
      }
    });

    const nextNumber = maxNumber + 1;
    return Response.json({ lead_number: nextNumber.toString() });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});