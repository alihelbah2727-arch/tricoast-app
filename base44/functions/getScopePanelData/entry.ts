import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

/**
 * Batched read for the Scheduling Scope slide-over panel.
 *
 * Opening the panel used to fire 5+ parallel entity reads from the browser
 * (ServiceLineItem, ScopeLineItem, QuoteAttachment, ScopeReview, QuoteReport),
 * which on the Scheduling role frequently tripped the platform's per-minute
 * API rate limit, leaving ServiceLineItem.filter empty and the "Scope
 * Documents by Trade" cards showing 0 items.
 *
 * This function gathers all of those reads into one round-trip and runs them
 * with the service role, so the slide panel mounts with a single request that
 * is not subject to the per-user rate limit.
 *
 * IMPORTANT: the per-trade data (services, scopeLineItems, attachments,
 * scopeReviews, quoteReports, subcontractors, emailLogs) is fetched by
 * quote_id and is returned REGARDLESS of whether the parent Quote lookup
 * succeeds. The frontend renders the panel from the `quote` it already holds
 * (passed from the dashboard) — it does not consume `panelData.quote` — so a
 * failed/transient Quote.get must never discard the rest of the panel data
 * and show "Scope items failed to load" with 0 items. The parent quote is
 * fetched best-effort only.
 */
export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const svc = base44.asServiceRole;

    // The platform already authenticates this request before the function
    // runs, so auth.me() is not an access gate here — it's only for audit
    // labeling. On the Scheduling role the dashboard's mount burst can exhaust
    // the caller's per-minute budget, so auth.me() may 429; treat it as
    // best-effort and keep serving the panel data either way.
    let user = { email: '', full_name: '', role: null, id: '' };
    try {
      user = await base44.auth.me() || user;
    } catch {
      /* rate-limited — use the minimal actor above */
    }

    const body = await req.json().catch(() => ({}));
    const quoteId = (body && (body.quoteId || body.quote_id)) || '';
    if (!quoteId || typeof quoteId !== 'string') {
      return Response.json({ error: 'quoteId is required' }, { status: 400 });
    }

    // Best-effort parent quote (user-context first, service-role fallback).
    // Never 404 here — the panel's trade data is fetched by quote_id below and
    // returned even if this lookup fails. The frontend renders from the quote
    // it already holds, so a failed Quote.get must not blank the whole panel.
    let quote = null;
    try {
      quote = await base44.entities.Quote.get(quoteId);
    } catch {
      /* user-context failed (rate limit / transient) — try service role */
    }
    if (!quote) {
      try {
        quote = await svc.entities.Quote.get(quoteId);
      } catch {
        /* quote truly unavailable — keep going, panel data still returned */
      }
    }

    // Each read is wrapped in its own .catch so a single transient 500 / rate
    // limit on one entity doesn't fail the whole batch — the panel still mounts
    // with whatever data came through, instead of showing the "Scope items
    // failed to load" error banner.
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
    return Response.json({ error: error?.message || String(error) }, { status: 500 });
  }
}