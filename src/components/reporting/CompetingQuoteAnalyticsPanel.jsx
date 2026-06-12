import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';
import { TrendingUp, TrendingDown, Minus, ShieldAlert, DollarSign, FileText, BarChart2 } from 'lucide-react';
import { format } from 'date-fns';

const VERDICT_CONFIG = {
  we_are_cheaper:    { label: 'We Were Cheaper',       color: '#10b981', icon: TrendingDown },
  competitor_cheaper:{ label: 'Competitor Was Cheaper', color: '#ef4444', icon: TrendingUp },
  similar:           { label: 'Similar Price',          color: '#f59e0b', icon: Minus },
  unknown:           { label: 'Unknown',                color: '#94a3b8', icon: Minus },
};

const fmt = (n) => n != null ? `$${Number(n).toLocaleString('en-CA', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}` : '—';

export default function CompetingQuoteAnalyticsPanel() {
  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['quote-comparison-logs'],
    queryFn: () => base44.entities.QuoteComparisonLog.list('-created_date', 200),
  });

  if (isLoading) return (
    <div className="flex justify-center py-20">
      <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
    </div>
  );

  if (logs.length === 0) return (
    <Card className="p-12 text-center">
      <BarChart2 className="w-10 h-10 text-muted-foreground/40 mx-auto mb-3" />
      <p className="text-muted-foreground font-medium">No comparison data yet</p>
      <p className="text-sm text-muted-foreground mt-1">Data will appear here once customers use the "Got Another Quote?" tool.</p>
    </Card>
  );

  // KPI calculations
  const total = logs.length;
  const weCheaper = logs.filter(l => l.overall_verdict === 'we_are_cheaper').length;
  const competitorCheaper = logs.filter(l => l.overall_verdict === 'competitor_cheaper').length;
  const permitsExcluded = logs.filter(l => l.permits_included === false).length;
  const avgGaps = (logs.reduce((s, l) => s + (l.gap_count || 0), 0) / total).toFixed(1);

  // Verdict pie data
  const verdictCounts = {};
  logs.forEach(l => {
    const v = l.overall_verdict || 'unknown';
    verdictCounts[v] = (verdictCounts[v] || 0) + 1;
  });
  const pieData = Object.entries(verdictCounts).map(([key, value]) => ({
    name: VERDICT_CONFIG[key]?.label || key,
    value,
    color: VERDICT_CONFIG[key]?.color || '#94a3b8',
  }));

  // By renovation type
  const byReno = {};
  logs.forEach(l => {
    const key = l.renovation_type || 'Unknown';
    if (!byReno[key]) byReno[key] = { total: 0, weCheaper: 0 };
    byReno[key].total++;
    if (l.overall_verdict === 'we_are_cheaper') byReno[key].weCheaper++;
  });
  const renoData = Object.entries(byReno)
    .map(([name, d]) => ({ name: name.replace(' Renovation', '').replace('Bathroom', 'Bath'), comparisons: d.total, weCheaper: d.weCheaper }))
    .sort((a, b) => b.comparisons - a.comparisons);

  // Most common gap titles
  const gapFreq = {};
  logs.forEach(l => (l.gap_titles || []).forEach(t => { gapFreq[t] = (gapFreq[t] || 0) + 1; }));
  const topGaps = Object.entries(gapFreq).sort((a, b) => b[1] - a[1]).slice(0, 5);

  const kpis = [
    { label: 'Total Comparisons', value: total, icon: FileText, color: 'text-blue-600', bg: 'bg-blue-50' },
    { label: 'We Were Cheaper', value: `${weCheaper} (${total ? Math.round(weCheaper/total*100) : 0}%)`, icon: TrendingDown, color: 'text-emerald-600', bg: 'bg-emerald-50' },
    { label: 'Competitor Cheaper', value: `${competitorCheaper} (${total ? Math.round(competitorCheaper/total*100) : 0}%)`, icon: TrendingUp, color: 'text-red-600', bg: 'bg-red-50' },
    { label: 'Avg Gaps Identified', value: avgGaps, icon: ShieldAlert, color: 'text-amber-600', bg: 'bg-amber-50' },
    { label: 'Permits Excluded by Competitor', value: permitsExcluded, icon: DollarSign, color: 'text-purple-600', bg: 'bg-purple-50' },
  ];

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {kpis.map(({ label, value, icon: Icon, color, bg }) => (
          <Card key={label} className="p-4">
            <div className={`w-8 h-8 rounded-lg ${bg} flex items-center justify-center mb-2`}>
              <Icon className={`w-4 h-4 ${color}`} />
            </div>
            <p className="text-xl font-bold text-foreground">{value}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Verdict Breakdown Pie */}
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-foreground mb-4">Price Verdict Breakdown</h3>
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label={({ name, percent }) => `${name} ${(percent*100).toFixed(0)}%`} labelLine={false}>
                {pieData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
              </Pie>
              <Tooltip formatter={(v) => `${v} comparisons`} />
            </PieChart>
          </ResponsiveContainer>
        </Card>

        {/* By Renovation Type */}
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-foreground mb-4">Comparisons by Renovation Type</h3>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={renoData} layout="vertical" margin={{ left: 10 }}>
              <XAxis type="number" tick={{ fontSize: 11 }} />
              <YAxis type="category" dataKey="name" width={100} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="comparisons" fill="hsl(var(--secondary))" name="Total" radius={[0,3,3,0]} />
              <Bar dataKey="weCheaper" fill="#10b981" name="We Were Cheaper" radius={[0,3,3,0]} />
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      {/* Most Common Gaps */}
      {topGaps.length > 0 && (
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-500" /> Most Common Gaps in Competitor Quotes
          </h3>
          <div className="space-y-2">
            {topGaps.map(([title, count]) => (
              <div key={title} className="flex items-center gap-3">
                <div className="flex-1 text-sm text-foreground">{title}</div>
                <div className="w-48 bg-muted rounded-full h-2 overflow-hidden">
                  <div className="h-2 bg-amber-400 rounded-full" style={{ width: `${(count / total) * 100}%` }} />
                </div>
                <span className="text-xs text-muted-foreground w-16 text-right">{count}x ({Math.round(count/total*100)}%)</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Recent Log Table */}
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b">
          <h3 className="text-sm font-semibold text-foreground">Recent Comparisons</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/40">
                {['Date', 'Customer', 'Renovation Type', 'Our Total', 'Competitor Total', 'Verdict', 'Gaps', 'Permits'].map(h => (
                  <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold text-muted-foreground">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {logs.slice(0, 20).map((log) => {
                const vc = VERDICT_CONFIG[log.overall_verdict] || VERDICT_CONFIG.unknown;
                const Icon = vc.icon;
                return (
                  <tr key={log.id} className="border-b last:border-0 hover:bg-muted/20 transition-colors">
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">{log.created_date ? format(new Date(log.created_date), 'MMM d, yyyy') : '—'}</td>
                    <td className="px-4 py-2.5 font-medium">{log.customer_name || '—'}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{log.renovation_type || '—'}</td>
                    <td className="px-4 py-2.5 font-medium">{fmt(log.our_total)}</td>
                    <td className="px-4 py-2.5">{fmt(log.competitor_normalized_total || log.competitor_stated_total)}</td>
                    <td className="px-4 py-2.5">
                      <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-full" style={{ background: vc.color + '18', color: vc.color }}>
                        <Icon className="w-3 h-3" />{vc.label}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {log.gap_count > 0 ? <Badge className="bg-amber-50 text-amber-700 border-amber-200 text-xs">{log.gap_count}</Badge> : <span className="text-muted-foreground">0</span>}
                    </td>
                    <td className="px-4 py-2.5 text-xs">
                      {log.permits_included === false ? <span className="text-red-600 font-medium">Excluded</span> : log.permits_included === true ? <span className="text-emerald-600 font-medium">Included</span> : <span className="text-muted-foreground">Unknown</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}