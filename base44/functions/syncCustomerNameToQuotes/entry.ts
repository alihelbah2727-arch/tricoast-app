import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();

    const customerId = body?.event?.entity_id;
    const newName = body?.data?.name;

    if (!customerId || !newName) {
      return Response.json({ error: 'Missing customer id or name' }, { status: 400 });
    }

    const quotes = await base44.asServiceRole.entities.Quote.filter({ customer_id: customerId });

    if (quotes.length === 0) {
      return Response.json({ skipped: true, reason: 'No quotes found for this customer' });
    }

    await Promise.all(
      quotes.map(q => base44.asServiceRole.entities.Quote.update(q.id, { customer_name: newName }))
    );

    return Response.json({ success: true, updatedQuotes: quotes.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});