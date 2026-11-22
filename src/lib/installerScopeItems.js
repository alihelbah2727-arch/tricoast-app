/**
 * Which quote line items make up a trade's installer scope document.
 *
 * Shared by the installer-facing document (/installer-scope/:token) and the
 * subcontractor's in-app preview, so both show exactly the same items.
 */
export function tradeItemsFor(services, trade) {
  return (services || []).filter((s) => {
    const cat = s.service_type || s.category || '';
    if (trade === 'Labour') {
      return !['Plumbing', 'Electrical', 'HVAC'].includes(cat)
        && (s.assigned_scopes?.includes('Labour') || s.scope_labour_prices?.['Labour'] > 0 || s.unit_price > 0);
    }
    return s.assigned_scopes?.includes(trade) || s.scope_labour_prices?.[trade] > 0;
  });
}

/** The General Labour scope added to a non-Labour document by the "General labour" option. */
export function generalLabourScopeItems(services, trade) {
  return trade === 'Labour' ? [] : tradeItemsFor(services, 'Labour');
}