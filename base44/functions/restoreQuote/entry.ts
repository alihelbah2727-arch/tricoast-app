import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { restoreQuoteTree } from '../../shared/quoteArchive.ts';

/**
 * Restores a previously archived (soft-deleted) quote and its add-on (child)
 * quotes back to active views. Admin-only (mirrors Quote.delete RLS).
 *
 * Body: { quote_id: string }
 */
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') {
      return Response.json({ error: 'Only admins can restore archived quotes' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const quoteId = typeof body?.quote_id === 'string' ? body.quote_id.trim() : '';
    if (!quoteId) {
      return Response.json({ error: 'quote_id is required' }, { status: 400 });
    }

    const result = await restoreQuoteTree(base44, [quoteId]);

    try {
      await base44.asServiceRole.entities.QuoteActivityLog.create({
        quote_id: quoteId,
        activity_type: 'status_change',
        description: `Quote restored from Deleted Archive by ${user.email}. ${result.restored} quote(s) in tree.`,
        actor_email: user.email,
        actor_name: user.full_name,
      });
    } catch (logErr) {
      console.warn('restoreQuote: activity log failed', logErr?.message || logErr);
    }

    return Response.json({
      success: true,
      restored: result.restored,
      ids: result.ids,
    });
  } catch (error) {
    console.error('restoreQuote error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}