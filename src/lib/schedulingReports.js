// Quote Reports for the Scheduling Hub.
//
// The Hub used to read one capped page (`QuoteReport.list(null, 3000)`). Once
// the collection outgrew that page, any report beyond it was silently missing:
// its job lost Payment 1 verification and fell into "Pending P1" even though
// finance had verified it. Reports are now scoped server-side to the jobs the
// Hub actually shows and paged to the end, so a report can never fall outside
// the read. P1 inheritance for add-on jobs (see lib/p1Verified) is unchanged.
import { useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

const PAGE_LIMIT = 500;
const MAX_PAGES = 10;

async function fetchAllReports(query) {
  const rows = [];
  let cursor;
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await base44.entities.QuoteReport.filter(query, {
      sort: '-created_date',
      limit: PAGE_LIMIT,
      ...(cursor ? { cursor } : {}),
    });
    rows.push(...(res.items || []));
    if (!res.has_more || !res.next_cursor) break;
    cursor = res.next_cursor;
  }
  return rows;
}

/**
 * Every report belonging to the given quote ids (sold jobs, add-ons included).
 * The key keeps the `scheduling-quote-reports` prefix so existing realtime and
 * hub-level invalidations still refresh it; the id list is read from a ref, so
 * an invalidation after a job is sold picks up the new job.
 */
export function useSchedulingReports(quoteIds = [], { enabled = true } = {}) {
  const idsRef = useRef(quoteIds);
  idsRef.current = quoteIds;
  return useQuery({
    queryKey: ['scheduling-quote-reports', 'scoped-v1'],
    queryFn: () => fetchAllReports({ quote_id: { $in: idsRef.current } }),
    enabled: !!enabled && quoteIds.length > 0,
    staleTime: 120000,
    refetchOnWindowFocus: false,
  });
}