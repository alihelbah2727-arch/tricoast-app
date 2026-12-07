// Material order total: the sum of its line items' total_allowance, rounded to cents.
// The same rule the Edit PO page uses when it saves (src/pages/MaterialOrderEdit.jsx).
// Call it after adding or replacing priced lines on an order, so the Purchasing Hub,
// the server alerts and the $5,000 approval see the real total instead of $0 (M05).

const cents = (n: number) => Math.round(n * 100) / 100;

export function sumOrderLines(lines: Array<{ total_allowance?: unknown }>): number {
  return cents((lines || []).reduce((sum, l) => {
    const v = Number(l?.total_allowance);
    return sum + (Number.isFinite(v) ? v : 0);
  }, 0));
}

/** Re-read the order's lines and save their total on the order. Returns the new total. */
// deno-lint-ignore no-explicit-any
export async function refreshOrderTotal(base44: any, orderId: string): Promise<number> {
  const lines = await base44.asServiceRole.entities.MaterialLineItem.filter({ material_order_id: orderId });
  const total = sumOrderLines(lines || []);
  await base44.asServiceRole.entities.MaterialOrder.update(orderId, { total_amount: total });
  return total;
}
