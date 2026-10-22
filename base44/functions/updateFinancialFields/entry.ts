import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';

// Roles permitted to edit commission / payment verification fields.
const FINANCE_ROLES = new Set(['admin', 'finance', 'contract_admin']);
// Roles permitted to flip a quote to "Sold Paid in Full" — i.e. the CUSTOMER
// has paid in full, which is the marker every dashboard uses to archive the
// job. This is not the same as a consultant commission payout (consultant_paid
// / commission_paid_1-3), which never archives a job. contract_admin collects
// customer payments, so it belongs here.
const PAID_IN_FULL_ROLES = new Set(['admin', 'finance', 'contract_admin', 'sales_manager', 'scheduling']);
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
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const { quote_id, quote_fields, report_id, report_fields } = body;
    if (!quote_id) return Response.json({ error: 'quote_id required' }, { status: 400 });

    const role = user.role;
    const isFinance = FINANCE_ROLES.has(role);
    const canPaidInFull = PAID_IN_FULL_ROLES.has(role);
    const canComplete = COMPLETE_ROLES.has(role);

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
      return Response.json({ error: 'No permitted fields for your role' }, { status: 403 });
    }

    if (Object.keys(cleanQuote).length) {
      await base44.entities.Quote.update(quote_id, cleanQuote);
    }
    if (Object.keys(cleanReport).length) {
      if (report_id) {
        await base44.entities.QuoteReport.update(report_id, cleanReport);
      } else {
        await base44.entities.QuoteReport.create({ quote_id, ...cleanReport });
      }
    }

    return Response.json({ ok: true });
  } catch (error) {
    return Response.json({ error: error.message || 'Unknown error' }, { status: 500 });
  }
}