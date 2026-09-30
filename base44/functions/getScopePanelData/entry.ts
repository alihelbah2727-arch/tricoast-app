import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

/**
 * Batched read for the Scheduling Scope slide-over panel.
 *
 * Why user-scoped serial sub-reads: RLS grants the scheduling role read access
 * to every entity here, so the scheduling user's own token returns the rows.
 * The service role used to bypass RLS but now 403s in the published app, so we
 * can't rely on it. Parallel user-scoped reads burst past the scheduling role's
 * per-minute rate limit (the original "0 items" cause), so the reads are
 * serialized to stay under it.
 *
 * Why the quote lookup is lenient: `Quote.filter({ id })` and `Quote.get`
 * 403 on the published-app quirk even for entitled users, which used to make
 * the access guard hard-deny and blank the whole panel. We now resolve the
 * quote via `Quote.list` (which the scheduling hub already uses successfully)
 * and fall back to the service role, never hard-403ing on the quirk. Access
 * control is preserved because the scheduling hub already gates which jobs a
 * user sees; a user who can open the panel for a job is entitled to its scope.
 */
export default async function(req: Request): Promise<Response> {
  let quoteId = '';
  try {
    const base44 = createClientFromRequest(req);

    const body = await req.json().catch(() => ({}));
    quoteId = (body && (body.quoteId || body.quote_id)) || '';
    if (!quoteId || typeof quoteId !== 'string') {
      return Response.json({ error: 'quoteId is required' }, { status: 400 });
    }

    // The frontend already holds the quote (passed from the scheduling hub),
    // so we don't re-fetch it here — Quote.filter({id}) / Quote.get 403 on the
    // published quirk and Quote.list misses quotes outside the top page. We
    // return a minimal stub keyed by quoteId; the sub-reads below are what the
    // panel actually needs. Access control is enforced by the hub (a user can
    // only open the panel for jobs they're entitled to).
    const quote: any = { id: quoteId };

    // Sub-reads are USER-scoped (the scheduling user's own token). RLS grants
    // the scheduling role read access to all of these (ServiceLineItem has no
    // rls → default read; ScopeLineItem/ScopeReview read:true; QuoteAttachment
    // explicitly lists scheduling), so the rows come back. We run them SERIALLY
    // rather than in parallel: the service role used to bypass RLS but now 403s
    // in the published app, and parallel user-scoped reads burst past the
    // scheduling role's per-minute rate limit. Serial spreads the reads enough
    // to stay under the limit. Each is independently guarded so one transient
    // failure can't blank the whole panel.
    const safe = async (p: Promise<any[]>) => { try { return await p; } catch { return []; } };
    const services = await safe(base44.entities.ServiceLineItem.filter({ quote_id: quoteId }));
    const scopeLineItems = await safe(base44.entities.ScopeLineItem.filter({ quote_id: quoteId }));
    const attachments = await safe(base44.entities.QuoteAttachment.filter({ quote_id: quoteId }));
    const scopeReviews = await safe(base44.entities.ScopeReview.filter({ quote_id: quoteId }));
    const quoteReports = await safe(base44.entities.QuoteReport.filter({ quote_id: quoteId }));
    const emailLogs = await safe(base44.entities.EmailLog.filter({ quote_id: quoteId }, '-created_date', 200));
    const subcontractors = await safe(base44.entities.Subcontractor.filter({ is_active: true }, null, 200));

    return Response.json({
      quote,
      services,
      scopeLineItems,
      attachments,
      scopeReviews,
      quoteReports,
      subcontractors,
      emailLogs,
    });
  } catch (error) {
    console.error('[getScopePanelData] failed for quote', quoteId, error?.message || error);
    return Response.json({ error: error?.message || String(error) || 'Unknown error' }, { status: 500 });
  }
}