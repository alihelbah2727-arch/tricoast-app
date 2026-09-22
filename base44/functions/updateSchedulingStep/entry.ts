import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';

// The only Quote fields that count as "scheduling actions" and are therefore
// gated behind the critical gates (Payment 1 verified + Contract signed).
// Writes to these fields MUST go through this function so the gate is enforced
// server-side — no direct Quote.update() from the client can bypass it.
const SCHEDULING_FIELDS = new Set([
  'trade_start_dates',
  'job_start_date',
  'customer_delivery_date',
  'called_customer', 'called_customer_at', 'called_customer_by',
  'called_tentative_start', 'called_tentative_start_at', 'called_tentative_start_by',
  'called_confirmed_start', 'called_confirmed_start_at', 'called_confirmed_start_by',
  'scope_sent_trades', 'scope_sent_versions',
  'scheduling_notified',
  'scheduling_ready', 'scheduling_ready_checked_at', 'scheduling_ready_missing',
  'contractor_acceptance_verified', 'contractor_acceptance_verified_at', 'contractor_acceptance_verified_by',
  'project_manager_name', 'project_manager_email',
  'trade_contractors',
]);

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const { quote_id, fields, override = false } = body || {};
    if (!quote_id || !fields || typeof fields !== 'object') {
      return Response.json({ error: 'quote_id and fields are required' }, { status: 400 });
    }

    // Whitelist: only scheduling fields may be written through this function.
    const clean = {};
    for (const [k, v] of Object.entries(fields)) {
      if (SCHEDULING_FIELDS.has(k)) clean[k] = v;
    }
    if (Object.keys(clean).length === 0) {
      return Response.json({ error: 'No scheduling fields to update' }, { status: 400 });
    }

    const isAdmin = user.role === 'admin';
    // Admin override bypasses the gate (used by the "Override Locks" toggle).
    if (!(override && isAdmin)) {
      const quote = await base44.asServiceRole.entities.Quote.get(quote_id);
      if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });
      const reports = await base44.asServiceRole.entities.QuoteReport.filter({ quote_id });
      let p1Verified = (reports || []).some(r => r.payment_1_verified);
      // "Contract signed" mirrors the rest of the app (Signed Contracts page): the
      // customer e-signed (customer_signature_date / customer_signature) OR a signed
      // contract PDF was uploaded/frozen (signed_contract_url). Checking only
      // customer_signature_date left uploaded-contract jobs locked after P1 verified.
      let contractSigned = !!(quote.customer_signature_date || quote.customer_signature || quote.signed_contract_url);
      // Add-on/AFS children inherit the parent's P1/addon verification AND the
      // parent's signed contract — the child typically has neither of its own,
      // so without inheritance its scheduling actions stay locked (403) even
      // after the parent job is fully verified and under contract.
      if ((!p1Verified || !contractSigned) && quote.parent_quote_id) {
        const parentReports = await base44.asServiceRole.entities.QuoteReport.filter({ quote_id: quote.parent_quote_id });
        if (!p1Verified) {
          p1Verified = (parentReports || []).some(r => r.payment_1_verified || r.addon_payment_verified);
        }
        if (!contractSigned) {
          const parents = await base44.asServiceRole.entities.Quote.filter({ id: quote.parent_quote_id });
          const parent = parents && parents[0];
          if (parent) {
            contractSigned = !!(parent.customer_signature_date || parent.customer_signature || parent.signed_contract_url);
          }
        }
      }
      if (!p1Verified || !contractSigned) {
        const missing = [];
        if (!p1Verified) missing.push('Payment 1 verified');
        if (!contractSigned) missing.push('Contract signed');
        return Response.json(
          { error: `Scheduling locked — complete first: ${missing.join(' + ')}`, missing },
          { status: 403 }
        );
      }
    }

    const updated = await base44.entities.Quote.update(quote_id, clean);
    return Response.json({ ok: true, quote: updated });
  } catch (error) {
    return Response.json({ error: error.message || 'Unknown error' }, { status: 500 });
  }
}