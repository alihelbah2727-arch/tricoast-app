import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';

// The only Quote fields that count as "scheduling actions" and are therefore
// gated behind the critical gates (Payment 1 verified + Contract signed).
// Writes to these fields MUST go through this function so the gate is enforced
// server-side — no direct Quote.update() from the client can bypass it.
const SCHEDULING_FIELDS = new Set([
  'trade_start_dates',
  'job_start_date',
  'customer_delivery_date',
  'customer_delivery_time',
  'called_customer', 'called_customer_at', 'called_customer_by',
  'called_tentative_start', 'called_tentative_start_at', 'called_tentative_start_by',
  'called_confirmed_start', 'called_confirmed_start_at', 'called_confirmed_start_by',
  'scope_sent_trades', 'scope_sent_versions',
  'scheduling_notified',
  'scheduling_ready', 'scheduling_ready_checked_at', 'scheduling_ready_missing',
  'contractor_acceptance_verified', 'contractor_acceptance_verified_at', 'contractor_acceptance_verified_by',
  'project_manager_name', 'project_manager_email',
  'trade_contractors',
  'job_installers',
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

    // NOTE: The critical gates (Payment 1 verified + Contract signed) are
    // temporarily disabled. This function no longer rejects out-of-order writes;
    // it only enforces the scheduling-field whitelist. Re-enable by restoring
    // the gate checks that were here (see git history).
    const updated = await base44.entities.Quote.update(quote_id, clean);
    return Response.json({ ok: true, quote: updated });
  } catch (error) {
    return Response.json({ error: error.message || 'Unknown error' }, { status: 500 });
  }
}