import { useQuery } from '@tanstack/react-query';
import { SOLD_STATUSES, dedupeById, isSoldJob, foldAfsAddOnsIntoParents } from '@/lib/kpiDefinitions';
import { fetchAllQuotes } from '@/lib/kpiFetch';

/**
 * THE shared sold-job dataset.
 *
 * Every dashboard reads sold jobs through this one hook under one query key,
 * so the same records are counted the same way on every screen — and one read
 * serves them all. Row-Level Security is untouched: each role still only
 * receives the quotes it is allowed to read, which is the only legitimate
 * reason for two roles to see different totals. Use the scope bar to make that
 * restriction visible instead of letting it look like a discrepancy.
 *
 * Records are loaded completely (no 200/500 cap) and filtered by the canonical
 * sold-job definition in lib/kpiDefinitions.
 */
export const KPI_SOLD_QUOTES_QUERY_KEY = ['kpi', 'sold-quotes'];

export async function loadKpiSoldQuotes(regions = []) {
  const { items, truncated } = await fetchAllQuotes(
    {
      status: { $in: SOLD_STATUSES },
      is_active: { $ne: false },
      is_deleted: { $ne: true },
      // A region-scoped viewer reads only their own regions from the server.
      ...(regions.length > 0 ? { region: { $in: regions } } : {}),
    },
    { sort: '-sold_date' }
  );
  // A sold AFS add-on is a change on its parent job, not a job of its own, so
  // its amounts fold into the parent and it never adds to the job count.
  const soldQuotes = foldAfsAddOnsIntoParents(dedupeById(items).filter(isSoldJob));
  if (truncated) {
    throw new Error('Sold-job record ceiling reached; refusing to display incomplete totals.');
  }
  return soldQuotes;
}

export function useKpiSoldQuotes({ enabled = true, regions = null } = {}) {
  // Scope the read itself when regions are given, so the restriction lives in
  // the data source rather than only in the view.
  const regionKey = (regions || []).join('|');
  const query = useQuery({
    queryKey: [...KPI_SOLD_QUOTES_QUERY_KEY, regionKey],
    queryFn: () => loadKpiSoldQuotes(regions || []),
    enabled,
    staleTime: 120000,
  });

  return {
    soldQuotes: query.data || [],
    isLoaded: query.isSuccess,
    isLoading: query.isLoading,
  };
}