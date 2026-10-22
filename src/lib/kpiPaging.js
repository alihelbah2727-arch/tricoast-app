export const KPI_PAGE_SIZE = 500;
/** Safety ceiling — far above the app's real volumes (sold jobs ≈ 500). */
export const KPI_MAX_RECORDS = 20000;

/**
 * Walk a cursor-paged read to the end of the result set.
 *
 * Dashboards used to call `Quote.filter(query, sort, 200)` and treat the array
 * length as the total: past the cap the KPI froze at 200 and quietly
 * understated every figure. This walks every page and — if the safety ceiling
 * is ever reached — reports it rather than pretending the list is complete.
 *
 * Pure on purpose: the SDK wrapper passes a `fetchPage` function, so the paging
 * behaviour is unit-testable without a live client.
 *
 * @param fetchPage (cursor, pageSize) => { items, next_cursor }
 */
export async function collectAllPages(fetchPage, { pageSize = KPI_PAGE_SIZE, maxRecords = KPI_MAX_RECORDS } = {}) {
  const items = [];
  let cursor;

  for (;;) {
    const page = await fetchPage(cursor, pageSize);
    const batch = Array.isArray(page) ? page : (page?.items || []);
    items.push(...batch);

    if (items.length >= maxRecords) {
      return { items: items.slice(0, maxRecords), truncated: true };
    }
    const nextCursor = Array.isArray(page) ? null : page?.next_cursor;
    if (!nextCursor || batch.length === 0) {
      return { items, truncated: false };
    }
    cursor = nextCursor;
  }
}