import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { reactivateArchivedQuote } from '../../shared/quoteReactivation.ts';

const DECIDER_ROLES = ['admin', 'sales_manager'];

// An admin or sales manager decides on a consultant's reactivation request.
// Approving reactivates the quote through the same path as the direct admin
// action; declining closes the request without touching the quote.
//
// Body: { request_id: string, decision: 'approved' | 'closed', note?: string }
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e?.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!DECIDER_ROLES.includes(user.role)) {
      return Response.json({ error: 'Only admins and sales managers can decide reactivation requests' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const requestId = typeof body?.request_id === 'string' ? body.request_id.trim() : '';
    const decision = body?.decision === 'approved' ? 'approved' : body?.decision === 'declined' || body?.decision === 'closed' ? 'closed' : '';
    const note = typeof body?.note === 'string' ? body.note.trim().slice(0, 2000) : '';
    if (!requestId) return Response.json({ error: 'request_id is required' }, { status: 400 });
    if (!decision) return Response.json({ error: "decision must be 'approved' or 'closed'" }, { status: 400 });

    const request = await base44.asServiceRole.entities.QuoteReactivationRequest.get(requestId).catch((e: any) =>
      e?.status === 404 ? null : Promise.reject(e)
    );
    if (!request) return Response.json({ error: 'Request not found' }, { status: 404 });
    if (request.status !== 'Pending') {
      return Response.json({ error: 'This request has already been decided.' }, { status: 409 });
    }

    let reactivation = null;
    if (decision === 'approved') {
      reactivation = await reactivateArchivedQuote(base44, request.quote_id, user);
    }

    const decidedAt = new Date().toISOString();
    const status = decision === 'approved' ? 'Approved' : 'Closed';
    const updated = await base44.asServiceRole.entities.QuoteReactivationRequest.update(requestId, {
      status,
      decided_by_email: user.email,
      decided_by_name: user.full_name || user.email,
      decided_at: decidedAt,
      decision_note: note,
    });

    return Response.json({
      success: true,
      status,
      request: updated,
      quote_id: request.quote_id,
      previous_state: reactivation?.previousState || null,
    });
  } catch (error: any) {
    console.error('decideQuoteReactivation error:', error);
    const status = error?.status === 400 || error?.status === 404 ? error.status : 500;
    return Response.json({ error: error.message }, { status });
  }
}