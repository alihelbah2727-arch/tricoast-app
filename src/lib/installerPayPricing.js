/**
 * What an installer is actually paid, line by line.
 *
 * A subcontractor allocates each installer's pay per Labour line in the Scope
 * Documents panel. Once an installer's pay is allocated on a trade, that trade's
 * installer document carries the pay — never the trade's full price — so the
 * emailed document and the installer's link always agree.
 *
 * The allocation is the line's total pay, so it becomes the unit price the
 * document multiplies by the line's quantity.
 */

const normalize = (value) => String(value || '').replace(/\s+/g, ' ').trim().toLowerCase();

export function installerPayByTrade(allocations, installerName) {
  const installer = normalize(installerName);
  const byTrade = {};
  if (!installer) return byTrade;
  (allocations || []).forEach((a) => {
    if (!a.line_item_id || !a.trade) return;
    if (normalize(a.installer_name) !== installer) return;
    if (!byTrade[a.trade]) byTrade[a.trade] = {};
    byTrade[a.trade][a.line_item_id] = Number(a.amount) || 0;
  });
  return byTrade;
}

/**
 * Returns the lines with this installer's pay written into their scope prices.
 * `payApplied` is false when nothing was allocated, so the caller keeps the
 * trade's own pricing untouched.
 */
export function applyInstallerPay(services, allocations, installerName) {
  const payByTrade = installerPayByTrade(allocations, installerName);
  const trades = Object.keys(payByTrade);
  if (!trades.length) return { services, payApplied: false };

  const priced = (services || []).map((s) => {
    const qty = Number(s.quantity) || 1;
    const prices = { ...(s.scope_labour_prices || {}) };
    trades.forEach((trade) => {
      prices[trade] = (payByTrade[trade][s.id] || 0) / qty;
    });
    return { ...s, scope_labour_prices: prices };
  });

  return { services: priced, payApplied: true };
}