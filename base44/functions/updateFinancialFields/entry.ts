import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { computeQuoteCommission } from '../../shared/commissionCalc.ts';
import { isCommissionLocked } from '../../shared/commissionLock.ts';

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

    // When finance sets commission_percent, recompute commission_amount (and
    // commission_slab) from the split: the Tub-to-Shower flat $250 floor is
    // scoped to the eligible line items, the rest pays the entered percent.
    // This keeps the stored amount consistent with the new scoped rule, so the
    // client never has to ship a precomputed amount alongside the percent.
    // Commission payout lock: once finance has recorded any consultant payout
    // for this job, the payable commission is frozen. Setting a new percent
    // later (or an add-on pricing update landing in the totals) must not
    // recompute the amount finance already paid against.
    let commissionLocked = false;
    try {
      const reports = report_id
        ? await base44.asServiceRole.entities.QuoteReport.filter({ id: report_id })
        : await base44.asServiceRole.entities.QuoteReport.filter({ quote_id });
      commissionLocked = isCommissionLocked(reports?.[0]);
    } catch {
      // No report readable → nothing has been paid against this job yet.
    }

    if (isFinance && cleanQuote.commission_percent !== undefined && !commissionLocked) {
      try {
        const quotes = await base44.asServiceRole.entities.Quote.filter({ id: quote_id });
        const q = quotes[0];
        if (q) {
          const serviceItems = await base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id });
          const materialItems = await base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id });
          let slabs: any[] = [];
          try {
            slabs = await base44.asServiceRole.entities.CommissionSlab.list('sort_order', 100);
          } catch { /* empty slabs fall back to the hardcoded tiers */ }
          const hasLineItems = serviceItems.length > 0 || materialItems.length > 0;
          const percent = Number(cleanQuote.commission_percent) || 0;
          if (hasLineItems) {
            const result = computeQuoteCommission(q, serviceItems, materialItems, slabs, percent > 0 ? percent : null);
            cleanQuote.commission_amount = result.amount;
            cleanQuote.commission_slab = result.slab;
          } else {
            const quoteTotal = Number(q.subtotal) || Number(q.total) || 0;
            const isT2S = q.renovation_type === 'Tub to Shower Conversion';
            if (isT2S && quoteTotal < 9000) {
              cleanQuote.commission_amount = 250;
              cleanQuote.commission_slab = 'Flat $250';
            } else {
              cleanQuote.commission_amount = Math.round(((quoteTotal * (percent > 0 ? percent : 9)) / 100) * 100) / 100;
              cleanQuote.commission_slab = `${percent > 0 ? percent : 9}%`;
            }
          }
        }
      } catch {
        // Recomputation best-effort: fall back to whatever the client sent.
      }
    }

    if (Object.keys(cleanQuote).length) {
      await base44.entities.Quote.update(quote_id, cleanQuote);
    }

    let usedReportId = report_id || null;
    if (Object.keys(cleanReport).length) {
      // Always write onto the quote's existing report. Creating a second, partial
      // report row (what happened whenever the caller had no report id) left the
      // payout on a row the Commissions panel never reads, and the payment
      // auto-populate later deleted it as a duplicate — finance's entry vanished.
      if (!usedReportId) {
        const rows = await base44.asServiceRole.entities.QuoteReport.filter({ quote_id });
        const score = (r: any) => {
          const payouts = (Number(r.commission_paid_1) || 0) + (Number(r.commission_paid_2) || 0) + (Number(r.commission_paid_3) || 0);
          return (payouts > 0 ? 1000 : 0)
            + (r.payment_1_verified ? 10 : 0) + (r.payment_2_verified ? 10 : 0) + (r.payment_3_verified ? 10 : 0)
            + (r.payment_1_amount ? 1 : 0) + (r.payment_2_amount ? 1 : 0) + (r.payment_3_amount ? 1 : 0);
        };
        const best = [...(rows || [])].sort((a, b) => score(b) - score(a))[0];
        usedReportId = best?.id || null;
      }
      if (usedReportId) {
        await base44.entities.QuoteReport.update(usedReportId, cleanReport);
      } else {
        const created = await base44.entities.QuoteReport.create({ quote_id, ...cleanReport });
        usedReportId = created?.id || null;
      }
    }

    return Response.json({ ok: true, report_id: usedReportId });
  } catch (error) {
    return Response.json({ error: error.message || 'Unknown error' }, { status: 500 });
  }
}