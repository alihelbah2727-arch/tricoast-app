import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchCompleteRecords } from '@/lib/kpiFetch';
import QuoteLineItemsSectioned from '@/components/sales/QuoteLineItemsSectioned';

/**
 * Full-detail service and material lines for the quote shown in the lead panel,
 * plus the notes the customer sees on the quote and contract.
 */
export default function LeadQuoteLineSummary({ quote }) {
  const {
    data: services = [],
    isLoading: servicesLoading,
    isError: servicesError,
    refetch: refetchServices,
  } = useQuery({
    queryKey: ['leadQuotePanelServices', quote.id],
    queryFn: () => fetchCompleteRecords('ServiceLineItem', { quote_id: quote.id }, { sort: 'sort_order' }),
    enabled: !!quote.id,
    staleTime: 60000,
  });

  const {
    data: materials = [],
    isLoading: materialsLoading,
    isError: materialsError,
    refetch: refetchMaterials,
  } = useQuery({
    queryKey: ['leadQuotePanelMaterials', quote.id],
    queryFn: () => fetchCompleteRecords('MaterialLineItem', { quote_id: quote.id }),
    enabled: !!quote.id,
    staleTime: 60000,
  });

  const hasNotes = !!(quote.notes || quote.after_sold_notes);

  return (
    <div className="space-y-4">
      <QuoteLineItemsSectioned
        quote={quote}
        services={services}
        materials={materials}
        loading={servicesLoading || materialsLoading}
        error={servicesError || materialsError}
        onRetry={() => { refetchServices(); refetchMaterials(); }}
      />

      {hasNotes && (
        <div className="space-y-2 border-t pt-3">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Customer notes</p>
          {quote.notes && (
            <p className="text-xs whitespace-pre-wrap text-foreground">{quote.notes}</p>
          )}
          {quote.after_sold_notes && (
            <div>
              <p className="text-[10px] font-semibold text-muted-foreground">After sold notes</p>
              <p className="text-xs whitespace-pre-wrap text-foreground">{quote.after_sold_notes}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}