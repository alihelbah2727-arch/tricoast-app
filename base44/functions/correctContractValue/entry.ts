import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { retryWithBackoff } from '../../shared/retryWithBackoff.ts';
import {
  applyCorrection,
  frozenValuePatch, pickLock } from '../../shared/contractLock.ts';

// An authorized correction is an owner-level action on a signed contract.
const CORRECTION_ROLES = ['admin', 'finance', 'contract_admin'];
const MIN_REASON_LENGTH = 10;

/**
 * Authorized correction of a locked contract value.
 *
 * The only way a locked value may change: the old and new values, the user, the
 * timestamp and the reason are all recorded on the lock (and in the job's
 * activity log), and the previous values stay in the correction history. The
 * quote's frozen fields are updated to the corrected value so dashboards,
 * finance, reports, payment milestones and contract documents all follow it.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await retryWithBackoff(() => base44.auth.me());
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!CORRECTION_ROLES.includes(user.role)) {
      return Response.json({ error: 'Only an admin, finance or contract admin can correct a locked contract value' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const { quote_id, reason, values } = body || {};
    if (!quote_id) return Response.json({ error: 'quote_id required' }, { status: 400 });
    if (!reason || String(reason).trim().length < MIN_REASON_LENGTH) {
      return Response.json({ error: `A reason of at least ${MIN_REASON_LENGTH} characters is required` }, { status: 400 });
    }
    if (!values || Object.keys(values).length === 0) {
      return Response.json({ error: 'Corrected value required' }, { status: 400 });
    }

    const [locks, lockQuote] = await Promise.all([
      retryWithBackoff(() => base44.asServiceRole.entities.ContractValueLock.filter({ quote_id })),
      retryWithBackoff(() => base44.asServiceRole.entities.Quote.get(quote_id)).catch(() => null),
    ]);
    const lock = pickLock(locks, lockQuote); // L20: the lock the quote points to, not the first listed
    if (!lock) return Response.json({ error: 'This contract is not locked — nothing to correct' }, { status: 404 });

    const corrected = applyCorrection(lock, {
      by: user.email,
      byName: user.full_name || user.display_name || user.email,
      reason: String(reason).trim(),
      values,
      now: new Date().toISOString(),
    });

    await base44.asServiceRole.entities.ContractValueLock.update(lock.id, {
      original: corrected.original,
      corrections: corrected.corrections,
      correction_count: corrected.correction_count,
      reconciliation_status: corrected.reconciliation_status,
    });

    const patch = frozenValuePatch(corrected);
    await base44.asServiceRole.entities.Quote.update(quote_id, patch);

    const latest = corrected.corrections[corrected.corrections.length - 1];
    try {
      await base44.asServiceRole.entities.QuoteActivityLog.create({
        quote_id,
        quote_number: lock.quote_number || '',
        actor_email: user.email,
        actor_name: user.full_name || user.email,
        action: 'contract_value_corrected',
        description: `Locked contract value corrected from $${latest.old_values.total} to $${latest.new_values.total}. Reason: ${latest.reason}`,
      });
    } catch (_) { /* audit is best-effort */ }

    return Response.json({ corrected: true, original: corrected.original, corrections: corrected.corrections });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}