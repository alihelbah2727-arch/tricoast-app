import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { CONSTRUCTION_ORDER, effectiveRenoType } from '@/lib/quoteUtils';
import { regionMatches } from '@/lib/regionUtils';

/**
 * Loads the Services catalog (same merged fetch the Quote Builder uses) and
 * derives the available service types for a renovation type + region.
 *
 * Returns:
 *   - catalog:       normalized catalog rows (service_type, line_item, unit_price, …)
 *   - serviceTypes:   unique service_type list, reno/region filtered, sorted by
 *                     CONSTRUCTION_ORDER, with 'Custom' appended — drives the
 *                     Service / Labour Items dropdown.
 *   - lineItemsFor:   (serviceType) => catalog rows matching that service type +
 *                     reno + region — drives the line-item searchable dropdown.
 */
export function useServiceCatalog(renovationType, region) {
  const effectiveReno = effectiveRenoType(renovationType);

  const { data: catalog = [], isLoading } = useQuery({
    queryKey: ['servicesEntity', effectiveReno],
    queryFn: async () => {
      const [listAll, renoFiltered] = await Promise.all([
        base44.entities.Services.list(null, 10000),
        effectiveReno
          ? base44.entities.Services.filter({ renovation_type: effectiveReno })
          : Promise.resolve([]),
      ]);
      const merged = new Map();
      [...listAll, ...renoFiltered].forEach(item => merged.set(item.id, item));
      return [...merged.values()].map(item => ({
        id: item.id,
        service_type: item.title,
        line_item: item.line_item,
        renovation_type: item.renovation_type,
        region: item.region,
        service_number: item.service_number,
        unit_price: item.unit_price || 0,
        description: item.description || '',
      }));
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    placeholderData: (prev) => prev,
  });

  const matchReno = (c) =>
    !c.renovation_type || c.renovation_type === 'All' || !effectiveReno || c.renovation_type === effectiveReno;
  // Quebec has no dedicated service catalog — fall back to the Ontario catalog
  // so Quebec quotes see every Ontario service for the selected renovation type.
  const isQuebecRegion = (r) => {
    if (!r) return false;
    const k = r.trim().toLowerCase();
    return ['quebec', 'québec', 'qc', 'montreal', 'montréal', 'quebec city', 'québec city'].includes(k);
  };
  const matchRegion = (c) =>
    regionMatches(c.region, region) ||
    (isQuebecRegion(region) && regionMatches(c.region, 'Ontario'));

  const filteredTypes = catalog
    .filter(c => matchReno(c) && matchRegion(c) && c.service_type)
    .map(c => c.service_type);
  const allTypes = catalog
    .filter(c => matchRegion(c) && c.service_type)
    .map(c => c.service_type);
  const baseTypes = filteredTypes.length > 0 ? filteredTypes : allTypes;
  const serviceTypes = [...new Set([...baseTypes, 'Custom'])].sort((a, b) => {
    const aIdx = CONSTRUCTION_ORDER.indexOf(a);
    const bIdx = CONSTRUCTION_ORDER.indexOf(b);
    return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
  });

  const lineItemsFor = (serviceType) =>
    catalog.filter(c =>
      c.service_type === serviceType && matchReno(c) && matchRegion(c) && c.line_item
    );

  return { catalog, serviceTypes, lineItemsFor, isLoading };
}