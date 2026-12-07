import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { retryWithBackoff } from '../../shared/retryWithBackoff.ts';
import {
  summarizeContractChanges,
  valueDrift, pickLock } from '../../shared/contractLock.ts';

// Signed-in callers allowed to ask for enforcement (the quote workflow calls
// this without a user context; the app calls it from the finance/admin surfaces).
const ENFORCE_ROLES = ['admin', 'finance', 'contract_admin', 'sales_manager', 'data_admin'];

/**
 * Re-asserts a locked contract value.
 *
 * Runs whenever a locked quote's value fields are written (by the "Enforce
 * Contract Value Lock" workflow) so a later save, a pricing/formula change, a
 * reopened status or a background automation can never replace the snapshot. It
 * also refreshes the approved-changes / credits / revised summary from the job's
 * child contracts. The original value is never recalculated here.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    const body = await req.json().catch(() => ({}));
    const quoteId = body.quote_id || body.entity_id || body?.data?.id || body?.event?.entity_id;
    if (!quoteId) return Response.json({ error: 'quote_id required' }, { status: 400 });

    if (user && !ENFORCE_ROLES.includes(user.role)) {
      return Response.json({ error: 'Not authorized' }, { status: 403 });
    }

    const [quote, locks] = await Promise.all([
      // A quote deleted between the event and this run needs no enforcement.
      retryWithBackoff(() => base44.asServiceRole.entities.Quote.get(quoteId)).catch(() => null),
      retryWithBackoff(() => base44.asServiceRole.entities.ContractValueLock.filter({ quote_id: quoteId })),
    ]);
    if (!quote) return Response.json({ enforced: false, reason: 'quote_not_found' });

    const lock = pickLock(locks, quote); // L20: the lock the quote points to
    if (!lock) return Response.json({ enforced: false, reason: 'not_locked' });

    const drift = valueDrift(quote, lock);
    let restored = false;
    if (drift.drifted) {
      await base44.asServiceRole.entities.Quote.update(quoteId, drift.patch);
      restored = true;
      try {
        await base44.asServiceRole.entities.QuoteActivityLog.create({
          quote_id: quoteId,
          quote_number: quote.quote_number || '',
          actor_email: user?.email || 'system',
          actor_name: user?.full_name || 'Contract value lock',
          action: 'contract_value_lock_enforced',
          description: `Locked contract value restored after ${drift.changed_fields.join(', ')} changed (locked total $${drift.patch.total}).`,
        });
      } catch (_) { /* audit is best-effort */ }
    }

    // Keep the change-order summary on the lock in step with the job's children.
    const childQuotes = await retryWithBackoff(() => base44.asServiceRole.entities.Quote.filter({ parent_quote_id: quoteId }));
    const changes = summarizeContractChanges(childQuotes || [], lock.original?.total);
    const lockPatch = {};
    if (changes.approved_changes_amount !== (lock.approved_changes_amount || 0)) lockPatch.approved_changes_amount = changes.approved_changes_amount;
    if (changes.credits_amount !== (lock.credits_amount || 0)) lockPatch.credits_amount = changes.credits_amount;
    if (changes.revised_value !== (lock.revised_value || 0)) lockPatch.revised_value = changes.revised_value;
    if (Object.keys(lockPatch).length) {
      await base44.asServiceRole.entities.ContractValueLock.update(lock.id, {
        ...lockPatch,
        change_orders: changes.change_orders,
      });
    }

    return Response.json({
      enforced: true,
      restored,
      changed_fields: drift.changed_fields,
      locked_total: drift.patch.total,
      revised_value: changes.revised_value,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}