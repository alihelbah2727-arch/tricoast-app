import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

/**
 * Engagement summary for a set of quotes, read from the QuoteView records the
 * public quote and contract pages already write.
 *
 * Returns a map of quote id → { quoteViews, contractOpens, lastViewed }.
 * One read covers every quote on screen, so a table of rows costs a single call.
 */
export default function useQuoteEngagement(quoteIds = []) {
  const ids = quoteIds.filter(Boolean);
  const sortedKey = [...ids].sort();

  const { data = {} } = useQuery({
    queryKey: ['quote-engagement-badges', sortedKey],
    queryFn: async () => {
      if (!ids.length) return {};
      const res = await base44.entities.QuoteView.filter(
        { quote_id: { $in: ids } },
        { sort: '-view_start', limit: 3000 },
      );
      const views = res?.items || (Array.isArray(res) ? res : []);
      const map = {};
      views.forEach(v => {
        const entry = map[v.quote_id] || { quoteViews: 0, contractOpens: 0, lastViewed: null };
        if (v.view_type === 'contract') entry.contractOpens += 1;
        else entry.quoteViews += 1;
        if (v.view_start && (!entry.lastViewed || new Date(v.view_start) > new Date(entry.lastViewed))) {
          entry.lastViewed = v.view_start;
        }
        map[v.quote_id] = entry;
      });
      return map;
    },
    enabled: ids.length > 0,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  return data;
}