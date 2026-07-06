import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const { quote_id } = await req.json();

    if (!quote_id) {
      return Response.json({ error: 'quote_id is required' }, { status: 400 });
    }

    const base44 = createClientFromRequest(req);

    const allComments = await base44.asServiceRole.entities.QuoteComment.filter({ quote_id }, 'created_date', 100);
    // Only expose customer-facing comments to the public view (never internal staff comments)
    const comments = allComments.filter(c => c.author_role === 'customer' || c.author_role === 'consultant');

    return Response.json({ comments });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});