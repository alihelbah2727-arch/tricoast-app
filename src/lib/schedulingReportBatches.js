// Pure batching/paging logic behind the Scheduling Hub's quote-report read.
//
// A single query that carries every sold job's id overflows the request URL as
// soon as the read needs a cursor page, and the whole read then fails — which
// silently showed every job as Pending P1 and left P1 Verified empty. The ids
// are therefore read in small batches, each paged to the end.
export const REPORT_ID_BATCH = 80;
export const REPORT_PAGE_LIMIT = 500;
export const REPORT_MAX_PAGES = 10;

/** Split ids into batches, de-duplicated, empty values dropped. */
export function chunkQuoteIds(quoteIds, size = REPORT_ID_BATCH) {
  const ids = Array.from(new Set((quoteIds || []).filter(Boolean)));
  const batches = [];
  for (let i = 0; i < ids.length; i += size) batches.push(ids.slice(i, i + size));
  return batches;
}

/**
 * Read every report for the given quote ids.
 * `fetchPage(query, options)` returns `{ items, has_more, next_cursor }`.
 */
export async function collectQuoteReports(quoteIds, fetchPage, {
  batchSize = REPORT_ID_BATCH,
  pageLimit = REPORT_PAGE_LIMIT,
  maxPages = REPORT_MAX_PAGES,
} = {}) {
  const rows = [];
  for (const batch of chunkQuoteIds(quoteIds, batchSize)) {
    let cursor;
    for (let page = 0; page < maxPages; page++) {
      const res = await fetchPage({ quote_id: { $in: batch } }, {
        sort: '-created_date',
        limit: pageLimit,
        ...(cursor ? { cursor } : {}),
      });
      rows.push(...((res && res.items) || []));
      if (!res || !res.has_more || !res.next_cursor) break;
      cursor = res.next_cursor;
    }
  }
  // Newest first, exactly as the single sorted read used to return them.
  return rows.sort((a, b) => String(b.created_date || '').localeCompare(String(a.created_date || '')));
}