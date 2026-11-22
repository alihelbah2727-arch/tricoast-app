import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { applyOriginalTradePricing, isAfsAddOnQuote } from '@/lib/afsTradePricing';

/**
 * Service lines to use in trade scope documents.
 *
 * On an AFS add-on the lines are priced from the parent quote's service lines so
 * each trade is credited at the original job's trade price rather than at the
 * AFS change-order line. Every other quote passes straight through, with no
 * extra read.
 */
export default function useAfsPricedServices(quote, services) {
  const parentQuoteId = isAfsAddOnQuote(quote) ? quote.parent_quote_id : null;

  const { data: parentServices = [] } = useQuery({
    queryKey: ['afs-parent-service-lines', parentQuoteId],
    queryFn: () => base44.entities.ServiceLineItem.filter({ quote_id: parentQuoteId }),
    enabled: !!parentQuoteId,
    staleTime: 60000,
  });

  return useMemo(
    () => (parentQuoteId ? applyOriginalTradePricing(services, parentServices) : services),
    [parentQuoteId, services, parentServices]
  );
}