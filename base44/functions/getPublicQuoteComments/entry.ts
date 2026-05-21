import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const { quote_id } = await req.json();

    if (!quote_id) {
      return Response.json({ error: 'quote_id is required' }, { status: 400 });
    }

    const base44 = createClientFromRequest(req);

    const comments = await base44.asServiceRole.entities.QuoteComment.filter({ quote_id }, 'created_date', 100);

    return Response.json({ comments });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});