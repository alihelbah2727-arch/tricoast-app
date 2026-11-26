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
  try {
    const base44 = createClientFromRequest(req);
    // No usable session (an app preview, or a tab whose session expired) is a
    // "not signed in" answer, not a server failure. The identity lookup throws in
    // that case, and the catch-all below turned it into a 500 that the Scheduling
    // scope panel reported as a broken function on every retry.
    let user = null;
    try {
      user = await base44.auth.me();
    } catch (_) {
      user = null;
    }
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const quoteId = (body && (body.quoteId || body.quote_id)) || '';
    if (!quoteId || typeof quoteId !== 'string') {
      return Response.json({ error: 'quoteId is required' }, { status: 400 });
    }

    // Guard: caller must already have read access to the parent quote before
    // the panel data is released. This keeps per-record visibility identical
    // to the previous user-scoped behavior.
    let quote;
    try {
      quote = await base44.entities.Quote.get(quoteId);
    } catch {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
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
    const [services, scopeLineItems, attachments, scopeReviews, quoteReports, subcontractors, emailLogs] = await Promise.all([
      svc.entities.ServiceLineItem.filter({ quote_id: quoteId }),
      svc.entities.ScopeLineItem.filter({ quote_id: quoteId }),
      svc.entities.QuoteAttachment.filter({ quote_id: quoteId }).catch(() => []),
      svc.entities.ScopeReview.filter({ quote_id: quoteId }).catch(() => []),
      svc.entities.QuoteReport.filter({ quote_id: quoteId }).catch(() => []),
      svc.entities.Subcontractor.filter({ is_active: true }, null, 200).catch(() => []),
      svc.entities.EmailLog.filter({ quote_id: quoteId }, '-created_date', 200).catch(() => []),
    ]);

    // AFS change orders on this job. Their adjustment lines belong in this
    // job's own trade scope documents (credited at the ORIGINAL trade price),
    // so the panel receives them alongside the job's own services.
    let afsServices: any[] = [];
    if (!quote.parent_quote_id) {
      const children = await svc.entities.Quote.filter({ parent_quote_id: quoteId }).catch(() => []);
      const afsChildren = (children || []).filter((c: any) => c?.renovation_type === 'AFS Add-on');
      if (afsChildren.length) {
        const grouped = await Promise.all(afsChildren.map(async (child: any) => {
          const lines = await svc.entities.ServiceLineItem.filter({ quote_id: child.id }).catch(() => []);
          return (lines || []).map((line: any) => ({ ...line, afs_quote_number: child.quote_number || '' }));
        }));
        afsServices = grouped.flat();
      }
    }

    return Response.json({
      quote,
      services,
      afsServices,
      scopeLineItems,
      attachments,
      scopeReviews,
      quoteReports,
      subcontractors,
      emailLogs,
    });
  } catch (error) {
    return Response.json({ error: error?.message || String(error) }, { status: 500 });
  }
}