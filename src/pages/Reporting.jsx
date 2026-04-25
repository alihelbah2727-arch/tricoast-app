import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { formatCurrency } from '@/lib/quoteUtils';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';
import { TrendingUp, DollarSign, FileText, Users, AlertTriangle } from 'lucide-react';
import ReportingKPICard from '@/components/reporting/ReportingKPICard';
import ReportingTable from '@/components/reporting/ReportingTable';

const STATUS_COLORS = {
  'Draft': '#94a3b8',
  'In-progress': '#f59e0b',
  'Sent': '#3b82f6',
  'Sold': '#10b981',
  'Sold Paid in Full': '#8b5cf6',
};

export default function Reporting() {
  const { user } = useAuth();

  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['allQuotes'],
    queryFn: () => base44.entities.Quote.list('-created_date', 500),
    enabled: user?.role === 'admin',
  });

  const { data: reports = [], isLoading: loadingReports } = useQuery({
    queryKey: ['allReports'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 500),
    enabled: user?.role === 'admin',
  });

  const reportMap = useMemo(() => {
    const map = {};
    reports.forEach(r => { map[r.quote_id] = r; });
    return map;
  }, [reports]);

  const soldQuotes = useMemo(() => quotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full'), [quotes]);

  const kpis = useMemo(() => {
    const totalRevenue = soldQuotes.reduce((sum, q) => sum + (q.total || 0), 0);
    const totalCommission = soldQuotes.reduce((sum, q) => sum + (q.commission_amount || 0), 0);

    const profitData = soldQuotes.map(q => {
      const r = reportMap[q.id] || {};
      const labour = r.labour_cost || 0;
      const plumbing = r.plumbing_cost || 0;
      const electrical = r.electrical_cost || 0;
      const material = q.material_total || 0;
      const totalCosts = labour + plumbing + electrical + material;
      const hdFee = (q.total || 0) * 0.131;
      return (q.total || 0) - totalCosts - hdFee;
    });

    const totalProfit = profitData.reduce((sum, p) => sum + p, 0);
    const avgProfitPct = soldQuotes.length > 0 && totalRevenue > 0
      ? ((totalProfit / totalRevenue) * 100).toFixed(1)
      : '0.0';

    return { totalRevenue, totalCommission, totalProfit, avgProfitPct, soldCount: soldQuotes.length, totalQuotes: quotes.length };
  }, [soldQuotes, reportMap, quotes]);

  const statusBreakdown = useMemo(() => {
    const counts = {};
    quotes.forEach(q => { counts[q.status] = (counts[q.status] || 0) + 1; });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [quotes]);

  const repPerformance = useMemo(() => {
    const map = {};
    soldQuotes.forEach(q => {
      const rep = q.sales_rep_name || 'Unknown';
      if (!map[rep]) map[rep] = { rep, revenue: 0, commission: 0, count: 0 };
      map[rep].revenue += q.total || 0;
      map[rep].commission += q.commission_amount || 0;
      map[rep].count += 1;
    });
    return Object.values(map).sort((a, b) => b.revenue - a.revenue).slice(0, 10);
  }, [soldQuotes]);

  const renoBreakdown = useMemo(() => {
    const map = {};
    soldQuotes.forEach(q => {
      const type = q.renovation_type || 'Other';
      if (!map[type]) map[type] = { type, revenue: 0, count: 0 };
      map[type].revenue += q.total || 0;
      map[type].count += 1;
    });
    return Object.values(map).sort((a, b) => b.revenue - a.revenue);
  }, [soldQuotes]);

  const combinedRows = useMemo(() => {
    return soldQuotes.map(q => {
      const r = reportMap[q.id] || {};
      const labour = r.labour_cost || 0;
      const plumbing = r.plumbing_cost || 0;
      const electrical = r.electrical_cost || 0;
      const material = q.material_total || 0;
      const totalCosts = labour + plumbing + electrical + material;
      const hdFee = (q.total || 0) * 0.131;
      const profit = (q.total || 0) - totalCosts - hdFee;
      const profitPct = q.total > 0 ? ((profit / q.total) * 100).toFixed(1) : '0.0';
      return { ...q, labour, plumbing, electrical, material, totalCosts, hdFee, profit, profitPct };
    });
  }, [soldQuotes, reportMap]);

  if (user?.role !== 'admin') {
    return (
      <div className="flex flex-col items-center justify-center py-32 gap-4">
        <AlertTriangle className="w-12 h-12 text-muted-foreground" />
        <h2 className="text-lg font-semibold">Admin Access Required</h2>
        <p className="text-muted-foreground text-sm">This page is only accessible to admin users.</p>
      </div>
    );
  }

  if (loadingQuotes || loadingReports) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Reporting Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-1">Sales performance and profitability overview</p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <ReportingKPICard title="Total Revenue (Sold)" value={formatCurrency(kpis.totalRevenue)} icon={DollarSign} color="text-emerald-600" />
        <ReportingKPICard title="Total Profit" value={formatCurrency(kpis.totalProfit)} icon={TrendingUp} color="text-blue-600" sub={`${kpis.avgProfitPct}% avg margin`} />
        <ReportingKPICard title="Commission Paid" value={formatCurrency(kpis.totalCommission)} icon={Users} color="text-purple-600" />
        <ReportingKPICard title="Quotes" value={`${kpis.soldCount} sold / ${kpis.totalQuotes} total`} icon={FileText} color="text-primary" />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Status Breakdown Pie */}
        <Card className="p-6">
          <h3 className="text-sm font-semibold mb-4">Quotes by Status</h3>
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <Pie data={statusBreakdown} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label={({ name, value }) => `${name}: ${value}`}>
                {statusBreakdown.map((entry, idx) => (
                  <Cell key={idx} fill={STATUS_COLORS[entry.name] || '#94a3b8'} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </Card>

        {/* Sales Rep Performance */}
        <Card className="p-6">
          <h3 className="text-sm font-semibold mb-4">Revenue by Sales Rep</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={repPerformance} layout="vertical" margin={{ left: 8, right: 16 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis type="number" tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
              <YAxis type="category" dataKey="rep" tick={{ fontSize: 11 }} width={90} />
              <Tooltip formatter={v => formatCurrency(v)} />
              <Bar dataKey="revenue" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        {/* Renovation Type Breakdown */}
        <Card className="p-6">
          <h3 className="text-sm font-semibold mb-4">Revenue by Renovation Type</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={renoBreakdown} margin={{ left: 8, right: 16, bottom: 40 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="type" tick={{ fontSize: 10 }} angle={-25} textAnchor="end" />
              <YAxis tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
              <Tooltip formatter={v => formatCurrency(v)} />
              <Bar dataKey="revenue" fill="hsl(var(--secondary))" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        {/* Cost Breakdown Summary */}
        <Card className="p-6">
          <h3 className="text-sm font-semibold mb-4">Cost Breakdown (Sold Quotes)</h3>
          <div className="space-y-3 mt-2">
            {[
              { label: 'Labour', value: combinedRows.reduce((s, r) => s + r.labour, 0), color: 'bg-amber-400' },
              { label: 'Plumbing', value: combinedRows.reduce((s, r) => s + r.plumbing, 0), color: 'bg-blue-400' },
              { label: 'Electrical', value: combinedRows.reduce((s, r) => s + r.electrical, 0), color: 'bg-yellow-400' },
              { label: 'Materials', value: combinedRows.reduce((s, r) => s + r.material, 0), color: 'bg-slate-400' },
              { label: 'HD Fee (13.1%)', value: combinedRows.reduce((s, r) => s + r.hdFee, 0), color: 'bg-red-400' },
            ].map(item => {
              const total = combinedRows.reduce((s, r) => s + r.totalCosts + r.hdFee, 0);
              const pct = total > 0 ? ((item.value / total) * 100).toFixed(1) : '0';
              return (
                <div key={item.label}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-muted-foreground">{item.label}</span>
                    <span className="font-medium">{formatCurrency(item.value)} <span className="text-muted-foreground text-xs">({pct}%)</span></span>
                  </div>
                  <div className="h-2 bg-muted rounded-full overflow-hidden">
                    <div className={`h-full ${item.color} rounded-full`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Detailed Table */}
      <Card className="p-6">
        <h3 className="text-sm font-semibold mb-4">Sold Quotes — Detailed Profitability</h3>
        <ReportingTable rows={combinedRows} />
      </Card>
    </div>
  );
}