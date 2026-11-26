import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { retryWithBackoff } from '../../shared/retryWithBackoff.ts';

// The active subcontractor list is identical for every job and is the heaviest
// single read in this panel (up to 200 rows). It used to be read again on every
// panel open, so opening a handful of jobs multiplied the app's read traffic and
// helped exhaust the app-wide read budget. It now serves from a short-lived
// cache; a subcontractor added in the app appears within a few minutes.
const SUB_TTL_MS = 5 * 60_000;
let subCache: { value: any[]; at: number } | null = null;

// A read that is turned away is retried at most twice. Retrying further
// multiplied the traffic exactly while the app-wide read budget was already
// exhausted, which is what kept the ceiling hit for longer.
const read = <T,>(fn: () => Promise<T>) => retryWithBackoff(fn, { maxRetries: 2 });

async function activeSubcontractors(svc: any): Promise<any[]> {
  const now = Date.now();
  if (subCache && now - subCache.at < SUB_TTL_MS) return subCache.value;
  const rows = await read(() => svc.entities.Subcontractor.filter({ is_active: true }, null, 200));
  subCache = { value: rows || [], at: now };
  return subCache.value;
}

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
    // Each read is retried briefly: when the app's shared read budget is briefly
    // exhausted these calls come back turned away, and returning an empty list
    // made the panel look like the job had no scope at all. The two reads the
    // panel cannot work without (services, scope lines) still surface a real
    // error rather than pretending the job is empty.
    const [services, scopeLineItems, attachments, scopeReviews, quoteReports, subcontractors, emailLogs] = await Promise.all([
      read(() => svc.entities.ServiceLineItem.filter({ quote_id: quoteId })),
      read(() => svc.entities.ScopeLineItem.filter({ quote_id: quoteId })),
      read(() => svc.entities.QuoteAttachment.filter({ quote_id: quoteId })).catch(() => []),
      read(() => svc.entities.ScopeReview.filter({ quote_id: quoteId })).catch(() => []),
      read(() => svc.entities.QuoteReport.filter({ quote_id: quoteId })).catch(() => []),
      activeSubcontractors(svc).catch(() => []),
      // The Communications thread only needs the most recent exchanges; reading
      // 200 rows per panel open was one of the heaviest single reads here.
      read(() => svc.entities.EmailLog.filter({ quote_id: quoteId }, '-created_date', 50)).catch(() => []),
    ]);

    // AFS change orders on this job. Their adjustment lines belong in this
    // job's own trade scope documents (credited at the ORIGINAL trade price),
    // so the panel receives them alongside the job's own services.
    let afsServices: any[] = [];
    if (!quote.parent_quote_id) {
      const children = await read(() => svc.entities.Quote.filter({ parent_quote_id: quoteId })).catch(() => []);
      const afsChildren = (children || []).filter((c: any) => c?.renovation_type === 'AFS Add-on');
      if (afsChildren.length) {
        // One read for every add-on's lines instead of one read per add-on.
        const lines = await read(() => svc.entities.ServiceLineItem.filter({
          quote_id: { $in: afsChildren.map((c: any) => c.id) },
        })).catch(() => []);
        const byId = new Map(afsChildren.map((c: any) => [c.id, c]));
        afsServices = (lines || []).map((line: any) => ({
          ...line,
          afs_quote_number: byId.get(line.quote_id)?.quote_number || '',
        }));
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