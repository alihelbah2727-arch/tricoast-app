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

/**
 * Prices a trade document from the pay the subcontractor set for one installer.
 *
 * When that installer has pay set on any line of the trade, the document is
 * built from those amounts only: a line with nothing set for them is not their
 * money, so it carries no amount. Without any pay set, the trade's approved
 * installer prices stay in place.
 *
 * The line amount is a line total, so it is divided by the quantity because the
 * document renders unit price × quantity.
 */
export function applyInstallerPayToItems(items, trade, allocations = [], installerName = '') {
  const key = (v) => String(v || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const named = key(installerName);
  // A trade with pay set for exactly one installer belongs to that installer
  // even when the job has nobody assigned on the card yet, so the Labour scope
  // never falls back to the whole payout.
  const payInstallers = [...new Set((allocations || [])
    .map((a) => key(a.installer_name))
    .filter(Boolean))];
  const installerKey = named || (payInstallers.length === 1 ? payInstallers[0] : '');
  // Pay is set on this trade but no single installer can be resolved: the
  // document shows no payout rather than the trade's whole amount.
  if (!installerKey) {
    if (!payInstallers.length) return items || [];
    return (items || []).map((s) => ({
      ...s,
      scope_labour_prices: { ...(s.scope_labour_prices || {}), [trade]: 0 },
    }));
  }

  const pay = {};
  (allocations || []).forEach((a) => {
    if (!a.line_item_id) return;
    if (key(a.installer_name) !== installerKey) return;
    pay[a.line_item_id] = Number(a.amount) || 0;
  });
  if (!Object.keys(pay).length) return items || [];

  return (items || []).map((s) => {
    const qty = Number(s.quantity) || 1;
    const amount = pay[s.id];
    return {
      ...s,
      scope_labour_prices: { ...(s.scope_labour_prices || {}), [trade]: amount === undefined ? 0 : amount / qty },
    };
  });
}