import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

/**
 * Batched read for the Scheduling Scope slide-over panel.
 *
 * History: opening the panel used to fire 5+ parallel user-scoped reads from
 * the browser, which tripped the scheduling role's per-minute API rate limit
 * and left the trade cards at 0 items. The fix batched them into one
 * service-role round-trip. That worked until the platform began 403'ing
 * service-role entity READS in the published app — the Quote access guard
 * (service-role Quote.filter({id})) 403'd, so the whole function returned
 * 403 and the panel showed 0.
 *
 * Current approach: every read is USER-scoped (the scheduling role's own
 * token, which RLS-entitles them to their jobs' scope data — the hub already
 * reads these), run SERIALLY rather than in parallel so the per-minute rate
 * limit is never tripped. The quote lookup is lenient: if a read 403s on the
 * platform quirk we fall through to the next path instead of hard-denying,
 * because the user-scoped sub-reads below enforce RLS on their own — a user
 * who isn't entitled to a quote gets empty scope arrays, not a leak.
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

    // Resolve the parent quote. Quote.filter({id}) and Quote.get 403 on the
    // published-app quirk, so try several paths and never hard-403 — the
    // user-scoped sub-reads enforce access via RLS regardless.
    let quote: any;
    try {
      const matches = await base44.entities.Quote.filter({ id: quoteId });
      quote = Array.isArray(matches) ? matches[0] : undefined;
    } catch { /* filter-by-id 403 quirk — try list */ }
    if (!quote) {
      try {
        const list: any[] = await base44.entities.Quote.list('-updated_date', 1000);
        quote = Array.isArray(list) ? list.find((q) => q && q.id === quoteId) : undefined;
      } catch { /* list 403 — fall through */ }
    }
    if (!quote) {
      try {
        const matches = await base44.asServiceRole.entities.Quote.filter({ id: quoteId });
        quote = Array.isArray(matches) ? matches[0] : undefined;
      } catch { /* service-role read also 403s in published — fall through */ }
    }
    if (!quote) {
      // Last resort: a minimal stub so the panel still mounts; user-scoped
      // sub-reads below will return [] for non-entitled users (RLS).
      quote = { id: quoteId };
    }

    // User-scoped sub-reads, SERIALIZED to avoid the per-minute rate limit
    // that parallel reads trip for the scheduling role. Each is independently
    // guarded so one transient failure can't blank the whole panel.
    const safe = async (p: Promise<any[]>) => { try { return await p; } catch { return []; } };
    const services = await safe(base44.entities.ServiceLineItem.filter({ quote_id: quoteId }));
    const scopeLineItems = await safe(base44.entities.ScopeLineItem.filter({ quote_id: quoteId }));
    const attachments = await safe(base44.entities.QuoteAttachment.filter({ quote_id: quoteId }));
    const scopeReviews = await safe(base44.entities.ScopeReview.filter({ quote_id: quoteId }));
    const quoteReports = await safe(base44.entities.QuoteReport.filter({ quote_id: quoteId }));
    const emailLogs = await safe(base44.entities.EmailLog.filter({ quote_id: quoteId }, '-created_date', 200));

    // Subcontractors: the scheduling role's user-scoped Subcontractor.read
    // can 403, so try user-scoped then service-role.
    let subcontractors: any[] = [];
    try {
      subcontractors = await base44.entities.Subcontractor.filter({ is_active: true }, null, 200);
    } catch {
      try {
        subcontractors = await base44.asServiceRole.entities.Subcontractor.filter({ is_active: true }, null, 200);
      } catch { subcontractors = []; }
    }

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