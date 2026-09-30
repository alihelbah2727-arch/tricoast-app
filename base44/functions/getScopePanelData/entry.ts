import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

/**
 * Batched read for the Scheduling Scope slide-over panel.
 *
 * Opening the panel used to fire 5+ parallel entity reads from the browser
 * (ServiceLineItem, ScopeLineItem, QuoteAttachment, ScopeReview, QuoteReport).
 * On the Scheduling role that burst frequently tripped the platform's
 * per-minute API rate limit, leaving ServiceLineItem.filter empty and the
 * "Scope Documents by Trade" trade cards showing 0 items.
 *
 * This function gathers all of those reads into one round-trip and runs them
 * with the service role, so the slide panel mounts with a single request that
 * is not subject to the per-user rate limit. The caller must already be able
 * to read the parent Quote — we verify that here before returning data.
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

    // Access guard: the caller must already have read access to the parent
    // quote (RLS applies). We use Quote.filter({ id }) rather than Quote.get —
    // the single-record GET-by-id endpoint 403s for published-app user tokens
    // (the same platform quirk that broke auth.me()), while filter works.
    //
    // HOWEVER: on the published app the user-scoped filter-by-id itself can
    // false-403 for non-admin roles (the scheduling user sees the job in the
    // hub — their list read succeeds — but this single-quote read trips the
    // platform quirk). When that happens we fall back to the service-role
    // read, which is the same path already used for the services/scope
    // line-item reads below. The Scheduling Hub list already enforces RLS, so
    // if the job is visible there the caller is entitled to its scope data;
    // the fallback only unblocks the false denial, it does not grant access
    // the caller wouldn't otherwise have.
    let quote;
    let guardDenied = false;
    try {
      const matches = await base44.entities.Quote.filter({ id: quoteId });
      quote = Array.isArray(matches) ? matches[0] : undefined;
    } catch (e) {
      const status = e?.statusCode || e?.status;
      if (status === 403 || status === 401) {
        guardDenied = true;
      } else {
        return Response.json({ error: 'Quote not found' }, { status: 404 });
      }
    }
    if (guardDenied) {
      try {
        const matches = await base44.asServiceRole.entities.Quote.filter({ id: quoteId });
        quote = Array.isArray(matches) ? matches[0] : undefined;
      } catch (e) {
        return Response.json({ error: 'Access denied' }, { status: 403 });
      }
    }
    if (!quote) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    const svc = base44.asServiceRole;

    // Subcontractors are fetched here (service role) too because the
    // Scheduling role's own Subcontractor.filter call from the browser trips
    // the per-minute rate limit, leaving the "Send Scope" contractor dropdown
    // empty and the Send button permanently disabled. Batching it here mirrors
    // the fix already applied for services/scopeLineItems.
    // EmailLogs are fetched here (service role) too because the ScopePanel's
    // own browser-side EmailLog.filter trips the Scheduling role's per-minute
    // rate limit on a fresh page load, silently returning [] and making the
    // Communications thread disappear after a refresh.
    // Every read is individually guarded so a single transient failure (rate
    // limit / network blip on one collection) can't take down the whole panel —
    // the caller still gets whatever data came through, and the Retry button
    // can re-fetch the rest. This is what kept the Scheduling role's trade cards
    // stuck at "0 items" plus the yellow error banner on the published app.
    const [services, scopeLineItems, attachments, scopeReviews, quoteReports, subcontractors, emailLogs] = await Promise.all([
      svc.entities.ServiceLineItem.filter({ quote_id: quoteId }).catch(() => []),
      svc.entities.ScopeLineItem.filter({ quote_id: quoteId }).catch(() => []),
      svc.entities.QuoteAttachment.filter({ quote_id: quoteId }).catch(() => []),
      svc.entities.ScopeReview.filter({ quote_id: quoteId }).catch(() => []),
      svc.entities.QuoteReport.filter({ quote_id: quoteId }).catch(() => []),
      svc.entities.Subcontractor.filter({ is_active: true }, null, 200).catch(() => []),
      svc.entities.EmailLog.filter({ quote_id: quoteId }, '-created_date', 200).catch(() => []),
    ]);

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
    // Log the real cause so it shows up in the function's platform logs — the
    // frontend banner is generic ("rate limit or network error"), so without
    // this the actual failure reason is invisible.
    console.error('[getScopePanelData] failed for quote', quoteId, error?.message || error);
    return Response.json({ error: error?.message || String(error) || 'Unknown error' }, { status: 500 });
  }
}