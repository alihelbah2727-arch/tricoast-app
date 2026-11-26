import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { buildPublicQuotePayload, resolveQuoteSnapshot } from '../../shared/quoteSnapshot.ts';
import { resolveContractLink } from '../../shared/quoteAccessLinks.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { quote_id, token } = await req.json().catch(() => ({} as any)) || {};

    // The link is the credential. Every customer link carries its own
    // unguessable token, so a quote id alone never opens a quote or a contract,
    // and a wrong token is answered exactly like a quote that does not exist.
    if (!token || typeof token !== 'string') {
      return Response.json({ error: 'Link not found' }, { status: 404 });
    }

    // A versioned quote link (…/public-quote/<quoteId>/<token>) resolves to the
    // frozen snapshot the customer was sent, so later Quote Builder edits never
    // show up on a link that already went out.
    const snapshot = await resolveQuoteSnapshot(base44, token, quote_id || undefined);
    if (snapshot) {
      return Response.json(snapshot);
    }

    // A contract link (…/sign-contract/<quoteId>/<token>) shows the live quote,
    // including the rep signature added after sending — but only for the token
    // issued for this quote.
    const link = await resolveContractLink(base44, quote_id, token);
    if (link) {
      const payload = await buildPublicQuotePayload(base44, quote_id);
      if (!payload) {
        return Response.json({ error: 'Link not found' }, { status: 404 });
      }
      return Response.json(payload);
    }

    return Response.json({ error: 'Link not found' }, { status: 404 });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});