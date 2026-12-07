import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { retryWithBackoff } from '../../shared/retryWithBackoff.ts';
import {
  buildLockRecord,
  eligibleForLock,
  isContractLocked,
  lockFlags,
  pickLock,
  settleNewLock,
} from '../../shared/contractLock.ts';

// Roles allowed to freeze a contract value by hand from the app.
const LOCK_ROLES = ['admin', 'finance', 'contract_admin'];

/**
 * Freezes a job's agreed contract value.
 *
 * Called when a quote becomes Sold or its contract is signed (whichever comes
 * first) — by the "Lock Contract Value on Sold or Signed" workflow, by the
 * signing function, or by hand from the Contract Value panel. A repeat event is
 * a no-op: an existing snapshot is never replaced or recalculated.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await retryWithBackoff(() => base44.auth.me()).catch(() => null);
    const body = await req.json().catch(() => ({}));
    const quoteId = body.quote_id || body.entity_id;
    if (!quoteId) return Response.json({ error: 'quote_id required' }, { status: 400 });

    if (user && !LOCK_ROLES.includes(user.role)) {
      return Response.json({ error: 'Only an admin, finance or contract admin can lock a contract value' }, { status: 403 });
    }

    const [quote, locks] = await Promise.all([
      // A quote deleted between the event and this run is simply nothing to lock.
      retryWithBackoff(() => base44.asServiceRole.entities.Quote.get(quoteId)).catch(() => null),
      retryWithBackoff(() => base44.asServiceRole.entities.ContractValueLock.filter({ quote_id: quoteId })),
    ]);
    if (!quote) return Response.json({ locked: false, reason: 'quote_not_found' });

    const existing = pickLock(locks, quote); // L20: the lock the quote points to, else the oldest
    if (existing) {
      // Idempotent: a repeat Sold/sign event, a reopen or a re-run never replaces
      // the snapshot — only the quote's lock flags are re-asserted if missing.
      if (!isContractLocked(quote)) {
        await base44.asServiceRole.entities.Quote.update(
          quoteId,
          lockFlags(existing.id, existing.locked_trigger || 'sold', existing.locked_at || new Date().toISOString()),
        );
      }
      return Response.json({
        locked: true,
        already_locked: true,
        lock_id: existing.id,
        total: existing.original?.total ?? null,
        reconciliation_status: existing.reconciliation_status,
      });
    }

    const eligibility = eligibleForLock(quote);
    if (!eligibility.eligible) {
      return Response.json({ locked: false, reason: 'Quote is neither Sold nor signed' });
    }

    const [services, materials, childQuotes] = await Promise.all([
      retryWithBackoff(() => base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id: quoteId })),
      retryWithBackoff(() => base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: quoteId })),
      retryWithBackoff(() => base44.asServiceRole.entities.Quote.filter({ parent_quote_id: quoteId })),
    ]);

    const now = new Date().toISOString();
    const actorEmail = body.actor_email || user?.email || (quote.customer_signature ? 'customer-signature' : 'system');
    const actorName = body.actor_name || user?.full_name || user?.display_name || actorEmail;

    const record = buildLockRecord({
      quote,
      services: services || [],
      materials: materials || [],
      childQuotes: childQuotes || [],
      lockedBy: actorEmail,
      lockedByName: actorName,
      lockedTrigger: eligibility.trigger,
      now,
    });

    const created = await base44.asServiceRole.entities.ContractValueLock.create(record);
    const lock = await settleNewLock(base44, quoteId, created); // C03: one lock per quote, even if two runs raced
    // Another run locked the quote first: the quote IS locked (same answer as a repeat event),
    // so the Contract Value panel refreshes instead of showing an error.
    if (lock.id !== created.id) {
      return Response.json({ locked: true, already_locked: true, lock_id: lock.id, total: lock.original?.total ?? null, reconciliation_status: lock.reconciliation_status });
    }
    await base44.asServiceRole.entities.Quote.update(quoteId, lockFlags(lock.id, eligibility.trigger, now));

    try {
      await base44.asServiceRole.entities.QuoteActivityLog.create({
        quote_id: quoteId,
        quote_number: quote.quote_number || '',
        actor_email: actorEmail,
        actor_name: actorName,
        action: 'contract_value_locked',
        description: `Contract value locked at $${record.original.total} (${eligibility.trigger}).`
          + (record.reconciliation_status === 'mismatch_review'
            ? ` Flagged for review — ${record.reconciliation_notes}`
            : ''),
      });
    } catch (_) { /* audit is best-effort */ }

    return Response.json({
      locked: true,
      lock_id: lock.id,
      total: record.original.total,
      reconciliation_status: record.reconciliation_status,
      reconciliation_notes: record.reconciliation_notes,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}