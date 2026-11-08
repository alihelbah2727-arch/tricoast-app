/**
 * The server-side half of the canonical sold-job definition. The frontend half
 * is src/lib/kpiDefinitions.js and the two must agree:
 *
 *  - a SOLD job is a quote with status 'Sold' or 'Sold Paid in Full' that is not
 *    archived (is_active === false) and not soft-deleted (is_deleted === true);
 *  - its PERIOD comes from sold_date, then customer_signature_date (contract
 *    signed), then quote_date, then created_date — the first one it carries;
 *  - its REVENUE is the pre-tax subtotal, with the tax-inclusive total only as a
 *    fallback when no subtotal was stored.
 *
 * Reporting used to read the tax-inclusive total and window on sold_date alone,
 * so its revenue ran ~13% higher than the dashboard and dropped every sold job
 * that had no sold_date stamped. Both now use these helpers.
 */
export const SOLD_STATUSES = ['Sold', 'Sold Paid in Full'];

export const SOLD_DATE_CHAIN = ['sold_date', 'customer_signature_date', 'quote_date', 'created_date'];

/** Calendar day (YYYY-MM-DD) a sold job is counted in, or null when it carries no date. */
export function soldJobDateKey(quote) {
  for (const field of SOLD_DATE_CHAIN) {
    const value = quote?.[field];
    if (!value) continue;
    const day = String(value).slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
  }
  return null;
}

/** Revenue of one sold job: pre-tax subtotal, contract total as the fallback. */
export function soldJobRevenue(quote) {
  const subtotal = Number(quote?.subtotal) || 0;
  return subtotal || Number(quote?.total) || 0;
}

/** An AFS add-on is a change on its parent job, never a job of its own. */
export function isAfsAddOnQuote(quote) {
  return !!quote?.parent_quote_id && quote?.renovation_type === 'AFS Add-on';
}