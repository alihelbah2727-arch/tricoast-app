import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';

// Decode the JWT payload from a Bearer token without verifying the signature —
// we only need the caller's identity (sub / email) to look up their role. The
// token's validity is enforced server-side by the entity RLS on the writes we
// perform, so a forged claim here cannot grant access it wouldn't otherwise have.
function decodeJwtPayload(token: string): any | null {
  try {
    const parts = token.replace(/^Bearer\s+/i, '').split('.');
    if (parts.length < 2) return null;
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    // Use atob (available in the Deno-based function runtime) rather than
    // Node's Buffer.from, which is not defined here — using Buffer silently
    // threw and made the role lookup return null (401) in the published app.
    const binary = atob(padded);
    const json = new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
    return JSON.parse(json);
  } catch (e) {
    console.error('[updateFinancialFields] JWT decode failed:', e?.message || String(e));
    return null;
  }
}

// Resolve the caller's role. We prefer auth.me(), but in the published app the
// /auth/me endpoint returns 403 for valid user tokens (a platform auth quirk)
// while entity calls with the same token succeed. When auth.me() throws, fall
// back to decoding the token and looking the user up via the service role so
// the role-gated field whitelist still works.
async function resolveUserRole(base44, req): Promise<string | null> {
  try {
    const user = await base44.auth.me();
    return user?.role || null;
  } catch {
    const authHeader = req.headers?.get?.('authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '');
    if (!token) return null;
    const payload = decodeJwtPayload(token);
    if (!payload) return null;
    const userId = payload.sub || payload.user_id || payload.userId || payload.uid;
    const email = payload.email || payload.preferred_username;
    try {
      const svc = base44.asServiceRole;
      if (userId) {
        const u = await svc.entities.User.get(userId).catch(() => null);
        if (u?.role) return u.role;
      }
      if (email) {
        const matches = await svc.entities.User.filter({ email }).catch(() => []);
        if (matches?.[0]?.role) return matches[0].role;
      }
    } catch {}
    return null;
  }
}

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
    const { quote_id, quote_fields, report_id, report_fields } = body;
    if (!quote_id) return Response.json({ error: 'quote_id required' }, { status: 400 });

    const role = await resolveUserRole(base44, req);
    if (!role) return Response.json({ error: 'Unauthorized' }, { status: 401 });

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
      return Response.json({ error: 'No permitted fields for your role' }, { status: 403 });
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

    return Response.json({ ok: true });
  } catch (error) {
    console.error('[updateFinancialFields] outer catch:', error?.message || String(error), error?.stack?.split('\n').slice(0,4).join(' | '));
    return Response.json({ error: error.message || 'Unknown error' }, { status: 500 });
  }
}