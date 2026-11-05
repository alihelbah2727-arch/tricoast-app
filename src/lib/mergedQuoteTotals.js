/**
 * Resolves the totals a merged quote should use.
 *
 * A merged quote is a normal quote: the services and materials printed on it are
 * what it is worth, so its subtotal must add up to those line items. Reading the
 * sum of the SOURCE quotes instead is what made a merged quote show a subtotal
 * that matched nothing on the page — the sources' figures stay put when the
 * merged quote's own lines are edited, and older merges de-duplicated shared
 * lines, so the two drifted apart permanently.
 *
 * The one thing the copied lines cannot reproduce is the money the source jobs
 * carried outside their lines — permit, contingency and condo charges are built
 * from the sources' own scope rows, which a merge does not copy. That portion is
 * carried over on top of the line items, and only the part the merged quote does
 * not already compute itself (so it is never counted twice).
 *
 * The source sum is used untouched only when the merged quote has no line items
 * to add up at all.
 *
 * @param {object} calculated totals computed from the merged quote's own line items
 * @param {object} combined   totals summed from the source quotes
 * @returns {object} the totals to display/save
 */
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

const extraFees = (t) => num(t?.subtotal) - num(t?.serviceTotal) - num(t?.materialTotal);

export function pickMergedTotals(calculated, combined) {
  if (num(calculated?.total) <= 0) return combined;

  const carry = extraFees(combined) - extraFees(calculated);
  if (carry <= 0.005) return calculated;

  const subtotal = num(calculated.subtotal) + carry;
  const taxRate = num(calculated.subtotal) > 0 ? num(calculated.taxAmount) / num(calculated.subtotal) : 0;
  const taxAmount = subtotal * taxRate;
  return { ...calculated, subtotal, taxAmount, total: subtotal + taxAmount };
}