/**
 * Mark every cached quote/job view stale after a write that changes job-level
 * facts (project manager, dates).
 *
 * A job is shown in several places that each keep their own cache: the
 * Scheduling Hub ('scheduling-quotes'), the Project Manager Hub, the dashboard
 * KPI cards ('kpi-…-quotes'), the quote page ('quote'), and the scope panel
 * ('scope-panel-data'). Refreshing only the surface the write came from leaves
 * the others showing the old value until their staleTime expires — which is how
 * a freshly assigned project manager can still read as unassigned in the job
 * view.
 */
export function refreshQuoteCaches(queryClient) {
  if (!queryClient) return;
  queryClient.invalidateQueries({
    predicate: (query) => {
      const key = query.queryKey?.[0];
      if (typeof key !== 'string') return false;
      return (
        key.includes('quote') ||
        key.includes('job') ||
        key.includes('sold') ||
        key === 'scope-panel-data'
      );
    },
  });
}