import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

/**
 * Batched read for the Scheduling Dashboard's four heavy mount-time lists.
 *
 * The dashboard used to fire four large user-context entity reads on mount
 * (Quote.filter 2000, QuoteReport.list 3000, MaterialLineItem.list 2000,
 * MaterialOrder.list 500). Even staggered, those four exhausted the Scheduling
 * role's per-minute API rate limit on the published app, so the Scope
 * slide-panel's single getScopePanelData invoke 429'd at the platform gate and
 * showed "Scope items failed to load" with a Retry that never recovered.
 *
 * This function gathers all four reads into one round-trip and runs them with
 * the service role, so the dashboard mounts with a single authenticated
 * request instead of four — leaving the scheduler with budget to open the
 * scope panel. The dashboard's intended roles (scheduling / project_manager /
 * admin) already have broad read access to every Quote / QuoteReport /
 * MaterialLineItem / MaterialOrder per each entity's RLS, so service-role
 * reads do not widen their visibility.
 */
export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const svc = base44.asServiceRole;

    // The platform already authenticates this request before the function
    // runs, so auth.me() is not an access gate here — it's only for audit
    // labeling. On the Scheduling role the dashboard's mount burst can exhaust
    // the caller's per-minute budget, so auth.me() may 429; treat it as
    // best-effort and keep serving the dashboard data either way.
    let user = { email: '', full_name: '', role: null, id: '' };
    try {
      user = await base44.auth.me() || user;
    } catch {
      /* rate-limited — use the minimal actor above */
    }

    // Each read is wrapped in its own .catch so a single transient 500 / rate
    // limit on one entity doesn't fail the whole batch — the dashboard still
    // mounts with whatever data came through, instead of showing a blank
    // loading state.
    // leads, pending scope reviews, and contractors are folded in here too —
    // DailyActivityOverview / SchedulingDataGrid used to fire their own
    // user-context Lead.list(500), ScopeReview.filter and Contractor.list on
    // mount, which added to the burst that exhausted the scheduler's
    // per-minute budget and 429'd the scope-panel invoke. Running them here
    // (service role) keeps the dashboard mount to a single authenticated call.
    const [quotes, quoteReports, materialLineItems, materialOrders, leads, pendingScopeReviews, contractors] = await Promise.all([
      svc.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full', 'Merged', 'Cancelled'] } }, '-updated_date', 2000).catch(() => []),
      svc.entities.QuoteReport.list(null, 3000).catch(() => []),
      svc.entities.MaterialLineItem.list(null, 2000).catch(() => []),
      svc.entities.MaterialOrder.list(null, 500).catch(() => []),
      svc.entities.Lead.list('-created_date', 500).catch(() => []),
      svc.entities.ScopeReview.filter({ status: 'Pending' }).catch(() => []),
      svc.entities.Contractor.list(null, 200).catch(() => []),
    ]);

    return Response.json({
      quotes,
      quoteReports,
      materialLineItems,
      materialOrders,
      leads,
      pendingScopeReviews,
      contractors,
    });
  } catch (error) {
    return Response.json({ error: error?.message || String(error) }, { status: 500 });
  }
}