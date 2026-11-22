/**
 * Frontend copy of the contract-value change math (the server-side source of
 * truth lives in base44/shared/contractLock.ts, which the client bundle cannot
 * import). Used to show Original / Approved Changes / Credits / Revised on a
 * locked contract without an extra round-trip.
 */
export const LOCKED_STATUSES = ['Sold', 'Sold Paid in Full'];

const money = (v) => Math.round((Number.isFinite(Number(v)) ? Number(v) : 0) * 100) / 100;

export function summarizeContractChanges(childQuotes = [], originalTotal = 0) {
  const sold = (childQuotes || []).filter((c) => c
    && c.is_deleted !== true
    && c.status !== 'Cancelled'
    && c.status !== 'Merged'
    && LOCKED_STATUSES.includes(c.status));

  const changeOrders = sold.map((c) => ({
    id: c.id,
    quote_number: c.quote_number || '',
    renovation_type: c.renovation_type || '',
    status: c.status,
    amount: money(c.total),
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