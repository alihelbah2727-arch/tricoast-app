/**
 * Job families — one main job plus its add-on / change-order contracts.
 *
 * An add-on is a SEPARATE contract (its own quote number, document, signature,
 * status and history) that belongs to one main job through Quote.parent_quote_id
 * (see getAddOnType in quoteUtils). It is never a job of its own: the main job is
 * counted once, and only SIGNED / APPROVED add-ons roll their revenue, credits,
 * costs, invoices and payments into it.
 *
 * This module is the single calculation every surface uses (Sales, Finance,
 * Operations, commissions, reports, exports). Draft, pending, rejected,
 * cancelled and archived add-ons never move committed job value.
 *
 * Nothing here mutates a quote: the persisted contract keeps its own value, so
 * the separate contract documents, signatures and history are preserved.
 */
import { SOLD_STATUSES, dedupeById, isActiveRecord, soldJobRevenue } from '@/lib/kpiDefinitions';

/** The only add-on statuses that move committed job value: signed / approved. */
export const COMMITTED_CHANGE_STATUSES = SOLD_STATUSES;

const money = (v) => Math.round((Number.isFinite(Number(v)) ? Number(v) : 0) * 100) / 100;

/** An add-on / change-order contract (linked, or an AFS add-on awaiting its link). */
export function isAddOnQuote(q) {
  return !!q && (!!q.parent_quote_id || q.renovation_type === 'AFS Add-on');
}

/** Signed / approved add-on — the only kind that counts toward the job. */
export function isCommittedChange(q) {
  return isAddOnQuote(q) && COMMITTED_CHANGE_STATUSES.includes(q.status) && isActiveRecord(q);
}

/** Why an add-on does not increase the job's committed value (null when it does). */
export function changeExclusionReason(q) {
  if (!q) return 'missing';
  if (q.is_deleted === true) return 'deleted';
  if (!isActiveRecord(q)) return 'archived';
  if (q.status === 'Cancelled' || q.status === 'Merged') return 'cancelled';
  if (!COMMITTED_CHANGE_STATUSES.includes(q.status)) return 'not_signed';
  return null;
}

const valueOf = (q) => money(soldJobRevenue(q));
const subtotalOf = (q) => money(q?.subtotal ?? soldJobRevenue(q));
const totalOf = (q) => money(q?.total ?? soldJobRevenue(q));

/**
 * Split a quote list into job families.
 *
 * Returns { families, byJobId, flagged }:
 *  - families: one per main job (plus any add-on whose link cannot be resolved,
 *    counted once as its own job so its revenue is never silently dropped)
 *  - flagged: add-ons whose parent link is missing / ambiguous
 */
export function buildJobFamilies(quotes = []) {
  const list = dedupeById(quotes);
  const byId = new Map();
  list.forEach((q) => { if (q?.id) byId.set(q.id, q); });

  const childrenByParent = new Map();
  const flagged = [];

  list.forEach((q) => {
    if (!isAddOnQuote(q)) return;
    if (!q.parent_quote_id) {
      flagged.push({ quote: q, code: 'missing_parent_link', message: 'No link to a main job; counted once as its own job.' });
      return;
    }
    if (q.parent_quote_id === q.id) {
      flagged.push({ quote: q, code: 'self_link', message: 'Links to itself; counted once as its own job.' });
      return;
    }
    // Follow chains of add-ons up to the main job.
    let parent = byId.get(q.parent_quote_id);
    let hops = 0;
    while (parent && isAddOnQuote(parent) && parent.parent_quote_id && hops < 5) {
      parent = byId.get(parent.parent_quote_id);
      hops += 1;
    }
    if (!parent) {
      flagged.push({ quote: q, code: 'parent_missing', message: 'Main job not found; counted once as its own job.' });
      return;
    }
    if (parent.id === q.id || isAddOnQuote(parent)) {
      flagged.push({ quote: q, code: 'parent_is_add_on', message: 'Linked to an add-on that has no main job; counted once as its own job.' });
      return;
    }
    if (hops > 0) {
      flagged.push({ quote: q, code: 'nested_parent', message: 'Linked through another add-on; rolled into the main job.' });
    }
    const rows = childrenByParent.get(parent.id) || [];
    rows.push(q);
    childrenByParent.set(parent.id, rows);
  });

  const foldedIds = new Set();
  childrenByParent.forEach((rows) => rows.forEach((c) => foldedIds.add(c.id)));

  const families = list
    .filter((q) => !foldedIds.has(q.id))
    .map((job) => {
      const children = childrenByParent.get(job.id) || [];
      const committed = children.filter(isCommittedChange);
      const excluded = children.filter((c) => !isCommittedChange(c));
      const approvedChanges = money(committed.filter((c) => valueOf(c) >= 0).reduce((s, c) => s + valueOf(c), 0));
      const credits = money(committed.filter((c) => valueOf(c) < 0).reduce((s, c) => s + valueOf(c), 0));
      const originalValue = valueOf(job);
      return {
        id: job.id,
        job,
        children,
        committedAddOns: committed,
        excludedAddOns: excluded,
        contractIds: [job.id, ...children.map((c) => c.id)],
        originalValue,
        approvedChanges,
        credits,
        creditsAbs: Math.abs(credits),
        revisedValue: money(originalValue + approvedChanges + credits),
        revisedSubtotal: money(subtotalOf(job) + committed.reduce((s, c) => s + subtotalOf(c), 0)),
        revisedTotal: money(totalOf(job) + committed.reduce((s, c) => s + totalOf(c), 0)),
        addOnCount: children.length,
        committedCount: committed.length,
      };
    });

  return { families, byJobId: new Map(families.map((f) => [f.id, f])), flagged };
}

/** Look up the family for one job id from a quote list. */
export function findJobFamily(quotes = [], jobId) {
  return buildJobFamilies(quotes).byJobId.get(jobId) || null;
}

/**
 * Job-level rows: one row per job, carrying the revised value and the family
 * breakdown on `_job`. Add-on contracts are folded in, so nothing is counted
 * twice. Re-running this on already-rolled rows is a no-op (idempotent).
 */
export function rollUpJobRows(quotes = []) {
  return buildJobFamilies(quotes).families.map((f) => ({
    ...f.job,
    subtotal: f.revisedSubtotal,
    total: f.revisedTotal,
    _job: f,
  }));
}

export const PAYMENT_SLOTS = [1, 2, 3];

/** Payments / invoices rolled up across a job's contracts (one report per contract). */
export function summarizeFamilyPayments(reports = []) {
  const rows = reports || [];
  const slots = PAYMENT_SLOTS.map((n) => {
    const amounts = rows.map((r) => ({
      amount: Number(r[`payment_${n}_amount`]) || 0,
      verified: r[`payment_${n}_verified`] === true,
    }));
    return {
      slot: n,
      amount: money(amounts.reduce((s, a) => s + a.amount, 0)),
      paid: money(amounts.filter((a) => a.verified).reduce((s, a) => s + a.amount, 0)),
      verifiedCount: amounts.filter((a) => a.verified).length,
    };
  });
  return {
    slots,
    invoiced: money(slots.reduce((s, x) => s + x.amount, 0)),
    paid: money(slots.reduce((s, x) => s + x.paid, 0)),
    addOnPaymentVerified: rows.some((r) => r.addon_payment_verified === true),
  };
}