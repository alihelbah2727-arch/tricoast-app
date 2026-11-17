// Which trades a contractor holds on a job, and which scope items are theirs.
// Shared by the contractor job detail and the Subcontractor Hub's Scopes panel
// so both surfaces always agree on what a crew sees.

const NON_LABOUR_TRADES = ['Plumbing', 'Electrical', 'HVAC'];
const ALL_TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

export function getContractorAssignedTrades(quote, items, contractorName) {
  const name = (contractorName || '').toLowerCase();
  const trades = new Set(
    Object.entries(quote?.trade_contractors || {})
      .filter(([, assigned]) => assigned && assigned.toLowerCase() === name)
      .map(([trade]) => trade)
  );

  (items || [])
    .filter(item => (item.assigned_contractor_name || '').toLowerCase() === name)
    .forEach(item => {
      const cat = item.service_type || item.category || '';
      const trade = item.assigned_contractor_trade
        || (NON_LABOUR_TRADES.includes(cat) ? cat : 'Labour');
      trades.add(trade);
    });

  return Array.from(trades);
}

// The trades a set of scope items is priced for, used when no trade assignment is
// recorded yet so the crew can still open their scope.
export function inferScopeTrades(items) {
  const present = new Set();
  (items || []).forEach(s => {
    if (s._afs_original_trade_prices) {
      ALL_TRADES.forEach(t => { if (s._afs_original_trade_prices[t] !== undefined) present.add(t); });
      return;
    }
    if (s.assigned_scopes?.length) {
      s.assigned_scopes.forEach(t => present.add(t));
      return;
    }
    const cat = s.service_type || s.category || '';
    if (ALL_TRADES.includes(cat)) present.add(cat);
    const priced = ALL_TRADES.filter(t => (s.scope_labour_prices?.[t] || 0) > 0);
    priced.forEach(t => present.add(t));
    if (priced.length === 0 && !NON_LABOUR_TRADES.includes(cat)) present.add('Labour');
  });
  return ALL_TRADES.filter(t => present.has(t));
}

// Anything unassigned stays in, so a trade assigned from the trade cards still
// shows its full scope.
export function getContractorScopeItems(items, contractorName) {
  const name = (contractorName || '').toLowerCase();
  return (items || []).filter(item => {
    const assigned = (item.assigned_contractor_name || '').toLowerCase();
    return !assigned || assigned === name;
  });
}