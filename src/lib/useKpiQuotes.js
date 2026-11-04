import { useQuery } from '@tanstack/react-query';
import { SOLD_STATUSES, dedupeById, isSoldJob } from '@/lib/kpiDefinitions';
import { fetchAllQuotes } from '@/lib/kpiFetch';
import { rollUpJobRows } from '@/lib/jobRollup';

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
 *
 * The rows are JOB-level (lib/jobRollup): a signed add-on / change order is a
 * separate contract but not a second job, so its value is folded into the main
 * job once and the add-on row never appears as its own job. One query already
 * returns both the main jobs and their sold add-ons.
 */
export const KPI_SOLD_QUOTES_QUERY_KEY = ['kpi', 'sold-quotes'];

export async function loadKpiSoldQuotes() {
  const { items, truncated } = await fetchAllQuotes({ status: { $in: SOLD_STATUSES }, is_active: { $ne: false }, is_deleted: { $ne: true } }, { sort: '-sold_date' });
  const soldQuotes = dedupeById(items).filter(isSoldJob);
  if (truncated) {
    throw new Error('Sold-job record ceiling reached; refusing to display incomplete totals.');
  }
  return rollUpJobRows(soldQuotes);
}

export function useKpiSoldQuotes({ enabled = true } = {}) {
  const query = useQuery({
    queryKey: KPI_SOLD_QUOTES_QUERY_KEY,
    queryFn: loadKpiSoldQuotes,
    enabled,
    staleTime: 120000,
  });

  return {
    soldQuotes: query.data || [],
    isLoaded: query.isSuccess,
    isLoading: query.isLoading,
  };
}