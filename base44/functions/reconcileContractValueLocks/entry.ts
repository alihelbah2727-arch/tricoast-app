import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { retryWithBackoff } from '../../shared/retryWithBackoff.ts';
import {
  buildLockRecord,
  eligibleForLock,
  lockFlags,
  LOCKED_STATUSES,
  pickLock,
  settleNewLock,
} from '../../shared/contractLock.ts';

/**
 * Reconciles existing sold / signed contracts against the lock.
 *
 * Run once (and whenever a legacy contract surfaces) by an admin from the
 * Contract Value panel. Each eligible contract is locked at its *recorded* sale
 * value — the signed document / verified sale record — and the current line
 * items are only checked: anything that disagrees is flagged `mismatch_review`
 * for a human, never silently replaced by a recalculated total. Existing locks
 * are left untouched.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await retryWithBackoff(() => base44.auth.me());
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const batchSize = Math.min(Math.max(Number(body.limit) || 20, 1), 50);
    const now = new Date().toISOString();

    // ── Single-contract reconciliation (an admin reviewing one legacy contract) ──
    if (body.quote_id) {
      const quote = await retryWithBackoff(() => base44.asServiceRole.entities.Quote.get(body.quote_id));
      if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });
      const existing = await retryWithBackoff(() => base44.asServiceRole.entities.ContractValueLock.filter({ quote_id: quote.id }));
      const current = pickLock(existing, quote); // L20: the lock that counts, not the first listed
      if (current) {
        return Response.json({ locked: false, reason: 'already_locked', lock_id: current.id });
      }
      const eligibility = eligibleForLock(quote);
      if (!eligibility.eligible) {
        return Response.json({ locked: false, reason: 'Quote is neither Sold nor signed' });
      }
      const [services, materials, childQuotes] = await Promise.all([
        retryWithBackoff(() => base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id: quote.id })),
        retryWithBackoff(() => base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: quote.id })),
        retryWithBackoff(() => base44.asServiceRole.entities.Quote.filter({ parent_quote_id: quote.id })),
      ]);
      const record = buildLockRecord({
        quote,
        services: services || [],
        materials: materials || [],
        childQuotes: childQuotes || [],
        lockedBy: user.email,
        lockedByName: user.full_name || user.email,
        lockedTrigger: 'reconciled',
        now,
      });
      const created = await base44.asServiceRole.entities.ContractValueLock.create(record);
      const lock = await settleNewLock(base44, quote.id, created); // C03
      if (lock.id !== created.id) {
        // Another run locked it first: report the lock that was kept, not this deleted one.
        return Response.json({ locked: false, reason: 'already_locked', lock_id: lock.id });
      }
      await base44.asServiceRole.entities.Quote.update(quote.id, lockFlags(lock.id, 'reconciled', now));
      return Response.json({
        locked: true,
        quote_number: quote.quote_number,
        total: record.original.total,
        reconciliation_status: record.reconciliation_status,
        reconciliation_notes: record.reconciliation_notes,
      });
    }

    // ── Batch reconciliation ────────────────────────────────────────────────────
    const notLocked = { contract_value_locked: { $ne: true }, is_deleted: { $ne: true } };
    const soldFilter = { ...notLocked, status: { $in: LOCKED_STATUSES } };
    const signedFilter = { ...notLocked, signed_contract_url: { $exists: true, $ne: '' } };

    const [sold, signed] = await Promise.all([
      retryWithBackoff(() => base44.asServiceRole.entities.Quote.filter(soldFilter, { sort: '-created_date', limit: batchSize })),
      retryWithBackoff(() => base44.asServiceRole.entities.Quote.filter(signedFilter, { sort: '-created_date', limit: batchSize })),
    ]);

    const byId = new Map();
    [...(sold || []), ...(signed || [])].forEach((q) => byId.set(q.id, q));
    const targets = [...byId.values()].slice(0, batchSize);

    if (targets.length === 0) {
      return Response.json({ processed: 0, locked: 0, remaining: 0, review: [], message: 'Every sold or signed contract already has a locked value.' });
    }

    // One read per entity for the whole batch instead of a read per quote.
    const ids = targets.map((q) => q.id);
    const [allServices, allMaterials, allChildren, priorLocks] = await Promise.all([
      retryWithBackoff(() => base44.asServiceRole.entities.ServiceLineItem.filter({ quote_id: { $in: ids } }, { limit: 2000 })),
      retryWithBackoff(() => base44.asServiceRole.entities.MaterialLineItem.filter({ quote_id: { $in: ids } }, { limit: 2000 })),
      retryWithBackoff(() => base44.asServiceRole.entities.Quote.filter({ parent_quote_id: { $in: ids } }, { limit: 500 })),
      // C03: a quote can already have a lock record while its "locked" flag is missing; never add a second one
      retryWithBackoff(() => base44.asServiceRole.entities.ContractValueLock.filter({ quote_id: { $in: ids } }, { limit: 2000 })).then((r) => (Array.isArray(r) ? r : r?.items || [])), // a list, or a page { items } in newer SDKs
    ]);
    const group = (rows, key) => (rows || []).reduce((acc, r) => {
      (acc[r[key]] = acc[r[key]] || []).push(r);
      return acc;
    }, {});

    const serviceMap = group(allServices, 'quote_id');
    const materialMap = group(allMaterials, 'quote_id');
    const childMap = group(allChildren, 'parent_quote_id');
    const lockMap = group(priorLocks, 'quote_id');

    // Quotes that already have a lock only get their flags pointed back at it (as lockContractValue does).
    const repointed = [];
    for (const quote of targets) {
      const current = pickLock(lockMap[quote.id], quote);
      if (current) repointed.push({ id: quote.id, ...lockFlags(current.id, current.locked_trigger || 'reconciled', current.locked_at || now) });
    }
    if (repointed.length) await base44.asServiceRole.entities.Quote.bulkUpdate(repointed);
    const hasLock = new Set(repointed.map((r) => r.id));

    const records = [];
    const meta = [];
    for (const quote of targets) {
      if (hasLock.has(quote.id)) continue;
      const eligibility = eligibleForLock(quote);
      if (!eligibility.eligible) continue;
      const record = buildLockRecord({
        quote,
        services: serviceMap[quote.id] || [],
        materials: materialMap[quote.id] || [],
        childQuotes: childMap[quote.id] || [],
        lockedBy: user.email,
        lockedByName: user.full_name || user.email,
        lockedTrigger: 'reconciled',
        now,
      });
      records.push(record);
      meta.push({ quote_number: quote.quote_number || '', total: record.original.total, status: record.reconciliation_status, notes: record.reconciliation_notes, mismatch_amount: record.mismatch_amount });
    }

    let lockedCount = 0;
    if (records.length) {
      const created = await base44.asServiceRole.entities.ContractValueLock.bulkCreate(records);
      // C03: a lock made by another run in the meantime wins; ours is removed and the quote is not re-pointed
      const quotePatch = [];
      for (const mine of created || []) {
        const kept = await settleNewLock(base44, mine.quote_id, mine);
        if (kept.id === mine.id) quotePatch.push({ id: mine.quote_id, ...lockFlags(mine.id, 'reconciled', now) });
      }
      if (quotePatch.length) await base44.asServiceRole.entities.Quote.bulkUpdate(quotePatch);
      lockedCount = quotePatch.length;

      const flagged = meta.filter((m) => m.status === 'mismatch_review');
      if (flagged.length) {
        try {
          await base44.asServiceRole.entities.QuoteActivityLog.create({
            quote_id: (created && created[0]?.quote_id) || targets[0].id,
            quote_number: 'RECONCILIATION',
            actor_email: user.email,
            actor_name: user.full_name || user.email,
            action: 'contract_value_reconciled',
            description: `Reconciled ${lockedCount} sold/signed contract(s). ${flagged.length} flagged for review: ${flagged.map((f) => `${f.quote_number} (${f.notes})`).join(' | ')}`,
          });
        } catch (_) { /* audit is best-effort */ }
      }
    }

    const [remainingSold, remainingSigned] = await Promise.all([
      retryWithBackoff(() => base44.asServiceRole.entities.Quote.count(soldFilter)),
      retryWithBackoff(() => base44.asServiceRole.entities.Quote.count(signedFilter)),
    ]);

    return Response.json({
      processed: targets.length,
      locked: lockedCount,
      repointed: repointed.length, // already had a lock record; only the quote's lock flags were restored
      remaining: (remainingSold || 0) + (remainingSigned || 0),
      review: meta.filter((m) => m.status === 'mismatch_review'),
      reconciled: meta.filter((m) => m.status !== 'mismatch_review'),
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}