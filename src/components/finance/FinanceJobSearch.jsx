import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import SoldJobsProgress from '@/components/dashboard/SoldJobsProgress';
import FinanceArchivedJobs from '@/components/finance/FinanceArchivedJobs';
import { foldAfsAddOnsIntoParents, dedupeById } from '@/lib/kpiDefinitions';

/**
 * Finance Job Search — mirrors the Dashboard's "Job Search" section exactly,
 * reusing SoldJobsProgress with the same data set so finance users get the full
 * progress bars, timeline, filters, VOC actions, and detail drawer.
 */
export default function FinanceJobSearch() {
  const { data: soldQuotes = [] } = useQuery({
    queryKey: ['finance-job-search-sold-quotes'],
    queryFn: async () => {
      const rows = await base44.entities.Quote.filter(
        { status: { $in: ['Sold', 'Sold Paid in Full'] }, is_active: true },
        '-quote_date',
        500
      );
      // A sold AFS change order is a change on its parent job, never a job of its
      // own: it is folded into the parent (which carries its amounts) instead of
      // being listed and counted separately.
      return foldAfsAddOnsIntoParents(dedupeById(rows));
    },
    staleTime: 120000,
  });

  const { data: quoteReports = [] } = useQuery({
    queryKey: ['finance-job-search-quote-reports'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 1000),
    staleTime: 120000,
  });

  const { data: materialOrders = [] } = useQuery({
    queryKey: ['finance-job-search-material-orders'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 500),
    staleTime: 120000,
  });

  const { data: onlineMaterialItems = [] } = useQuery({
    queryKey: ['finance-job-search-online-items'],
    queryFn: () =>
      base44.entities.MaterialLineItem.filter(
        { source: 'Online', eta: { $exists: true } },
        '-created_date',
        2000
      ),
    staleTime: 120000,
  });

  const materialsArrivedByQuote = useMemo(() => {
    const map = {};
    materialOrders.forEach(mo => {
      if (mo.quote_id && mo.materials_arrived_date) {
        map[mo.quote_id] = mo.materials_arrived_date;
      }
    });
    return map;
  }, [materialOrders]);

  const onlineOrderDateByQuote = useMemo(() => {
    const map = {};
    onlineMaterialItems.forEach(item => {
      if (!item.quote_id || !item.eta) return;
      if (!map[item.quote_id] || item.eta < map[item.quote_id]) {
        map[item.quote_id] = item.eta;
      }
    });
    return map;
  }, [onlineMaterialItems]);

  const leadIds = useMemo(
    () => [...new Set(soldQuotes.map(q => q.lead_id).filter(Boolean))],
    [soldQuotes]
  );

  const { data: leads = [] } = useQuery({
    queryKey: ['finance-job-search-leads', leadIds.join(',')],
    queryFn: () => base44.entities.Lead.filter({ id: { $in: leadIds } }, '-created_date', 500),
    enabled: leadIds.length > 0,
    staleTime: 300000,
  });

  const leadCreatedDateByQuote = useMemo(() => {
    const map = {};
    leads.forEach(l => {
      if (l.id) map[l.id] = l.date_lead_captured || l.created_date || null;
    });
    return map;
  }, [leads]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Job Search</h2>
      </div>
      <SoldJobsProgress
        soldQuotes={soldQuotes}
        quoteReports={quoteReports}
        onlineOrderDateByQuote={onlineOrderDateByQuote}
        materialsArrivedByQuote={materialsArrivedByQuote}
        leadCreatedDateByQuote={leadCreatedDateByQuote}
      />
      <FinanceArchivedJobs soldQuotes={soldQuotes} quoteReports={quoteReports} />
    </div>
  );
}