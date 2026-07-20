import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

/**
 * Returns the sorted list of distinct regions that exist in the Services catalog.
 * All region dropdowns and filters across the OS should use this hook so that
 * only regions with actual catalog entries are shown.
 */
export function useCatalogRegions() {
  const { data: catalog = [], isLoading } = useQuery({
    queryKey: ['catalogRegions'],
    queryFn: async () => {
      const items = await base44.entities.Services.list(null, 5000);
      const distinct = [...new Set(items.map(i => i.region).filter(Boolean))].sort();
      return distinct;
    },
    staleTime: 5 * 60 * 1000,
  });

  return { regions: catalog, isLoading };
}