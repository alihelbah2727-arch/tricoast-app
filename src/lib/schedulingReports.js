// Quote Reports for the Scheduling Hub.
//
// The Hub used to read one capped page (`QuoteReport.list(null, 3000)`). Once
// the collection outgrew that page, any report beyond it was silently missing:
// its job lost Payment 1 verification and fell into "Pending P1" even though
// finance had verified it. Reports are now scoped server-side to the jobs the
// Hub actually shows and paged to the end, so a report can never fall outside
// the first page. P1 inheritance for add-on jobs (see lib/p1Verified) is unchanged.
//
// The ids are read in small batches because a single query carrying every sold
// job's id overflows the request URL once the read needs a cursor page, and the
// whole read then fails — which showed every job as Pending P1 and left the
// P1 Verified tab empty. The batching itself lives in schedulingReportBatches.
import { useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { collectQuoteReports } from '@/lib/schedulingReportBatches';

function fetchPage(query, options) {
  return base44.entities.QuoteReport.filter(query, options);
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
    queryFn: () => collectQuoteReports(idsRef.current, fetchPage),
    enabled: !!enabled && quoteIds.length > 0,
    staleTime: 120000,
    refetchOnWindowFocus: false,
  });
}