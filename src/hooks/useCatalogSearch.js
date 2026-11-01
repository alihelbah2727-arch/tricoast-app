import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import {
  CATALOG_FIELDS,
  buildCatalogFilter,
  dedupeCatalogRows,
  isCompatibleRenovation,
  renovationScope,
  sortCatalogByConstructionOrder,
} from '@/lib/catalogMatching';

// One renovation type's catalog is a bounded set, so it is read in a single
// request and put in construction order as a whole. Paging the request would
// sort each page on its own and the list would stop following the build
// sequence as soon as a second page arrived.
const CATALOG_LIMIT = 2000;
const SEARCH_DEBOUNCE_MS = 250;

/**
 * The quote's catalog, filtered server-side by renovation type, region, trade
 * and search term, then ordered by the job's construction sequence. The
 * renovation type and region are part of the cache key, so results for another
 * renovation type can never be shown, and a slow response for an older search
 * can never replace the current one (each query key owns its own result).
 */
export function useCatalogSearch({ renovationType, region, search, trade, enabled = true }) {
  const scope = renovationScope(renovationType);
  const [debounced, setDebounced] = useState(String(search || '').trim());

  useEffect(() => {
    const term = String(search || '').trim();
    const timer = setTimeout(() => setDebounced(term), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const query = useQuery({
    queryKey: ['catalogSearch', scope, region || '', trade || 'all', debounced],
    enabled: enabled && !!scope,
    queryFn: () =>
      base44.entities.Services.filter(
        buildCatalogFilter({ renovationType, region, trade, term: debounced }),
        {
          sort: 'service_number',
          limit: CATALOG_LIMIT,
          fields: CATALOG_FIELDS,
        },
      ),
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
  });

  const items = useMemo(() => {
    const rows = query.data?.items || [];
    return sortCatalogByConstructionOrder(
      dedupeCatalogRows(rows, region).filter((row) => isCompatibleRenovation(row.renovation_type, renovationType)),
    );
  }, [query.data, region, renovationType]);

  return {
    items,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    hasMore: false,
    loadMore: () => {},
    isLoadingMore: false,
    error: query.error,
    searchTerm: debounced,
  };
}