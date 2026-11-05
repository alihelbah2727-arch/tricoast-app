/**
 * AFS / add-on commission roll-up.
 *
 * An AFS change order (and any other add-on contract) is a document on a job
 * that is already sold, not a job of its own. Its consultant commission belongs
 * to the job it was raised against, so every commission view reports ONE figure
 * per job: the parent's own commission plus the commission earned on its
 * add-ons. The add-on row itself never carries a commission, which is what keeps
 * the totals from double-counting.
 *
 * Nested add-ons (an add-on raised against an add-on) resolve up to the root
 * parent job. An add-on whose parent is not in the loaded set is left standing,
 * so its commission can never silently disappear.
 */

import {
  getAddOnType,
  TUB_TO_SHOWER_RENO_TYPE,
  TUB_TO_SHOWER_MIN_TOTAL,
  TUB_TO_SHOWER_FLAT_AMOUNT,
} from '@/lib/quoteUtils';

const DEFAULT_PERCENT = 9;

/** True for an AFS change order or any add-on / credit-back contract. */
export function isAddOnQuote(q) {
  return !!q?.parent_quote_id || getAddOnType(q) === 'afs';
}

/**
 * A quote's own commission entitlement: the amount Finance has stored, otherwise
 * the same whole-quote rule the backend applies (percent on the pre-tax subtotal,
 * with the Tub-to-Shower flat floor under $9,000).
 */
export function resolveOwnCommission(q) {
  if (!q) return 0;
  const stored = Number(q.commission_amount) || 0;
  if (stored > 0) return stored;
  const subtotal = Number(q.subtotal) || Number(q.total) || 0;
  if (subtotal <= 0) return 0;
  if ((q.renovation_type || '') === TUB_TO_SHOWER_RENO_TYPE && subtotal < TUB_TO_SHOWER_MIN_TOTAL) {
    return TUB_TO_SHOWER_FLAT_AMOUNT;
  }
  const percent = Number(q.commission_percent) || DEFAULT_PERCENT;
  return Math.round(subtotal * (percent / 100) * 100) / 100;
}

// An add-on earns the same rate as the job it belongs to unless Finance set its
// own rate on the add-on document.
function addOnCommission(child, root) {
  const stored = Number(child?.commission_amount) || 0;
  if (stored > 0) return stored;
  const subtotal = Number(child?.subtotal) || Number(child?.total) || 0;
  if (subtotal <= 0) return 0;
  const percent = Number(child?.commission_percent) || Number(root?.commission_percent) || DEFAULT_PERCENT;
  return Math.round(subtotal * (percent / 100) * 100) / 100;
}

/**
 * Build the roll-up for a set of quotes (the parents must be in the same set).
 */
export function buildCommissionRollup(quotes = []) {
  const byId = new Map();
  (quotes || []).forEach((q) => {
    if (q?.id) byId.set(q.id, q);
  });

  const parentIdOf = {};
  const addOnsByRoot = {};

  (quotes || []).forEach((q) => {
    if (!q?.id || !isAddOnQuote(q)) return;
    // Walk up to the true parent job, tolerating nested add-ons.
    let root = q;
    const seen = new Set([q.id]);
    while (root?.parent_quote_id && byId.has(root.parent_quote_id) && !seen.has(root.parent_quote_id)) {
      seen.add(root.parent_quote_id);
      root = byId.get(root.parent_quote_id);
    }
    if (!root || root.id === q.id) return; // parent not loaded — leave the add-on standing
    parentIdOf[q.id] = root.id;
    if (!addOnsByRoot[root.id]) addOnsByRoot[root.id] = [];
    addOnsByRoot[root.id].push({ quote: q, amount: addOnCommission(q, root) });
  });

  const addOnsFor = (id) => addOnsByRoot[id] || [];
  const addOnAmountFor = (id) => addOnsFor(id).reduce((sum, a) => sum + a.amount, 0);

  return {
    /** True when this quote's commission is reported on its parent job. */
    isRolledChild: (id) => !!parentIdOf[id],
    parentIdOf,
    addOnsFor,
    addOnCountFor: (id) => addOnsFor(id).length,
    addOnAmountFor,
    /** Consolidated job commission: own + add-ons (0 on an add-on row). */
    amountFor: (q) => (!q?.id || parentIdOf[q.id] ? 0 : resolveOwnCommission(q) + addOnAmountFor(q.id)),
  };
}