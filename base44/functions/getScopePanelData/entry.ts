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
 * Each sub-read is independently guarded and its count + any error is recorded
 * in `_diagnostics` and logged, so a read that returns [] (rate limit, 403, or
 * genuinely empty) is visible instead of silently rendering "0 items".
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
    // so we don't re-fetch it here. Access control is enforced by the hub (a
    // user can only open the panel for jobs they're entitled to).
    const quote: any = { id: quoteId };

    // Run each read, capturing its count and any error so an empty result is
    // diagnosable (rate-limit 429, 403, or genuinely no rows) instead of silent.
    const diag: Record<string, { count: number; error: string | null }> = {};
    const read = async (name: string, p: Promise<any[]>) => {
      try {
        const rows = await p;
        const count = Array.isArray(rows) ? rows.length : 0;
        diag[name] = { count, error: null };
        return rows;
      } catch (e) {
        const msg = e?.message || String(e);
        diag[name] = { count: 0, error: msg };
        console.error('[getScopePanelData] sub-read failed:', name, msg);
        return [];
      }
    };

    const services = await read('ServiceLineItem', base44.entities.ServiceLineItem.filter({ quote_id: quoteId }));
    const scopeLineItems = await read('ScopeLineItem', base44.entities.ScopeLineItem.filter({ quote_id: quoteId }));
    const attachments = await read('QuoteAttachment', base44.entities.QuoteAttachment.filter({ quote_id: quoteId }));
    const scopeReviews = await read('ScopeReview', base44.entities.ScopeReview.filter({ quote_id: quoteId }));
    const quoteReports = await read('QuoteReport', base44.entities.QuoteReport.filter({ quote_id: quoteId }));
    const emailLogs = await read('EmailLog', base44.entities.EmailLog.filter({ quote_id: quoteId }, '-created_date', 200));
    const subcontractors = await read('Subcontractor', base44.entities.Subcontractor.filter({ is_active: true }, null, 200));

    console.log('[getScopePanelData] diagnostics for quote', quoteId, JSON.stringify(diag));

    return Response.json({
      quote,
      services,
      scopeLineItems,
      attachments,
      scopeReviews,
      quoteReports,
      subcontractors,
      emailLogs,
      _diagnostics: diag,
    });
  } catch (error) {
    console.error('[getScopePanelData] failed for quote', quoteId, error?.message || error);
    return Response.json({ error: error?.message || String(error) || 'Unknown error' }, { status: 500 });
  }
}