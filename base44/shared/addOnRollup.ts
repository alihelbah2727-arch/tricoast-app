/**
 * Add-on / AFS rollup rules — SERVER COPY.
 *
 * Mirror of the client rule set in src/lib/addOnRollup.js. Backend functions
 * and workflows use this module so a signature, a flag or a report never
 * disagrees with what the screens show. The two copies are kept in step by
 * tests/addOnRollup.test.js.
 *
 * Rules:
 *  1. An add-on (Quote.parent_quote_id set) is a separate contract, never a
 *     second job.
 *  2. Only a signed (Sold / Sold Paid in Full) add-on that is live and not
 *     rejected belongs to the main job's committed value.
 */

export const COMMITTED_ADDON_STATUSES = ['Sold', 'Sold Paid in Full'];
export const CLOSED_QUOTE_STATUSES = ['Merged', 'Cancelled'];

export const money = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
};

export const isChildQuote = (q: any): boolean => !!q?.parent_quote_id;

const isLiveRecord = (q: any): boolean => !!q && q.is_deleted !== true && q.is_active !== false
  && !CLOSED_QUOTE_STATUSES.includes(q.status);

export function isCommittedAddOn(q: any): boolean {
  return isChildQuote(q)
    && isLiveRecord(q)
    && COMMITTED_ADDON_STATUSES.includes(q.status)
    && q.approval_status !== 'rejected';
}

export const isStandaloneJob = (q: any): boolean => !!q && !isChildQuote(q);

export function summarizeAddOns(childQuotes: any[] = [], originalTotal = 0) {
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
    net_change: money(approved_changes_amount - credits_amount),
  };
}

/** { parentQuoteId: [child, ...] } */
export function childrenByParent(quotes: any[] = []) {
  const map: Record<string, any[]> = {};
  for (const q of quotes || []) {
    if (!isChildQuote(q)) continue;
    (map[q.parent_quote_id] = map[q.parent_quote_id] || []).push(q);
  }
  return map;
}

/** Every add-on attached to one job. */
export function linkedAddOns(parentQuoteId: string, quotes: any[] = []) {
  if (!parentQuoteId) return [];
  return (quotes || []).filter((q) => q.parent_quote_id === parentQuoteId && q.is_deleted !== true);
}

/** Standalone jobs with the signed add-on money folded in (one row per job). */
export function consolidateJobValues(soldQuotes: any[] = []) {
  const rows = (soldQuotes || []).filter((q) => q && q.is_deleted !== true);
  const parents = new Map<string, any>();
  for (const q of rows) if (isStandaloneJob(q)) parents.set(q.id, q);

  const kids = childrenByParent(rows);
  const jobs: any[] = [];

  for (const parent of parents.values()) {
    const children = kids[parent.id] || [];
    const committed = children.filter(isCommittedAddOn);
    const addonSubtotal = money(committed.reduce((s, c) => s + (Number(c.subtotal) || 0), 0));
    const addonTotal = money(committed.reduce((s, c) => s + (Number(c.total) || 0), 0));
    jobs.push({
      ...parent,
      addon_rollup: summarizeAddOns(children, parent.total),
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
    jobs.push({ ...child, addon_rollup: summarizeAddOns([], child.total) });
  }

  return jobs;
}

/** Scope-change lines a committed add-on records in its contract notes. */
export function addOnScopeChangeLines(addon: any): string[] {
  const notes = String(addon?.notes || '');
  return notes
    .split('\n')
    .map((l) => l.replace(/^AFS Add-on:\s*/, '').trim())
    .filter((l) => l && /^(ADDED|REMOVED|Service adjustment|Added service|Removed service)/i.test(l));
}