import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Loader2 } from 'lucide-react';
import { CONSTRUCTION_ORDER } from '@/lib/quoteUtils';

const getDesc = (s) =>
  s.description || s.labour_description || s.plumbing_description ||
  s.electrical_description || s.hvac_description || s.line_item_name || '';

/**
 * Read-only General Labour scope of work (customer-facing scope, grouped by
 * service type, no trade split and no prices). Same grouping as the General
 * Labour scope document used in Scheduling.
 */
export default function GeneralLabourScopeView({ quote, services: providedServices }) {
  const { data: panelData, isLoading } = useQuery({
    queryKey: ['scope-panel-data', quote?.id],
    queryFn: async () => {
      const res = await base44.functions.invoke('getScopePanelData', { quoteId: quote.id });
      return res?.data;
    },
    // A caller that already holds the job's (filtered) services passes them in,
    // so no extra job read is made.
    enabled: !!quote?.id && !providedServices,
    // Shares the scope panel's cache entry, so this view reuses the job data the
    // panel just read instead of loading the whole job a second time.
    staleTime: 30_000,
  });

  const grouped = useMemo(() => {
    const services = (providedServices || panelData?.services || [])
      .filter(s => s.line_item_name && !s.is_optional && (s.category || s.service_type || s.is_custom));
    const groups = {};
    services.forEach(s => {
      const key = s.service_type || s.category || 'Custom';
      if (!groups[key]) groups[key] = [];
      groups[key].push(s);
    });
    const keys = [...new Set([...CONSTRUCTION_ORDER, ...Object.keys(groups)])].filter(k => groups[k]);
    return keys.map(k => [k, groups[k]]);
  }, [panelData, providedServices]);

  if (isLoading && !providedServices) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (grouped.length === 0 && !quote?.optional_line_items) {
    return <p className="text-sm text-muted-foreground text-center py-8">No scope of work items found for this job.</p>;
  }

  return (
    <div className="space-y-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">General Labour Scope</p>
      {grouped.map(([type, items]) => (
        <div key={type}>
          <p className="text-sm font-bold mb-1">{type}</p>
          <ul className="list-disc pl-5 space-y-1 text-sm">
            {items.map(s => (
              <li key={s.id}>{getDesc(s)}</li>
            ))}
          </ul>
        </div>
      ))}

      {quote?.optional_line_items && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="text-xs font-semibold text-amber-800 uppercase tracking-wide mb-1">Optional Line Items</p>
          <p className="text-sm text-amber-900 whitespace-pre-wrap">{quote.optional_line_items}</p>
        </div>
      )}

      {quote?.after_sold_notes && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3">
          <p className="text-xs font-semibold text-blue-800 uppercase tracking-wide mb-1">After-Sold Notes (scope changes)</p>
          <p className="text-sm text-blue-900 whitespace-pre-wrap">{quote.after_sold_notes}</p>
        </div>
      )}
    </div>
  );
}