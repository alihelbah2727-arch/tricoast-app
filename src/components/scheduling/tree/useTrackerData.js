import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

// Pages through an entity query until every record is loaded.
async function fetchAll(entity, query, sort) {
  const out = [];
  let cursor;
  for (let i = 0; i < 20; i++) {
    const page = await base44.entities[entity].filter(query, { sort, limit: 500, ...(cursor ? { cursor } : {}) });
    out.push(...(page.items || []));
    if (!page.has_more || !page.next_cursor) break;
    cursor = page.next_cursor;
  }
  return out;
}

// Loads everything the Materials ETAs & POs tracker shows, independent of the
// hub's own staggered/capped loads.
export default function useTrackerData() {
  return useQuery({
    queryKey: ['scheduling-tracker-data'],
    staleTime: 60000,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const [onlineLines, orders] = await Promise.all([
        fetchAll('MaterialLineItem', { source: 'Online' }, '-updated_date'),
        fetchAll('MaterialOrder', {}, '-updated_date'),
      ]);
      const quoteIds = [...new Set([
        ...onlineLines.map(l => l.quote_id),
        ...orders.map(o => o.quote_id),
      ].filter(Boolean))];
      const quotes = [];
      for (let i = 0; i < quoteIds.length; i += 200) {
        const page = await base44.entities.Quote.filter({ id: { $in: quoteIds.slice(i, i + 200) } }, { limit: 200 });
        quotes.push(...(page.items || []));
      }
      return { onlineLines, orders, quotes };
    },
  });
}