import { useEffect, useMemo, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import {
  CATALOG_FIELDS,
  buildCatalogFilter,
  dedupeCatalogRows,
  isCompatibleRenovation,
  renovationScope,
  sortCatalogByConstructionOrder,
} from '@/lib/catalogMatching';

const PAGE_SIZE = 50;
const SEARCH_DEBOUNCE_MS = 250;

/**
 * One page at a time of the quote's catalog, filtered server-side by renovation
 * type, region, trade and search term. The renovation type and region are part
 * of the cache key, so results for another renovation type can never be shown,
 * and a slow response for an older search can never replace the current one
 * (each query key owns its own result).
 */
export function useCatalogSearch({ renovationType, region, search, trade, enabled = true }) {
  const scope = renovationScope(renovationType);
  const [debounced, setDebounced] = useState(String(search || '').trim());

  useEffect(() => {
    const term = String(search || '').trim();
    const timer = setTimeout(() => setDebounced(term), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const query = useInfiniteQuery({
    queryKey: ['catalogSearch', scope, region || '', trade || 'all', debounced],
    enabled: enabled && !!scope,
    initialPageParam: null,
    queryFn: ({ pageParam }) =>
      base44.entities.Services.filter(
        buildCatalogFilter({ renovationType, region, trade, term: debounced }),
        {
          sort: 'line_item',
          limit: PAGE_SIZE,
          fields: CATALOG_FIELDS,
          ...(pageParam ? { cursor: pageParam } : {}),
        },
      ),
    getNextPageParam: (lastPage) => (lastPage?.has_more ? lastPage?.next_cursor : undefined),
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });

  const items = useMemo(() => {
    const rows = (query.data?.pages || []).flatMap((page) => page?.items || []);
    return sortCatalogByConstructionOrder(
      dedupeCatalogRows(rows, region).filter((row) => isCompatibleRenovation(row.renovation_type, renovationType)),
    );
  }, [query.data, region, renovationType]);

  return {
    items,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    hasMore: !!query.hasNextPage,
    loadMore: query.fetchNextPage,
    isLoadingMore: query.isFetchingNextPage,
    error: query.error,
    searchTerm: debounced,
  };
}