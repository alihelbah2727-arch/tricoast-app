import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/lib/quoteUtils';
import { ChevronDown, Wallet, Briefcase } from 'lucide-react';
import OpenPipelineDrilldown from '@/components/shared/OpenPipelineDrilldown';

const EMPTY_FILTERS = {
  dateFrom: '',
  dateTo: '',
  salesRep: 'all',
  store: 'all',
  renovationType: 'all',
};

/**
 * Open Pipeline — one shared surface for the Sales Dashboard and the Central
 * Reporting Centre. Both numbers come from the single getOpenPipeline endpoint
 * (one central rule set), and clicking either opens the contributing quotes
 * inline, filterable by rep, creation date, store and renovation type.
 */
export default function OpenPipelinePanel({ className = '', title = 'Open Pipeline' }) {
  const [open, setOpen] = useState(false);
  const [filters, setFilters] = useState(EMPTY_FILTERS);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['open-pipeline', filters.dateFrom, filters.dateTo, filters.salesRep, filters.store, filters.renovationType],
    queryFn: async () => {
      const res = await base44.functions.invoke('getOpenPipeline', {
        date_from: filters.dateFrom || null,
        date_to: filters.dateTo || null,
        sales_rep_email: filters.salesRep,
        store_number: filters.store,
        renovation_type: filters.renovationType,
      });
      if (res.data?.error) throw new Error(res.data.error);
      return res.data;
    },
    staleTime: 60 * 1000,
  });

  const value = data?.value || 0;
  const count = data?.count || 0;
  const scopedToRep = data?.scope === 'own';

  return (
    <Card className={`p-4 md:p-5 ${className}`}>
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 min-w-0">
          <Wallet className="w-4 h-4 text-primary shrink-0" />
          <h3 className="text-sm font-semibold truncate">{title}</h3>
          {scopedToRep && <span className="text-[11px] text-muted-foreground whitespace-nowrap">· my opportunities</span>}
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="gap-1 px-2 text-xs text-primary hover:text-primary shrink-0"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? 'Hide quotes' : 'View quotes'}
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-xl border bg-muted/20 p-3 text-left transition-colors hover:border-primary/40"
        >
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Open Pipeline Value</p>
          <p className="text-2xl font-bold tabular-nums text-primary mt-1">
            {isLoading || isError ? '—' : formatCurrency(value)}
          </p>
        </button>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-xl border bg-muted/20 p-3 text-left transition-colors hover:border-primary/40"
        >
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground flex items-center gap-1">
            <Briefcase className="w-3 h-3" /> Open Opportunities
          </p>
          <p className="text-2xl font-bold tabular-nums mt-1">{isLoading || isError ? '—' : count}</p>
        </button>
      </div>

      <p className="text-[11px] text-muted-foreground mt-2">
        Active quotes with a value (New, Sent, follow-up / negotiation). Sold, cancelled and archived jobs are excluded; AFS add-ons count with their parent job.
      </p>

      {isError && <p className="text-xs text-destructive mt-2">Could not load the open pipeline.</p>}

      {open && (
        <OpenPipelineDrilldown
          quotes={data?.quotes || []}
          filters={filters}
          onChange={setFilters}
          options={data?.filters?.options || {}}
          loading={isLoading}
        />
      )}
    </Card>
  );
}