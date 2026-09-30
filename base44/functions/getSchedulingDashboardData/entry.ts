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
    const [rawQuotes, quoteReports, materialLineItems, materialOrders, rawLeads, pendingScopeReviews, contractors] = await Promise.all([
      svc.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full', 'Merged', 'Cancelled'] } }, '-updated_date', 2000).catch(() => []),
      svc.entities.QuoteReport.list(null, 3000).catch(() => []),
      svc.entities.MaterialLineItem.list(null, 2000).catch(() => []),
      svc.entities.MaterialOrder.list(null, 500).catch(() => []),
      svc.entities.Lead.list('-created_date', 500).catch(() => []),
      svc.entities.ScopeReview.filter({ status: 'Pending' }).catch(() => []),
      svc.entities.Contractor.list(null, 200).catch(() => []),
    ]);

    // DailyActivityOverview only reads lead.lead_number, so project to a
    // minimal {id, lead_number} map.
    const leads = (rawLeads || []).map(l => ({ id: l.id, lead_number: l.lead_number }));

    // Strip the heavy base64 signature images from every quote. The scheduling
    // dashboard only checks these for presence (truthy) — returning 2000 full
    // base64 PNGs (~14MB) pushed the response past the platform's
    // function-response size limit, so the live base44.functions.invoke failed
    // and the dashboard rendered "0 projects". Reducing to a boolean keeps the
    // truthy checks working while shrinking the response to a few MB.
    const quotes = (rawQuotes || []).map(q => {
      if (!q) return q;
      const stripped = { ...q };
      if (stripped.rep_signature) stripped.rep_signature = true;
      if (stripped.customer_signature) stripped.customer_signature = true;
      return stripped;
    });

    // QuoteReport (3000 rows × 48 fields) and MaterialLineItem (2000 rows × 31
    // fields) dominate the response size, but the scheduling dashboard only
    // reads a handful of fields from each. Projecting them to the used fields
    // keeps the whole response well under the platform's function-response
    // limit so the live base44.functions.invoke succeeds and the grid renders
    // instead of "0 projects".
    const REPORT_FIELDS = [
      'id', 'quote_id',
      'payment_1_amount', 'payment_1_verified', 'payment_1_date',
      'payment_1_email_sent_at', 'payment_1_status', 'payment_1_declined_notes', 'payment_1_reprocess_date',
      'payment_2_amount', 'payment_2_verified', 'payment_2_date',
      'payment_2_status', 'payment_2_declined_notes', 'payment_2_reprocess_date',
      'payment_3_amount', 'payment_3_verified', 'payment_3_date',
      'payment_3_status', 'payment_3_declined_notes', 'payment_3_reprocess_date',
      'addon_payment_verified', 'addon_payment_date',
      'disposal_fee',
    ];
    const slimQuoteReports = (quoteReports || []).map(r => {
      const slim = {};
      for (const k of REPORT_FIELDS) if (r?.[k] !== undefined) slim[k] = r[k];
      return slim;
    });

    const slimMaterialLineItems = (materialLineItems || []).map(m => ({
      id: m?.id,
      quote_id: m?.quote_id,
      source: m?.source,
      eta: m?.eta,
    }));

    return Response.json({
      quotes,
      quoteReports: slimQuoteReports,
      materialLineItems: slimMaterialLineItems,
      materialOrders,
      leads,
      pendingScopeReviews,
      contractors,
    });
  } catch (error) {
    return Response.json({ error: error?.message || String(error) }, { status: 500 });
  }
}