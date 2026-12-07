import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { nextLeadNumber } from '../../shared/leadNumber.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Highest lead number on record + 1, read from all leads (shared/leadNumber.ts).
    // Intakes with no logged-in user call nextLeadNumber directly (L19 / D11).
    return Response.json({ lead_number: await nextLeadNumber(base44) });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});
