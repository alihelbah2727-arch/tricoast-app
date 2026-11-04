/**
 * Canonical KPI definitions for TriCoast OS.
 *
 * Every dashboard, hub and role view must count the same metric the same way.
 * Before this module each screen carried its own copy of the rule and they had
 * drifted: "Jobs Sold" was sometimes `status: 'Sold'` only, sometimes
 * ['Sold', 'Sold Paid in Full']; the period was measured from `quote_date` on
 * one screen, `created_date` on another and `updated_date` on a third; some
 * screens dropped records with `is_active` unset while others kept them; none
 * excluded soft-deleted (archived) quotes; and several reads were capped at
 * 200/500 records so the count silently froze once the real total passed the
 * cap.
 *
 * One definition per metric lives here, is consumed through the shared
 * `useKpiSoldQuotes` dataset, and is covered by tests/kpiConsistency.test.js.
 *
 * Definitions in force (confirmed intended behaviour):
 *  - A SOLD job is a quote with status 'Sold' or 'Sold Paid in Full' that is
 *    not archived (is_active !== false) and not soft-deleted (is_deleted).
 *    Merged and Cancelled quotes are never sold jobs.
 *  - A sold job's PERIOD comes from sold_date, then customer_signature_date
 *    (contract signed), then quote_date, then created_date — the first one the
 *    record actually carries. `updated_date` is never used: editing an old job
 *    must not move it into the current period.
 *  - Revenue for a sold job is `subtotal` with `total` as the fallback.
 *  - Records are counted once, by id.
 */

import { isChildQuote } from '@/lib/addOnRollup';

export const SOLD_STATUSES = ['Sold', 'Sold Paid in Full'];
export const ACTIVE_QUOTE_STATUSES = ['New', 'Pending', 'Sent'];
export const CLOSED_QUOTE_STATUSES = ['Merged', 'Cancelled'];

/** Order in which a sold job's period date is resolved. */
export const SOLD_DATE_CHAIN = ['sold_date', 'customer_signature_date', 'quote_date', 'created_date'];

/**
 * Parse a date value as LOCAL time. A date-only string ("2026-10-01") would
 * otherwise parse as UTC midnight and shift back a day in negative-offset
 * timezones, dropping same-day records out of MTD/QTD windows.
 */
export function parseKpiDate(value) {
  if (!value) return null;
  const s = String(value);
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00`) : new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** The date a sold job is counted in, or null when the record carries no date. */
export function kpiSoldDate(quote) {
  for (const field of SOLD_DATE_CHAIN) {
    const d = parseKpiDate(quote?.[field]);
    if (d) return d;
  }
  return null;
}

/** Not archived and not soft-deleted. */
export function isActiveRecord(record) {
  return record?.is_active !== false && record?.is_deleted !== true;
}

/**
 * The one definition every "Jobs Sold" figure must use.
 *
 * ONE JOB RULE: an add-on / AFS change order carries its own Sold status but is
 * a separate contract on an existing job, never a job of its own — counting it
 * would turn one $20,000 job plus a signed $3,000 add-on into two jobs. Add-on
 * money is folded into the parent job by consolidateJobValues in lib/addOnRollup
 * before any KPI is computed.
 */
export function isSoldJob(quote) {
  return !!quote && !isChildQuote(quote) && SOLD_STATUSES.includes(quote.status) && isActiveRecord(quote);
}

/** A sold record including add-ons — used only to build the consolidated set. */
export function isSoldRecord(quote) {
  return !!quote && SOLD_STATUSES.includes(quote.status) && isActiveRecord(quote);
}

/** A sold job that is still in flight (not yet Paid in Full). */
export function isActiveSoldJob(quote) {
  return isSoldJob(quote) && quote.status !== 'Sold Paid in Full';
}

/** Count each record once, by id. */
export function dedupeById(records) {
  const seen = new Set();
  const out = [];
  for (const r of records || []) {
    if (!r?.id) { out.push(r); continue; }
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    out.push(r);
  }
  return out;
}

/**
 * The one scope filter. Every KPI surface passes its own scope through this,
 * so two screens given the same range/territory/rep produce the same set.
 *
 * scope = { start, end, regions: [], repEmail, district, store, renovationType }
 */
export function matchesScope(quote, scope = {}) {
  if (!quote) return false;

  if (scope.start || scope.end) {
    const d = kpiSoldDate(quote);
    if (!d) return false;
    if (scope.start && d < scope.start) return false;
    if (scope.end && d > scope.end) return false;
  }
  if (scope.regions?.length && !scope.regions.includes(quote.region)) return false;
  if (scope.repEmail && quote.sales_rep_email !== scope.repEmail) return false;
  if (scope.district && quote.district !== scope.district) return false;
  if (scope.store && String(quote.store_number || '') !== String(scope.store)) return false;
  if (scope.renovationType && quote.renovation_type !== scope.renovationType) return false;
  return true;
}

/** Dedupe + scope, in that order. */
export function scopeQuotes(quotes, scope = {}) {
  return dedupeById(quotes).filter(q => matchesScope(q, scope));
}

/**
 * The sold-job KPIs every screen shows. `quotes` is already scoped; the
 * drill-down list and these figures come from the same array, so a card's
 * number and the list it opens can never disagree.
 */
export function computeSoldKpis(quotes) {
  const list = dedupeById(quotes);
  const revenue = list.reduce((sum, q) => sum + soldJobRevenue(q), 0);
  const originalRevenue = list.reduce((sum, q) => sum + (q.addon_rollup ? q.original_subtotal || q.original_total || 0 : soldJobRevenue(q)), 0);
  const addonRevenue = list.reduce((sum, q) => sum + (q.addon_rollup?.net_change || 0), 0);
  return {
    quotes: list,
    jobsSold: list.length,
    revenue,
    // The main contracts' own value, and the signed add-on money folded into it.
    originalRevenue,
    addonRevenue,
    addOnChangeCount: list.reduce((n, q) => n + (q.addon_rollup?.committed_count || 0), 0),
    avgDeal: list.length > 0 ? revenue / list.length : 0,
  };
}

/**
 * Revenue of one sold job.
 *
 * The quote set handed to every KPI is already consolidated (signed add-on
 * money folded into the main job by consolidateJobValues), so this reads the
 * job's own value and never sums add-ons a second time.
 */
export function soldJobRevenue(quote) {
  return Number(quote?.subtotal) || Number(quote?.total) || 0;
}