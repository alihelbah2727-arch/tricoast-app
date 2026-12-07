// Quote Reports for the Scheduling Hub.
//
// The Hub used to read one capped page (`QuoteReport.list(null, 3000)`). Once
// the collection outgrew that page, any report beyond it was silently missing:
// its job lost Payment 1 verification and fell into "Pending P1" even though
// finance had verified it. Reports are now scoped server-side to the jobs the
// Hub actually shows and paged to the end, so a report can never fall outside
// the read. P1 inheritance for add-on jobs (see lib/p1Verified) is unchanged.
//
// The quote ids are read in small batches: a single query carrying every sold
// job's id (hundreds of ids, ~24 chars each) overflows the request URL as soon
// as the read needs a cursor page, and the whole read fails — which showed every
// job as Pending P1 and left P1 Verified empty. Batching keeps each request short.
import { useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

const PAGE_LIMIT = 500;
const MAX_PAGES = 10;
const ID_BATCH = 80;

async function fetchBatch(ids) {
  const rows = [];
  let cursor;
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await base44.entities.QuoteReport.filter({ quote_id: { $in: ids } }, {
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

async function fetchAllReports(queryIds) {
  const ids = Array.from(new Set((queryIds || []).filter(Boolean)));
  const batches = [];
  for (let i = 0; i < ids.length; i += ID_BATCH) batches.push(ids.slice(i, i + ID_BATCH));
  // Read the batches one after another so the hub never bursts the app's
  // request rate limit on load.
  const rows = [];
  for (const batch of batches) rows.push(...(await fetchBatch(batch)));
  return rows.sort((a, b) => String(b.created_date || '').localeCompare(String(a.created_date || '')));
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
    queryKey: ['scheduling-quote-reports', 'scoped-v2'],
    queryFn: () => fetchAllReports(idsRef.current),
    enabled: !!enabled && quoteIds.length > 0,
    staleTime: 120000,
    refetchOnWindowFocus: false,
  });
}