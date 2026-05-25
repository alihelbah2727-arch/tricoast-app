import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { quote_id } = await req.json();

    if (!quote_id) {
      return Response.json({ error: 'quote_id is required' }, { status: 400 });
    }

    // Use service role to allow access without user authentication
    const [quotesResult, services, materials] = await Promise.all([
      base44.asServiceRole.entities.Quote.filter({ id: quote_id }),
      base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id }),
      base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id }),
    ]);

    const quote = quotesResult[0] || null;

    return Response.json({ quote, services, materials });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});