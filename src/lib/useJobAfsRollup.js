import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { isAfsQuote, afsRollup } from '@/lib/jobAfsRollup';

/**
 * The AFS changes made to a job, with their financial roll-up.
 * An AFS quote itself returns no changes — its amounts belong to its parent.
 */
export default function useJobAfsRollup(quote) {
  const parentId = quote && !isAfsQuote(quote) ? quote.id : null;
  const { data: children = [] } = useQuery({
    queryKey: ['job-afs-quotes', parentId],
    queryFn: () => base44.entities.Quote.filter({ parent_quote_id: parentId }),
    enabled: !!parentId,
    staleTime: 60000,
    refetchOnWindowFocus: false,
  });
  const afsQuotes = (children || []).filter(isAfsQuote);
  return afsRollup(quote, afsQuotes);
}