import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { archiveQuoteTree, findSoldQuotesInTree } from '../../shared/quoteArchive.ts';

/**
 * Deletes (archives) one or more unsold quotes so they move to the recoverable
 * Deleted Archive instead of being permanently removed. Add-on (child) quotes
 * are archived with their parent. Line-item children stay attached so the
 * archived quote can still be reviewed and restored together.
 *
 * Any signed-in user may delete a quote they can access. Sold quotes are
 * permanent records: a delete request that touches one — anywhere in the
 * add-on tree — is refused and nothing is archived.
 *
 * Body: { quote_id?: string, quote_ids?: string[] }
 */
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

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

    // Every requested quote must be one this user can actually work with — the
    // read runs as the caller, so the entity's own access rules decide.
    for (const id of ids) {
      const accessible = await base44.entities.Quote.get(id).catch(() => null);
      if (!accessible) {
        return Response.json(
          { error: 'A selected quote could not be found or you do not have access to it.' },
          { status: 403 }
        );
      }
    }

    // Sold quotes can never be deleted, and neither can an unsold quote whose
    // add-on tree contains one — refuse the whole request so nothing is lost.
    const sold = await findSoldQuotesInTree(base44, ids);
    if (sold.length > 0) {
      const numbers = sold.map((s: any) => s.quote_number || s.id).join(', ');
      return Response.json(
        {
          error: `Sold quotes cannot be deleted. Remove ${numbers} from your selection.`,
          sold_quotes: sold.map((s: any) => s.quote_number || s.id),
        },
        { status: 400 }
      );
    }

    const result = await archiveQuoteTree(base44, ids, user.email);

    try {
      await base44.asServiceRole.entities.QuoteActivityLog.create({
        quote_id: ids[0],
        action: 'status_changed',
        description: `Quote deleted (moved to Deleted Archive) by ${user.email}. ${result.archived} quote(s) in tree.`,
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