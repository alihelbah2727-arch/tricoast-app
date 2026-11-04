/**
 * Frontend copy of the contract-value change math (the server-side source of
 * truth lives in base44/shared/contractLock.ts, which the client bundle cannot
 * import). Used to show Original / Approved Changes / Credits / Revised on a
 * locked contract without an extra round-trip.
 */
import { COMMITTED_CHANGE_STATUSES, isCommittedChange } from '@/lib/jobRollup';
import { soldJobRevenue } from '@/lib/kpiDefinitions';

export const LOCKED_STATUSES = COMMITTED_CHANGE_STATUSES;

const money = (v) => Math.round((Number.isFinite(Number(v)) ? Number(v) : 0) * 100) / 100;

export function summarizeContractChanges(childQuotes = [], originalTotal = 0) {
  // Same rule as the job rollup (lib/jobRollup): only signed / approved add-ons
  // move committed value; cancelled, archived and unsigned ones never do.
  const sold = (childQuotes || []).filter(isCommittedChange);

  const changeOrders = sold.map((c) => ({
    id: c.id,
    quote_number: c.quote_number || '',
    renovation_type: c.renovation_type || '',
    status: c.status,
    amount: money(soldJobRevenue(c)),
    sold_date: c.sold_date || null,
  }));

  const approved_changes_amount = money(changeOrders.filter((o) => o.amount > 0).reduce((s, o) => s + o.amount, 0));
  const credits_amount = money(Math.abs(changeOrders.filter((o) => o.amount < 0).reduce((s, o) => s + o.amount, 0)));

  return {
    change_orders: changeOrders,
    approved_changes_amount,
    credits_amount,
    revised_value: money((Number(originalTotal) || 0) + approved_changes_amount - credits_amount),
  };
}