import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { getCurrentUser } from '../../shared/getCurrentUser.ts';

// Roles permitted to edit commission / payment verification fields.
const FINANCE_ROLES = new Set(['admin', 'finance', 'contract_admin']);
// Roles permitted to flip a quote to "Sold Paid in Full".
const PAID_IN_FULL_ROLES = new Set(['admin', 'finance', 'sales_manager', 'scheduling']);
// Roles permitted to mark a job complete (verify P3) — the scheduling "complete" flow.
const COMPLETE_ROLES = new Set(['admin', 'finance', 'scheduling']);

const FINANCE_QUOTE_FIELDS = new Set([
  'commission_percent', 'commission_amount', 'commission_override_by_finance',
  'commission_slab', 'consultant_paid', 'consultant_paid_date', 'consultant_paid_by',
]);

// Scheduling may set P3 verified + date as the "mark job complete" action.
const SCHEDULING_REPORT_FIELDS = new Set(['payment_3_verified', 'payment_3_date']);

const FINANCE_REPORT_FIELDS = new Set([
  'payment_1_amount', 'payment_1_date', 'payment_1_verified', 'payment_1_status', 'payment_1_declined_notes', 'payment_1_reprocess_date',
  'payment_2_amount', 'payment_2_date', 'payment_2_verified', 'payment_2_status', 'payment_2_declined_notes', 'payment_2_reprocess_date',
  'payment_3_amount', 'payment_3_date', 'payment_3_verified', 'payment_3_status', 'payment_3_declined_notes', 'payment_3_reprocess_date',
  'commission_paid_1', 'commission_paid_2', 'commission_paid_3',
  'commission_billed_1', 'commission_billed_1_date', 'commission_invoice_url_1',
  'commission_billed_2', 'commission_billed_2_date', 'commission_invoice_url_2',
  'commission_billed_3', 'commission_billed_3_date', 'commission_invoice_url_3',
  'addon_payment_date', 'addon_payment_verified', 'disposal_fee', 'hd_fee_pct',
]);

export default async function (req) {
  try {
    let base44;
    try {
      base44 = createClientFromRequest(req);
    } catch (e) {
      console.error('[updateFinancialFields] createClientFromRequest failed:', e?.message || String(e));
      return Response.json({ error: 'Auth client init failed' }, { status: 500 });
    }
    const body = await req.json().catch(() => ({}));
    const { quote_id, quote_fields, report_id, report_fields, caller_email, caller_role } = body;
    if (!quote_id) return Response.json({ error: 'quote_id required' }, { status: 400 });

    const user = await getCurrentUser(base44, req, caller_email, caller_role);
    const role = user?.role || null;
    const resolvedEmail = user?.email || caller_email || null;
    if (!role) return Response.json({ error: `Unauthorized — could not resolve role (email=${resolvedEmail || 'none'})` }, { status: 401 });

    const isFinance = FINANCE_ROLES.has(role);
    const canPaidInFull = PAID_IN_FULL_ROLES.has(role);
    const canComplete = COMPLETE_ROLES.has(role);
    // Diagnostic: record the caller's role + the resulting permission flags so a
    // stale deployment (or a role that unexpectedly resolves to a non-finance
    // value) is visible in the function logs instead of failing silently.
    console.log('[updateFinancialFields] role=', role, 'isFinance=', isFinance, 'canComplete=', canComplete, 'report_fields=', Object.keys(report_fields || {}));

    // Build a role-gated, field-whitelisted patch for the Quote.
    const cleanQuote = {};
    for (const [k, v] of Object.entries(quote_fields || {})) {
      if (k === 'status') {
        if (canPaidInFull && v === 'Sold Paid in Full') cleanQuote.status = v;
      } else if (FINANCE_QUOTE_FIELDS.has(k)) {
        if (isFinance) cleanQuote[k] = v;
      }
    }

    // Build a role-gated, field-whitelisted patch for the QuoteReport.
    const cleanReport = {};
    for (const [k, v] of Object.entries(report_fields || {})) {
      // payment_3_verified / payment_3_date are writable by scheduling (the
      // "mark job complete" flow) AND by finance roles (admin/finance/
      // contract_admin, who verify/unverify payments). contract_admin is a
      // finance role but not a complete role, so it must be admitted here too.
      if (SCHEDULING_REPORT_FIELDS.has(k)) {
        if (canComplete || isFinance) cleanReport[k] = v;
      } else if (FINANCE_REPORT_FIELDS.has(k)) {
        if (isFinance) cleanReport[k] = v;
      }
    }

    if (Object.keys(cleanQuote).length === 0 && Object.keys(cleanReport).length === 0) {
      console.warn('[updateFinancialFields] 403 — no permitted fields for role', role, 'requested=', { quote_fields: Object.keys(quote_fields || {}), report_fields: Object.keys(report_fields || {}) });
      return Response.json({ error: `No permitted fields for role "${role}" (isFinance=${isFinance}). Requested report fields: ${Object.keys(report_fields || {}).join(', ') || 'none'}` }, { status: 403 });
    }

    // Write via the service role so the role whitelist above is the sole access
    // gate. The user-scoped .update-by-id endpoint 403s for published-app user
    // tokens (the same platform quirk that broke auth.me() and Quote.get), so a
    // user-scoped update would fail even for roles permitted by the whitelist.
    const svc = base44.asServiceRole;
    if (Object.keys(cleanQuote).length) {
      await svc.entities.Quote.update(quote_id, cleanQuote);
    }
    if (Object.keys(cleanReport).length) {
      if (report_id) {
        await svc.entities.QuoteReport.update(report_id, cleanReport);
      } else {
        await svc.entities.QuoteReport.create({ quote_id, ...cleanReport });
      }
    }

    return Response.json({ ok: true, resolved: { role, email: resolvedEmail, isFinance, canPaidInFull, canComplete, wrote_quote: Object.keys(cleanQuote), wrote_report: Object.keys(cleanReport) } });
  } catch (error) {
    console.error('[updateFinancialFields] outer catch:', error?.message || String(error), error?.stack?.split('\n').slice(0,4).join(' | '));
    return Response.json({ error: error.message || 'Unknown error' }, { status: 500 });
  }
}