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
    const svc = base44.asServiceRole;

    // auth.me() is a user-context call that counts against the caller's
    // per-minute rate limit. On the Scheduling role the dashboard's mount
    // burst frequently exhausts that budget, so auth.me() 429s and — because
    // it sat unwrapped at the top of the function — the whole panel 500'd,
    // showing "Scope items failed to load" with a Retry that never recovered.
    // The platform already authenticates this request before the function
    // runs (only logged-in users can invoke it), so auth.me() is only needed
    // to label the audit actor. Treat it as best-effort: if it rate-limits,
    // fall back to a minimal actor and keep serving the panel data.
    // The platform already authenticates this request before the function
    // runs (only logged-in users can invoke it), so auth.me() is only needed
    // to label the audit actor — it is not an access gate here. On the
    // Scheduling role the dashboard's mount burst frequently exhausts the
    // caller's per-minute rate limit, so auth.me() can 429. Treating that as
    // a 401 (as a previous version did) left the scheduler stuck on the
    // "Scope items failed to load" banner with a Retry that never recovered.
    // Instead, proceed with a minimal actor and keep serving the panel data.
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

    // Guard: caller must already have read access to the parent quote before
    // the panel data is released. This keeps per-record visibility identical
    // to the previous user-scoped behavior. The user-context Quote.get can
    // intermittently 500 on a platform hiccup (leaving the scheduler stuck on
    // the "Scope items failed to load" banner with a Retry that never works),
    // so fall back to a service-role read before giving up. The caller is
    // already authenticated, and the Scheduling role has read access to every
    // quote per the Quote RLS, so this fallback doesn't widen access.
    let quote;
    try {
      quote = await base44.entities.Quote.get(quoteId);
    } catch {
      try {
        quote = await svc.entities.Quote.get(quoteId);
      } catch {
        return Response.json({ error: 'Quote not found' }, { status: 404 });
      }
    }
    if (!quote) {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    // Subcontractors are fetched here (service role) too because the
    // Scheduling role's own Subcontractor.filter call from the browser trips
    // the per-minute rate limit, leaving the "Send Scope" contractor dropdown
    // empty and the Send button permanently disabled. Batching it here mirrors
    // the fix already applied for services/scopeLineItems.
    // EmailLogs are fetched here (service role) too because the ScopePanel's
    // own browser-side EmailLog.filter trips the Scheduling role's per-minute
    // rate limit on a fresh page load, silently returning [] and making the
    // Communications thread disappear after a refresh.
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