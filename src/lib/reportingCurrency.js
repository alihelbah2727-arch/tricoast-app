/**
 * Currency formatting for the Reporting tab.
 *
 * The app-wide formatCurrency deliberately drops the "$" so it can sit inside
 * tables and labels that already carry a currency header. Reporting figures are
 * read on their own in KPI tiles, so they keep the symbol in front.
 */
export function formatCurrency(val) {
  return new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(val || 0);
}

export default formatCurrency;