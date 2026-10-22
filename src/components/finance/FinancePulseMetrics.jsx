import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { DollarSign, AlertTriangle, PenLine, ShieldAlert } from 'lucide-react';
import { Card } from '@/components/ui/card';
import DateRangeFilter, { getDateBounds } from '@/components/shared/DateRangeFilter';
import KpiScopeBar from '@/components/kpi/KpiScopeBar';
import { useKpiSoldQuotes } from '@/lib/useKpiQuotes';
import { scopeQuotes, computeSoldKpis } from '@/lib/kpiDefinitions';
import { formatCurrency } from '@/lib/quoteUtils';

/**
 * Finance Hub pulse metrics.
 *
 * "Sold Revenue" uses the shared sold-job definition, dataset and default
 * period (MTD), so the Finance figure is the same number the home dashboard and
 * the Manager Overview show for the same range — it used to read
 * status 'Sold' only, with its own cap, and disagree.
 *
 * The three counters under it are operational queues, not period metrics, so
 * they stay all-time: a job sold in March without a signed contract must still
 * appear. Each card says so in its own caption.
 */
export default function FinancePulseMetrics() {
  const navigate = useNavigate();
  const [dateRange, setDateRange] = useState('mtd');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const { start, end } = getDateBounds(dateRange, startDate, endDate);

  const { soldQuotes: allSold } = useKpiSoldQuotes();
  const { jobsSold, revenue } = computeSoldKpis(scopeQuotes(allSold, { start, end }));

  const unsignedSold = allSold.filter(q => !q.signed_contract_url && !q.customer_signature).length;

  const { data: restrictedInstallers = [] } = useQuery({
    queryKey: ['finance-pulse-restricted'],
    queryFn: () => base44.entities.Installer.filter({ is_restricted: true }),
  });

  const { data: expiredCredentials = [] } = useQuery({
    queryKey: ['finance-pulse-expired-creds'],
    queryFn: () => base44.entities.VendorCredential.filter({ status: 'Expired' }),
  });

  const atRisk = allSold.filter(q => {
    if (!q.quote_date) return false;
    const daysSince = (Date.now() - new Date(q.quote_date).getTime()) / 86400000;
    return daysSince > 60;
  }).length;
  const nonCompliant = restrictedInstallers.length + expiredCredentials.length;

  const metrics = [
    {
      label: 'Sold Revenue',
      value: formatCurrency(revenue),
      sub: `${jobsSold} sold jobs in range`,
      icon: DollarSign,
      color: 'text-emerald-600',
      bg: 'bg-emerald-50',
      path: '/payment-summary',
    },
    {
      label: 'Unsigned Contracts',
      value: unsignedSold,
      sub: 'Sold jobs missing signature · all time',
      icon: PenLine,
      color: unsignedSold > 0 ? 'text-amber-600' : 'text-teal-600',
      bg: unsignedSold > 0 ? 'bg-amber-50' : 'bg-teal-50',
      path: '/signed-contracts',
      alert: unsignedSold > 0,
    },
    {
      label: 'Overdue / At Risk',
      value: atRisk,
      sub: 'Sold jobs older than 60 days · all time',
      icon: AlertTriangle,
      color: 'text-red-600',
      bg: 'bg-red-50',
      path: '/overdue-payments',
    },
    {
      label: 'Non-Compliant Contractors',
      value: nonCompliant,
      sub: 'Restricted or expired credentials · all time',
      icon: ShieldAlert,
      color: nonCompliant > 0 ? 'text-rose-600' : 'text-slate-500',
      bg: nonCompliant > 0 ? 'bg-rose-50' : 'bg-slate-50',
      path: '/payment-holds',
      alert: nonCompliant > 0,
    },
  ];

  return (
    <div className="space-y-2 mb-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <KpiScopeBar dateRange={dateRange} startDate={startDate} endDate={endDate} note="sold revenue" />
        <DateRangeFilter
          dateRange={dateRange}
          setDateRange={setDateRange}
          startDate={startDate}
          setStartDate={setStartDate}
          endDate={endDate}
          setEndDate={setEndDate}
        />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {metrics.map((m) => (
          <Card
            key={m.label}
            onClick={() => navigate(m.path)}
            className="p-5 cursor-pointer hover:shadow-md transition-shadow group"
          >
            <div className="flex items-center justify-between mb-3">
              <div className={`w-9 h-9 rounded-lg ${m.bg} flex items-center justify-center`}>
                <m.icon className={`w-4.5 h-4.5 ${m.color}`} />
              </div>
              {m.alert && (
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
              )}
            </div>
            <div className={`text-2xl font-bold ${m.color}`}>{m.value}</div>
            <div className="text-sm font-medium text-foreground mt-0.5 group-hover:text-primary transition-colors">{m.label}</div>
            <div className="text-xs text-muted-foreground mt-0.5">{m.sub}</div>
          </Card>
        ))}
      </div>
    </div>
  );
}