import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { LIFECYCLE_ARCHIVED, LIFECYCLE_TRASHED } from '../../shared/quoteLifecycle.ts';

// Restores a quote from the Auto-Archived or Trash view back to active. Puts the
// quote back to New with approval pending so current pricing is reviewed before
// it can be resent (the existing send gate blocks quotes pending approval). The
// lifecycle clock restarts from the reactivation date (archive after another 60
// days, Trash after another 6 months) while created_date is left unchanged.
//
// Authorized users: admins and sales managers. Body: { quote_id: string }
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin' && user.role !== 'sales_manager') {
      return Response.json({ error: 'Only admins and sales managers can reactivate quotes' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const quoteId = typeof body?.quote_id === 'string' ? body.quote_id.trim() : '';
    if (!quoteId) return Response.json({ error: 'quote_id is required' }, { status: 400 });

    const quote = await base44.asServiceRole.entities.Quote.get(quoteId);
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });
    if (quote.lifecycle_state !== LIFECYCLE_ARCHIVED && quote.lifecycle_state !== LIFECYCLE_TRASHED) {
      return Response.json({ error: 'Quote is not archived or trashed' }, { status: 400 });
    }

    const previousState = quote.lifecycle_state;
    const previousStatus = quote.status || '';
    const now = new Date().toISOString();

    await base44.asServiceRole.entities.Quote.update(quoteId, {
      lifecycle_state: 'active',
      lifecycle_archived_at: null,
      lifecycle_archived_by: null,
      lifecycle_trashed_at: null,
      lifecycle_trashed_by: null,
      lifecycle_reactivated_at: now,
      lifecycle_reactivated_by: user.email,
      lifecycle_review_required: true,
      status: 'New',
      approval_status: 'pending_approval',
      approval_requested_at: now,
    });

    try {
      await base44.asServiceRole.entities.QuoteActivityLog.create({
        quote_id: quoteId,
        quote_number: quote.quote_number || '',
        action: 'status_changed',
        description: `Quote reactivated from ${previousState} by ${user.email}. Restored to New; pricing review required before resending.`,
        old_value: `${previousState}:${previousStatus}`,
        new_value: `active:New`,
        actor_email: user.email,
        actor_name: user.full_name || user.email,
      });
    } catch (e) {
      console.warn('reactivateQuote: activity log failed', quoteId, e?.message || e);
    }

    return Response.json({
      success: true,
      quote_id: quoteId,
      previous_state: previousState,
      previous_status: previousStatus,
    });
  } catch (error) {
    console.error('reactivateQuote error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}