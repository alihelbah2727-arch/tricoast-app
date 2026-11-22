import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

// Contractors chosen on a job's trade scope cards. The scope panel writes the
// assignment onto each trade's line items (assigned_contractor_name), not onto
// the quote's trade_contractors map, so the job view has to read them there.
// Returns rows of { trade, name } for every line item that has a contractor.
export default function useScopeCardContractors(quoteId) {
  const { data = [] } = useQuery({
    queryKey: ['scope-card-contractors', quoteId],
    queryFn: async () => {
      const [services, scopeItems] = await Promise.all([
        base44.entities.ServiceLineItem.filter({ quote_id: quoteId }),
        base44.entities.ScopeLineItem.filter({ quote_id: quoteId }).catch(() => []),
      ]);
      return [
        ...(services || []).map(s => ({ trade: s.assigned_contractor_trade, name: s.assigned_contractor_name })),
        ...(scopeItems || []).map(s => ({ trade: s.trade, name: s.assigned_contractor_name })),
      ].filter(r => r.name && r.name.trim());
    },
    enabled: !!quoteId,
    staleTime: 30 * 1000,
  });
  return data;
}