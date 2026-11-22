import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { buildPublicQuotePayload, resolveQuoteSnapshot } from '../../shared/quoteSnapshot.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { quote_id, token } = await req.json();

    if (!quote_id && !token) {
      return Response.json({ error: 'quote_id is required' }, { status: 400 });
    }

    // Use service role to allow access without user authentication.
    // A versioned link (…/public-quote/<quoteId>/<token>) resolves to the frozen
    // snapshot the customer was sent, so later Quote Builder edits never show up
    // on a link that already went out. Links without a token (older emails) fall
    // back to the live quote.
    if (token) {
      const snapshot = await resolveQuoteSnapshot(base44, token, quote_id || undefined);
      if (!snapshot) {
        return Response.json({ error: 'Quote version not found' }, { status: 404 });
      }
      return Response.json(snapshot);
    }

    const payload = await buildPublicQuotePayload(base44, quote_id);
    if (!payload) {
      return Response.json({ quote: null, services: [], materials: [], sourceQuotes: [] });
    }
    return Response.json(payload);
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});