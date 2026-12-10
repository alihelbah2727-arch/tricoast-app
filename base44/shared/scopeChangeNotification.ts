/**
 * Scope-change notification rule, shared by the flagSchedulingScopeChange
 * function and its regression test (tests/scopeChangeEmail.test.js).
 *
 * Scheduling is only emailed (and only gets an in-app alert) about a scope
 * change once the job has been sold. On a quote that is still being worked
 * (New / Pending / Sent), or one that was merged or cancelled, the
 * scope_change_for_scheduling flag is still set so the dashboards surface the
 * change, but no email goes out.
 */

export const SOLD_JOB_STATUSES = ['Sold', 'Sold Paid in Full'];

/** Whether a quote status counts as a sold job for scope-change emails. */
export function isSoldJob(status?: string | null): boolean {
  return SOLD_JOB_STATUSES.includes(String(status ?? '').trim());
}