import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { archiveQuoteTree } from '../../shared/quoteArchive.ts';

/**
 * Soft-deletes (archives) one or more quotes so they move to the recoverable
 * Deleted Archive instead of being permanently removed. Add-on (child) quotes
 * are archived with their parent. Line-item children stay attached so the
 * archived quote can still be reviewed and restored together.
 *
 * Admin-only (mirrors Quote.delete RLS).
 *
 * Body: { quote_id?: string, quote_ids?: string[] }
 */
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') {
      return Response.json({ error: 'Only admins can archive quotes' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const ids: string[] = [];
    if (Array.isArray(body?.quote_ids)) {
      for (const id of body.quote_ids) {
        if (typeof id === 'string' && id.trim()) ids.push(id.trim());
      }
    }
    if (typeof body?.quote_id === 'string' && body.quote_id.trim()) {
      ids.push(body.quote_id.trim());
    }
    if (ids.length === 0) {
      return Response.json({ error: 'quote_id or quote_ids is required' }, { status: 400 });
    }

    const result = await archiveQuoteTree(base44, ids, user.email);

    try {
      await base44.asServiceRole.entities.QuoteActivityLog.create({
        quote_id: ids[0],
        activity_type: 'status_change',
        description: `Quote archived (moved to Deleted Archive) by ${user.email}. ${result.archived} quote(s) in tree.`,
        actor_email: user.email,
        actor_name: user.full_name,
      });
    } catch (logErr) {
      console.warn('archiveQuote: activity log failed', logErr?.message || logErr);
    }

    return Response.json({
      success: true,
      archived: result.archived,
      ids: result.ids,
    });
  } catch (error) {
    console.error('archiveQuote error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}