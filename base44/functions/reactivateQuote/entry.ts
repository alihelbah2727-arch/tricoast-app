import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { reactivateArchivedQuote } from '../../shared/quoteReactivation.ts';

// Restores a quote from the Auto-Archived or Trash view back to active. Puts the
// quote back to New with approval pending so current pricing is reviewed before
// it can be resent (the existing send gate blocks quotes pending approval). The
// lifecycle clock restarts from the reactivation date (archive after another 60
// days, Trash after another 6 months) while created_date is left unchanged.
//
// Authorized users: admins and sales managers. Consultants request reactivation
// through requestQuoteReactivation and an admin decides it.
// Body: { quote_id: string }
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

    const { previousState, previousStatus } = await reactivateArchivedQuote(base44, quoteId, user);

    return Response.json({
      success: true,
      quote_id: quoteId,
      previous_state: previousState,
      previous_status: previousStatus,
    });
  } catch (error: any) {
    console.error('reactivateQuote error:', error);
    const status = error?.status === 400 || error?.status === 404 ? error.status : 500;
    return Response.json({ error: error.message }, { status });
  }
}