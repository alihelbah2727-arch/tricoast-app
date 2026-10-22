import { base44 } from '@/api/base44Client';
import { collectAllPages, KPI_PAGE_SIZE, KPI_MAX_RECORDS } from '@/lib/kpiPaging';

export { KPI_PAGE_SIZE, KPI_MAX_RECORDS };

/**
 * Complete (never silently capped) KPI reads.
 * The paging rule itself lives in lib/kpiPaging (pure, unit-tested).
 * Returns { items, truncated }.
 */
export async function fetchAllRecords(entityName, filter = {}, options = {}) {
  const {
    sort = '-created_date',
    pageSize = KPI_PAGE_SIZE,
    maxRecords = KPI_MAX_RECORDS,
    // Injectable for tests; app code always reads through the real client.
    entity,
  } = options;

  const target = entity || base44.entities[entityName];

  return collectAllPages(
    (cursor, limit) => target.filter(filter, { sort, limit, ...(cursor ? { cursor } : {}) }),
    { pageSize, maxRecords }
  );
}

/** Every matching Quote, loaded completely. */
export function fetchAllQuotes(filter = {}, options = {}) {
  return fetchAllRecords('Quote', filter, options);
}