import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { file_url, file_name } = await req.json();
    if (!file_url) {
      return Response.json({ error: 'file_url is required' }, { status: 400 });
    }

    const prompt = `You are an expert renovation contractor analyst. You have been given an uploaded competing quote document.

Your task is to:
1. Extract key details from the competing quote (payment terms, permit handling, project timeline, cost breakdown, warranty info).
2. Compare it against Tri Coast Renovations' typical offering (Home Depot authorized contractor, licensed trades, HST included, 2-year workmanship warranty, permits pulled and managed, structured payment milestones).
3. Provide an honest, customer-friendly analysis.

Return a JSON object with:
- "summary": A 2-3 sentence overall summary for the customer
- "comparison": Array of comparison rows, each with:
  - "label": Category name (e.g. "Total Cost", "Payment Terms", "Permit Handling", "Timeline", "Warranty", "Licensed Trades")
  - "competitor": What the competing quote says (extract from document, or "Not specified" if unclear)
  - "us": What Tri Coast typically offers for this category
  - "verdict": One of "better" (Tri Coast is better), "worse" (competitor is better), or "neutral" (similar)
- "our_advantages": Array of 3-5 bullet-point strings highlighting Tri Coast's key advantages

Be honest — if the competitor offers something genuinely better, say so with verdict "worse".
If the document is not a renovation quote, return { "summary": "The uploaded file does not appear to be a renovation quote. Please upload a valid competitor quote.", "comparison": [], "our_advantages": [] }`;

    const result = await base44.integrations.Core.InvokeLLM({
      prompt,
      file_urls: [file_url],
      response_json_schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          comparison: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                competitor: { type: 'string' },
                us: { type: 'string' },
                verdict: { type: 'string' },
              },
            },
          },
          our_advantages: { type: 'array', items: { type: 'string' } },
        },
      },
    });

    return Response.json(result);
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});