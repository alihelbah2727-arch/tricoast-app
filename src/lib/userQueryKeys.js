/**
 * Query keys that back user-directory dropdowns and lists across the app.
 *
 * When an app user is deleted (or created), every one of these must be
 * invalidated so the user is removed from (or added to) every active
 * picker / section at once. Each key's own queryFn refetches from the
 * live User entity / listAllUsers helper, so a deleted user no longer
 * appears while historical record attribution (created_by_id, *_email
 * snapshots on quotes, leads, etc.) stays intact.
 *
 * Keep this list in sync with every `useQuery({ queryKey: ... })` whose
 * queryFn reads the User entity or the `listAllUsers` backend function.
 */
export const USER_LIST_QUERY_KEYS = [
  ['all-users-server'],      // useAllUsers hook — powers most rep / PM / @mention dropdowns
  ['users'],                 // Users page (['users','full']) + SalesReps page (['users']) — prefix-matched
  ['salesReps'],             // Customers page sales-rep picker
  ['job-feed-users'],        // JobActivityFeed
  ['lead-automation-users'], // LeadAutomationStats
  ['users-for-pm-assign'],  // SchedulingEmailActions
  ['users-performance'],     // LeadPerformance
  ['reporting-users'],       // Reporting
  ['role-accountability-users'], // RoleAccountability
  ['sales-mgr-users'],       // SalesManagerDashboard
];

/**
 * Invalidate every user-directory query in the app so deleted/added users
 * propagate to all dropdowns and sections immediately.
 */
export function invalidateAllUserLists(queryClient) {
  for (const key of USER_LIST_QUERY_KEYS) {
    queryClient.invalidateQueries({ queryKey: key });
  }
}