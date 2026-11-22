import { fetchCompleteRecords } from '@/lib/kpiFetch';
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

// Only the QuoteReport fields the consuming hubs render (payments, commission,
// trade costs, site visit, archiving). QuoteReport carries ~53 fields; selecting
// these ~30 cuts each record's payload roughly in half, which matters because
// this hook fans out one request per 100-quote chunk across every sold job.
export const REPORT_FIELDS = [
  'id', 'created_date', 'updated_date', 'quote_id', 'lead_id',
  'labour_cost', 'plumbing_cost', 'electrical_cost', 'hvac_cost', 'disposal_fee', 'hd_fee_pct',
  'payment_1_amount', 'payment_1_date', 'payment_1_verified', 'payment_1_status', 'commission_paid_1',
  'payment_2_amount', 'payment_2_date', 'payment_2_verified', 'payment_2_status', 'commission_paid_2',
  'payment_3_amount', 'payment_3_date', 'payment_3_verified', 'payment_3_status', 'commission_paid_3',
  'addon_payment_date', 'addon_payment_verified', 'site_visit_date', 'comments',
];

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
        return fetchCompleteRecords('QuoteReport', { quote_id: { $in: chunk } }, { fields: REPORT_FIELDS });
      },
      enabled: !!enabled,
      staleTime: 60000,
      refetchOnWindowFocus: false,
    })),
  });

  return useMemo(() => results.flatMap((r) => r.data || []), [results]);
}

export default useScopedQuoteReports;