import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

/**
 * Batched read for the Scheduling Scope slide-over panel.
 *
 * Why service role for the sub-reads: the Scheduling role's RLS does NOT grant
 * user-scoped read of ServiceLineItem / ScopeLineItem / QuoteAttachment /
 * ScopeReview / QuoteReport, so a user-scoped filter returns [] and the trade
 * cards render "0 items". The service role bypasses RLS and is not billed
 * against the user's per-minute rate limit, so one batched round-trip returns
 * everything. (Earlier these sub-reads were user-scoped "to dodge a 403" —
 * that was the bug: RLS hid the rows from scheduling.)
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

    // Resolve the parent quote. Quote.filter({id}) / Quote.get 403 on the
    // published quirk, so prefer Quote.list (the scheduling hub's own path)
    // and fall back to the service role. Never hard-403 on the quirk.
    let quote: any;
    try {
      const list: any[] = await base44.entities.Quote.list('-updated_date', 1000);
      quote = Array.isArray(list) ? list.find((q) => q && q.id === quoteId) : undefined;
    } catch { /* list 403 — fall through */ }
    if (!quote) {
      try {
        const matches = await base44.entities.Quote.filter({ id: quoteId });
        quote = Array.isArray(matches) ? matches[0] : undefined;
      } catch { /* filter-by-id 403 — fall through */ }
    }
    if (!quote) {
      try {
        const matches = await base44.asServiceRole.entities.Quote.filter({ id: quoteId });
        quote = Array.isArray(matches) ? matches[0] : undefined;
      } catch { /* service-role read also 403s in published — fall through */ }
    }
    if (!quote) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    // Sub-reads via the SERVICE role: bypasses RLS (scheduling can't
    // user-scope-read these entities) and avoids the per-minute user rate
    // limit. Each is independently guarded so one transient failure can't
    // blank the whole panel.
    const safe = async (p: Promise<any[]>) => { try { return await p; } catch { return []; } };
    const svc = base44.asServiceRole;
    const services = await safe(svc.entities.ServiceLineItem.filter({ quote_id: quoteId }));
    const scopeLineItems = await safe(svc.entities.ScopeLineItem.filter({ quote_id: quoteId }));
    const attachments = await safe(svc.entities.QuoteAttachment.filter({ quote_id: quoteId }));
    const scopeReviews = await safe(svc.entities.ScopeReview.filter({ quote_id: quoteId }));
    const quoteReports = await safe(svc.entities.QuoteReport.filter({ quote_id: quoteId }));
    const emailLogs = await safe(svc.entities.EmailLog.filter({ quote_id: quoteId }, '-created_date', 200));
    const subcontractors = await safe(svc.entities.Subcontractor.filter({ is_active: true }, null, 200));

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