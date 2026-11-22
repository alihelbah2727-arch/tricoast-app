import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { createQuoteSendSnapshot } from '../../shared/quoteSnapshot.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { quote_id, channel, recipients, hide_material_pricing } = await req.json();
    if (!quote_id) return Response.json({ error: 'quote_id is required' }, { status: 400 });

    const snapshot = await createQuoteSendSnapshot(base44, {
      quoteId: quote_id,
      user,
      channel: channel || 'email',
      recipients: Array.isArray(recipients) ? recipients : [],
      hideMaterialPricing: hide_material_pricing === true,
    });

    return Response.json({
      token: snapshot.token,
      version_number: snapshot.version_number,
      total: snapshot.total,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});