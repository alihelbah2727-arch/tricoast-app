/**
 * Resolves the totals a merged quote should use.
 *
 * A merged quote normally carries the SUM of its source quotes' totals, because
 * the merge de-duplicates line items shared across the sources and recalculating
 * from the parent's own lines would shrink the total below what the customer was
 * quoted. But once the merged quote's own lines add up to more than that combined
 * figure (its scope was extended or rebuilt after the merge), the line-based total
 * is the real project value and must win — otherwise the quote keeps showing the
 * old merged figure forever.
 *
 * @param {object} calculated totals computed from the merged quote's own line items
 * @param {object} combined   totals summed from the source quotes
 * @returns {object} the totals to display/save
 */
export function pickMergedTotals(calculated, combined) {
  const lineTotal = Number(calculated?.total) || 0;
  const sourceTotal = Number(combined?.total) || 0;
  return lineTotal >= sourceTotal ? calculated : combined;
}