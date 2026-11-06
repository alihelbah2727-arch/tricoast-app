import React, { useMemo } from 'react';
import { DollarSign, TrendingUp, FileText, CheckCircle2 } from 'lucide-react';
import ReportingKPICard from '@/components/reporting/ReportingKPICard';
import { useKpiSoldQuotes } from '@/lib/useKpiQuotes';
import { scopeQuotes, computeSoldKpis } from '@/lib/kpiDefinitions';
import { formatCurrency } from '@/lib/quoteUtils';

/**
 * Company-wide KPI strip.
 *
 * Reads the one shared sold-job dataset through the one shared scope filter, so
 * these figures match every other dashboard for the same date range — nothing
 * is recalculated here.
 */
export default function ReportingKpiStrip({ scope }) {
  const { soldQuotes, isLoading } = useKpiSoldQuotes();

  const { kpis, paidInFull } = useMemo(() => {
    const scoped = scopeQuotes(soldQuotes, scope);
    return {
      kpis: computeSoldKpis(scoped),
      paidInFull: scoped.filter(q => q.status === 'Sold Paid in Full').length,
    };
  }, [soldQuotes, scope]);

  if (isLoading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="h-[92px] rounded-xl border bg-card animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      <ReportingKPICard title="Jobs Sold" value={kpis.jobsSold.toLocaleString()} icon={FileText} color="text-foreground" sub="Change orders folded into their job" />
      <ReportingKPICard title="Sold Revenue" value={formatCurrency(kpis.revenue)} icon={DollarSign} color="text-emerald-600" sub="Pre-tax, as signed" />
      <ReportingKPICard title="Average Deal" value={formatCurrency(kpis.avgDeal)} icon={TrendingUp} color="text-blue-600" sub="Sold revenue ÷ jobs sold" />
      <ReportingKPICard title="Paid in Full" value={paidInFull.toLocaleString()} icon={CheckCircle2} color="text-purple-600" sub="Fully collected sold jobs" />
    </div>
  );
}