/**
 * Scope-change rule, shared by the flagSchedulingScopeChange function and its
 * regression test (tests/scopeChangeEmail.test.js).
 *
 * A scope change is only tracked once the job has been sold. On a Sold or Sold
 * Paid in Full job the quote is flagged for scheduling (dashboards) and
 * scheduling + admins are alerted in-app and by email. On a quote that is
 * still being worked (New / Pending / Sent), or one that was merged or
 * cancelled, nothing is flagged and nobody is notified.
 */

export const SOLD_JOB_STATUSES = ['Sold', 'Sold Paid in Full'];

/** Whether a quote status counts as a sold job for scope-change emails. */
export function isSoldJob(status?: string | null): boolean {
  return SOLD_JOB_STATUSES.includes(String(status ?? '').trim());
}