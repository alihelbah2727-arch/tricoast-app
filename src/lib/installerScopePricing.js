/**
 * The amount a subcontractor is allowed to see on a trade scope.
 *
 * Only the trade's approved installer (scope labour) price counts. The
 * customer's quote price, the management fee and customer taxes are never part
 * of what a subcontractor or installer is shown.
 */
export function approvedInstallerPrice(item, trade) {
  if (!item || !trade) return 0;
  const scoped = item.scope_labour_prices?.[trade];
  // An explicitly-set scope price wins — including 0, which means scheduling
  // allowed no price for this line.
  if (scoped !== undefined && scoped !== null && scoped !== '') return Number(scoped) || 0;
  // AFS add-on lines are credited at the original job's trade price.
  const afsOriginal = item._afs_original_trade_prices?.[trade];
  if (afsOriginal !== undefined) return Number(afsOriginal) || 0;
  return 0;
}