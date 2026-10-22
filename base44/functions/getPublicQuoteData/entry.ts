import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { retryWithBackoff } from '../../shared/retryWithBackoff.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { quote_id } = await req.json();

    if (!quote_id) {
      return Response.json({ error: 'quote_id is required' }, { status: 400 });
    }

    // Use service role to allow access without user authentication.
    // Retried: the platform limits entity traffic per minute, and a customer
    // opening the contract link must not be told the contract does not exist.
    const [quotesResult, services, materials] = await retryWithBackoff(() => Promise.all([
      base44.asServiceRole.entities.Quote.filter({ id: quote_id }),
      base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id }),
      base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id }),
    ]));

    const quote = quotesResult[0] || null;

    // For merged quotes, expose minimal source-quote info (id, renovation_type,
    // quote_number, total) so the public view can render a separate header per
    // source quote — even when several share the same renovation type.
    let sourceQuotes = [];
    if (quote && Array.isArray(quote.merged_from_quote_ids) && quote.merged_from_quote_ids.length > 0) {
      sourceQuotes = (await Promise.all(
        quote.merged_from_quote_ids.map(qid =>
          base44.asServiceRole.entities.Quote.filter({ id: qid }).then(r => r[0] || null).catch(() => null)
        )
      )).filter(Boolean).map(sq => ({
        id: sq.id,
        quote_number: sq.quote_number || '',
        renovation_type: sq.renovation_type || '',
        total: sq.total || 0,
      }));
    }

    // Strip internal cost / margin / workflow fields before exposing to the
    // unauthenticated public quote view — only customer-facing pricing remains.
    const QUOTE_INTERNAL = [
      'commission_slab', 'commission_percent', 'commission_amount', 'commission_override_by_finance',
      'consultant_paid', 'consultant_paid_date', 'consultant_paid_by',
      'materials_markup_pct', 'materials_markup',
      'approval_status', 'approved_by', 'approval_notes', 'approval_requested_at',
      'documentation_status', 'documentation_notes',
      'scheduling_notified', 'scheduling_ready', 'scheduling_ready_checked_at', 'scheduling_ready_missing',
      'trade_start_dates', 'trade_contractors', 'job_installers', 'job_accepted_by_contractor', 'job_accepted_at',
      'job_accepted_by_name', 'job_accepted_by_email', 'contractor_acceptance_verified',
      'contractor_acceptance_verified_at', 'contractor_acceptance_verified_by',
      'scope_sent_trades', 'scope_sent_versions', 'called_customer', 'called_customer_at', 'called_customer_by',
      'called_tentative_start', 'called_tentative_start_at', 'called_tentative_start_by',
      'called_confirmed_start', 'called_confirmed_start_at', 'called_confirmed_start_by',
      'scheduling_notes', 'pm_checklist', 'voc_review_status', 'voc_review_requested_at',
      'voc_review_responded_at', 'voc_customer_email_sent', 'voc_customer_email_sent_at',
    ];
    const SERVICE_INTERNAL = [
      'scope_labour_prices', 'approved_unit_price', 'approval_status', 'approved_by', 'approved_at',
      'stale_notified_at', 'is_hidden_from_subcontractor', 'include_management_fee',
      'source_quote_id', 'source_renovation_type', 'sort_order', 'assigned_scopes',
      'assigned_contractor_name', 'assigned_contractor_trade',
    ];
    const strip = (obj, keys) => {
      if (Array.isArray(obj)) return obj.map((o) => strip(o, keys));
      if (!obj || typeof obj !== 'object') return obj;
      const out = { ...obj };
      for (const k of keys) delete out[k];
      return out;
    };
    const safeQuote = strip(quote, QUOTE_INTERNAL);
    const safeServices = strip(services, SERVICE_INTERNAL);
    return Response.json({ quote: safeQuote, services: safeServices, materials, sourceQuotes });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});