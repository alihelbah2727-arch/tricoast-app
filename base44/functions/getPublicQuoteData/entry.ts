import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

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

    // For merged quotes, expose minimal source-quote info (id, renovation_type,
    // quote_number, total) so the public view can render a separate header per
    // source quote — even when several share the same renovation type.
    let sourceQuotes = [];
    if (quote && Array.isArray(quote.merged_from_quote_ids) && quote.merged_from_quote_ids.length > 0) {
      sourceQuotes = (await Promise.all(
        quote.merged_from_quote_ids.map(qid =>
          base44.asServiceRole.entities.Quote.filter({ id: qid }).then(r => r[0] || null).catch(() => null)
        )
      )).filter(Boolean).map(sq => ({
        id: sq.id,
        quote_number: sq.quote_number || '',
        renovation_type: sq.renovation_type || '',
        total: sq.total || 0,
      }));
    }

    return Response.json({ quote, services, materials, sourceQuotes });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});