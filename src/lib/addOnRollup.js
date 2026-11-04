/**
 * AFS / add-on rollup — THE shared rule set.
 *
 * An add-on (AFS or regular change order) is a SEPARATE CONTRACT that stays
 * linked to its main job through Quote.parent_quote_id. It keeps its own
 * contract number, document, signature, status and history — but it is NOT a
 * second job, and its committed money belongs to the main job.
 *
 * Two rules live here so every department reads them the same way:
 *
 *  1. ONE JOB — a child add-on quote never counts as its own job. Only
 *     "standalone" quotes (no parent_quote_id) are jobs.
 *
 *  2. COMMITTED MONEY — only a signed (Sold / Sold Paid in Full) add-on moves
 *     the main job's value. Draft (New/Pending/Sent), rejected, cancelled,
 *     merged and deleted add-ons contribute nothing and activate no work.
 *
 * The server mirror of these rules is base44/shared/addOnRollup.ts; the two
 * must stay in step (covered by tests/addOnRollup.test.js).
 */

export const COMMITTED_ADDON_STATUSES = ['Sold', 'Sold Paid in Full'];
export const CLOSED_QUOTE_STATUSES = ['Merged', 'Cancelled'];

export const money = (v) => {
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
};

/** A quote that is an add-on / change order attached to a main job. */
export const isChildQuote = (q) => !!q?.parent_quote_id;

/** Archived, soft-deleted or cancelled records never contribute to a job. */
const isLiveRecord = (q) => !!q && q.is_deleted !== true && q.is_active !== false
  && !CLOSED_QUOTE_STATUSES.includes(q.status);

/**
 * A committed add-on: signed, live, not refused. This is the ONLY set of
 * add-ons whose value rolls into the main job and whose scope changes are
 * raised to the operational teams.
 */
export function isCommittedAddOn(q) {
  return isChildQuote(q)
    && isLiveRecord(q)
    && COMMITTED_ADDON_STATUSES.includes(q.status)
    && q.approval_status !== 'rejected';
}

/** The main job itself (never an add-on) — the only thing that is a "job". */
export const isStandaloneJob = (q) => !!q && !isChildQuote(q);

/** Add-on classification, kept aligned with quoteUtils.getAddOnType. */
export function addOnKind(q) {
  if (!q) return null;
  if (q.renovation_type === 'AFS Add-on') return 'afs';
  if (!q.parent_quote_id) return null;
  if (money(q.service_total) < 0) return 'credit';
  return 'addon';
}

/**
 * Original value + approved changes − credits = revised value, plus the list of
 * committed change orders. Add-ons that are not committed are returned
 * separately so a screen can show them without them counting.
 */
export function summarizeAddOns(childQuotes = [], originalTotal = 0) {
  const children = (childQuotes || []).filter((c) => c && c.is_deleted !== true);
  const committed = children.filter(isCommittedAddOn);
  const pending = children.filter((c) => !isCommittedAddOn(c) && isLiveRecord(c));

  const changeOrders = committed.map((c) => ({
    id: c.id,
    quote_number: c.quote_number || '',
    renovation_type: c.renovation_type || '',
    status: c.status,
    amount: money(c.total),
    sold_date: c.sold_date || c.customer_signature_date || null,
  }));

  const approved = changeOrders.filter((o) => o.amount > 0);
  const credits = changeOrders.filter((o) => o.amount < 0);
  const approved_changes_amount = money(approved.reduce((s, o) => s + o.amount, 0));
  const credits_amount = money(Math.abs(credits.reduce((s, o) => s + o.amount, 0)));
  const original_value = money(originalTotal);

  return {
    original_value,
    change_orders: changeOrders,
    approved_changes_amount,
    credits_amount,
    revised_value: money(original_value + approved_changes_amount - credits_amount),
    committed_count: committed.length,
    pending_count: pending.length,
    // Signed add-on money actually added to the job (net of credits).
    net_change: money(approved_changes_amount - credits_amount),
  };
}

/**
 * Groups child add-ons by their parent job id.
 * { parentQuoteId: [child, ...] }
 */
export function childrenByParent(quotes = []) {
  const map = {};
  for (const q of quotes || []) {
    if (!isChildQuote(q)) continue;
    (map[q.parent_quote_id] = map[q.parent_quote_id] || []).push(q);
  }
  return map;
}

/** Every add-on attached to one job, committed or not. */
export function linkedAddOns(parentQuoteId, quotes = []) {
  if (!parentQuoteId) return [];
  return (quotes || []).filter((q) => q.parent_quote_id === parentQuoteId && q.is_deleted !== true);
}

/**
 * The scope changes an add-on records on its own contract notes, e.g.
 * "ADDED SERVICE Half wall: $450.00" or "REMOVED service — Tile install".
 * These are what the operational teams review; nothing is booked from them.
 */
export function addOnScopeChangeLines(addon) {
  const notes = String(addon?.notes || '');
  return notes
    .split('\n')
    .map((l) => l.replace(/^AFS Add-on:\s*/i, '').trim())
    .filter((l) => l && /^(ADDED|REMOVED|Service adjustment|Added service|Removed service)/i.test(l));
}

/**
 * ONE JOB VIEW of a sold-quote set.
 *
 * Returns the standalone jobs only, each carrying:
 *   addon_rollup        — original / approved / credits / revised + the add-on list
 *   original_subtotal   — the main contract's own value, before add-ons
 *   original_total
 *   subtotal / total    — CONSOLIDATED (main contract + signed add-ons)
 *
 * Every dashboard, report and export sums `subtotal`/`total` off this set, so a
 * $20,000 job with a signed $3,000 add-on appears once, as a $23,000 job.
 * A committed add-on whose parent is missing from the set is kept as its own
 * row so no money silently disappears.
 */
export function consolidateJobValues(soldQuotes = []) {
  const rows = (soldQuotes || []).filter((q) => q && q.is_deleted !== true);
  const parents = new Map();
  for (const q of rows) if (isStandaloneJob(q)) parents.set(q.id, q);

  const kids = childrenByParent(rows);
  const jobs = [];
  const orphanAddOns = [];

  for (const parent of parents.values()) {
    const children = kids[parent.id] || [];
    const committed = children.filter(isCommittedAddOn);
    const rollup = summarizeAddOns(children, parent.total);
    const addonSubtotal = money(committed.reduce((s, c) => s + (Number(c.subtotal) || 0), 0));
    const addonTotal = money(committed.reduce((s, c) => s + (Number(c.total) || 0), 0));
    jobs.push({
      ...parent,
      addon_rollup: rollup,
      original_subtotal: money(parent.subtotal),
      original_total: money(parent.total),
      subtotal: money(money(parent.subtotal) + addonSubtotal),
      total: money(money(parent.total) + addonTotal),
    });
  }

  for (const child of rows) {
    if (!isChildQuote(child)) continue;
    if (parents.has(child.parent_quote_id)) continue;
    if (!isCommittedAddOn(child)) continue;
    // Parent not in this set (not sold yet, or filtered out by RLS): the signed
    // add-on still stands on its own rather than vanishing from the totals.
    orphanAddOns.push({ ...child, addon_rollup: summarizeAddOns([], child.total) });
  }

  return [...jobs, ...orphanAddOns];
}