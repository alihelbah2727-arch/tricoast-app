import { useQuery } from '@tanstack/react-query';
import { SOLD_STATUSES, dedupeById, isSoldRecord } from '@/lib/kpiDefinitions';
import { consolidateJobValues } from '@/lib/addOnRollup';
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
 * ONE JOB, ONE VALUE: the read returns the main contracts AND their signed
 * add-ons; consolidateJobValues then folds each committed add-on into its
 * parent and drops it as a row, so a $20,000 contract plus a signed $3,000
 * add-on is one $23,000 job — never two jobs and never a doubled total.
 * Draft, rejected and cancelled add-ons are dropped without adding anything.
 */
export const KPI_SOLD_QUOTES_QUERY_KEY = ['kpi', 'sold-quotes'];

export async function loadKpiSoldQuotes() {
  const { items, truncated } = await fetchAllQuotes({ status: { $in: SOLD_STATUSES }, is_active: { $ne: false }, is_deleted: { $ne: true } }, { sort: '-sold_date' });
  const soldRecords = dedupeById(items).filter(isSoldRecord);
  if (truncated) {
    throw new Error('Sold-job record ceiling reached; refusing to display incomplete totals.');
  }
  return consolidateJobValues(soldRecords);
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