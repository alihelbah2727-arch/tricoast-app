import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

/**
 * QuoteReports for exactly the quotes on screen.
 *
 * The archive rules (jobArchived.js) need the reports of the quotes being
 * listed: a quote with Payment 3 verified is archived. Reading a fixed
 * newest-N slice of the whole table instead meant a paid-in-full job whose
 * report fell outside that slice was never marked archived, so it kept showing
 * in the active list.
 *
 * This hook reads only the loaded quotes' reports, in bounded $in chunks — one
 * request per chunk, never one per quote, and never the whole table. Each chunk
 * is its own cached query, so paging more quotes in fetches only the new chunk;
 * the chunks already loaded are reused.
 */

export const REPORT_CHUNK_SIZE = 100;

/** Stable cache key for one chunk of ids. */
export function quoteReportsQueryKey(chunk) {
  return ['quote-reports-scoped', chunk.join(',')];
}

export function useScopedQuoteReports(quoteIds, enabled) {
  // Key on the id set, not the array identity, so a re-render never re-chunks.
  const idKey = useMemo(
    () => Array.from(new Set((quoteIds || []).filter(Boolean))).sort().join(','),
    [quoteIds]
  );

  const chunks = useMemo(() => {
    const ids = idKey ? idKey.split(',') : [];
    const out = [];
    for (let i = 0; i < ids.length; i += REPORT_CHUNK_SIZE) {
      out.push(ids.slice(i, i + REPORT_CHUNK_SIZE));
    }
    return out;
  }, [idKey]);

  const results = useQueries({
    queries: chunks.map((chunk) => ({
      queryKey: quoteReportsQueryKey(chunk),
      queryFn: async () => {
        const res = await base44.entities.QuoteReport.filter(
          { quote_id: { $in: chunk } },
          { limit: 500 }
        );
        return res?.items || [];
      },
      enabled: !!enabled,
      staleTime: 60000,
      refetchOnWindowFocus: false,
    })),
  });

  return useMemo(() => results.flatMap((r) => r.data || []), [results]);
}

export default useScopedQuoteReports;