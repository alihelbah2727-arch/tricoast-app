import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { quote_id, customer_signature, customer_signature_date, customer_printed_name } = await req.json();

    if (!quote_id || !customer_signature) {
      return Response.json({ error: 'quote_id and customer_signature are required' }, { status: 400 });
    }

    const updateData = { customer_signature, customer_signature_date, status: 'Sold' };
    if (customer_printed_name) updateData.customer_printed_name = customer_printed_name;

    const quote = await base44.asServiceRole.entities.Quote.update(quote_id, updateData);

    return Response.json({ success: true, quote });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});