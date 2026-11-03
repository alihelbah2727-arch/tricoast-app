import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { LIFECYCLE_ARCHIVED, LIFECYCLE_TRASHED } from '../../shared/quoteLifecycle.ts';

// A consultant asks an admin to reactivate an auto-archived (or trashed) quote.
// The request is stored as a Pending QuoteReactivationRequest and reviewed on the
// Approvals page. Consultants never reactivate a quote themselves; only one
// Pending request may exist per quote.
//
// Body: { quote_id: string, reason?: string }
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e?.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const quoteId = typeof body?.quote_id === 'string' ? body.quote_id.trim() : '';
    const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 2000) : '';
    if (!quoteId) return Response.json({ error: 'quote_id is required' }, { status: 400 });

    // Read as the signed-in user so a consultant can only request quotes they can see.
    const quote = await base44.entities.Quote.get(quoteId).catch((e: any) =>
      e?.status === 404 ? null : Promise.reject(e)
    );
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });
    if (quote.lifecycle_state !== LIFECYCLE_ARCHIVED && quote.lifecycle_state !== LIFECYCLE_TRASHED) {
      return Response.json({ error: 'Quote is not archived' }, { status: 400 });
    }

    const existingPage = await base44.asServiceRole.entities.QuoteReactivationRequest.filter(
      { quote_id: quoteId, status: 'Pending' },
      '-created_date',
      5
    );
    const existing = Array.isArray(existingPage) ? existingPage : existingPage?.items || [];
    if (existing.length > 0) {
      return Response.json(
        { error: 'A reactivation request for this quote is already pending review.' },
        { status: 409 }
      );
    }

    const request = await base44.entities.QuoteReactivationRequest.create({
      quote_id: quoteId,
      quote_number: quote.quote_number || '',
      customer_name: quote.customer_name || '',
      region: quote.region || '',
      renovation_type: quote.renovation_type || '',
      quote_total: quote.total || 0,
      lifecycle_state: quote.lifecycle_state,
      sales_rep_email: quote.sales_rep_email || '',
      sales_rep_name: quote.sales_rep_name || '',
      requested_by_email: user.email,
      requested_by_name: user.full_name || user.email,
      reason,
      status: 'Pending',
    });

    return Response.json({ success: true, request });
  } catch (error: any) {
    console.error('requestQuoteReactivation error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}