import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { GitCompare, TrendingUp, TrendingDown, Minus, ShieldAlert, DollarSign, FileSearch } from 'lucide-react';
import { format } from 'date-fns';

const fmt = (n) => n != null ? `$${Number(n).toLocaleString('en-CA', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}` : '—';

const VERDICT_CFG = {
  we_are_cheaper:      { label: 'We were cheaper',         color: 'bg-emerald-100 text-emerald-700', icon: TrendingUp,   dot: '#10b981' },
  competitor_cheaper:  { label: 'Competitor was cheaper',  color: 'bg-red-100 text-red-700',         icon: TrendingDown, dot: '#ef4444' },
  similar:             { label: 'Similar pricing',          color: 'bg-slate-100 text-slate-600',     icon: Minus,        dot: '#94a3b8' },
  unknown:             { label: 'Unknown',                  color: 'bg-muted text-muted-foreground',  icon: Minus,        dot: '#94a3b8' },
};

export default function QuoteComparisonAnalytics() {
  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['quote-comparison-logs'],
    queryFn: () => base44.entities.QuoteComparisonLog.list('-created_date', 200),
  });

  const stats = useMemo(() => {
    if (!logs.length) return null;
    const verdictCounts = { we_are_cheaper: 0, competitor_cheaper: 0, similar: 0, unknown: 0 };
    let totalGaps = 0;
    let totalHiddenCosts = 0;
    let permitsExcluded = 0;
    const gapTitleMap = {};
    const renoTypeCounts = {};

    logs.forEach(l => {
      verdictCounts[l.overall_verdict || 'unknown'] = (verdictCounts[l.overall_verdict || 'unknown'] || 0) + 1;
      totalGaps += l.gap_count || 0;
      totalHiddenCosts += l.hidden_cost_count || 0;
      if (l.permits_included === false) permitsExcluded++;
      (l.gap_titles || []).forEach(t => { gapTitleMap[t] = (gapTitleMap[t] || 0) + 1; });
      if (l.renovation_type) renoTypeCounts[l.renovation_type] = (renoTypeCounts[l.renovation_type] || 0) + 1;
    });

    const topGaps = Object.entries(gapTitleMap).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const byRenovationType = Object.entries(renoTypeCounts).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);

    return { verdictCounts, totalGaps, totalHiddenCosts, permitsExcluded, topGaps, byRenovationType };
  }, [logs]);

  if (isLoading) return <div className="flex justify-center py-16"><div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>;

  if (!logs.length) return (
    <Card className="p-12 text-center">
      <FileSearch className="w-10 h-10 text-muted-foreground/40 mx-auto mb-3" />
      <p className="text-muted-foreground font-medium">No comparison data yet</p>
      <p className="text-sm text-muted-foreground/70 mt-1">Data will appear here when customers use the "Got Another Quote" tool.</p>
    </Card>
  );

  return (
    <div className="space-y-6">
      {/* KPI row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground font-semibold uppercase mb-1">Total Comparisons</p>
          <p className="text-3xl font-bold text-foreground">{logs.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground font-semibold uppercase mb-1">We Were Cheaper</p>
          <p className="text-3xl font-bold text-emerald-600">{stats.verdictCounts.we_are_cheaper}</p>
          <p className="text-xs text-muted-foreground mt-0.5">{Math.round((stats.verdictCounts.we_are_cheaper / logs.length) * 100)}% of comparisons</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground font-semibold uppercase mb-1">Avg Gaps Found</p>
          <p className="text-3xl font-bold text-amber-600">{(stats.totalGaps / logs.length).toFixed(1)}</p>
          <p className="text-xs text-muted-foreground mt-0.5">per comparison</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground font-semibold uppercase mb-1">Permits Excluded</p>
          <p className="text-3xl font-bold text-red-600">{stats.permitsExcluded}</p>
          <p className="text-xs text-muted-foreground mt-0.5">competitor quotes</p>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Verdict breakdown */}
        <Card className="p-5">
          <p className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-primary" /> Price Verdict Breakdown
          </p>
          <div className="space-y-3">
            {Object.entries(VERDICT_CFG).map(([key, cfg]) => {
              const count = stats.verdictCounts[key] || 0;
              const pct = logs.length ? Math.round((count / logs.length) * 100) : 0;
              const Icon = cfg.icon;
              return (
                <div key={key} className="flex items-center gap-3">
                  <div className={`flex items-center gap-1.5 px-2 py-1 rounded-full text-xs font-medium w-44 shrink-0 ${cfg.color}`}>
                    <Icon className="w-3 h-3" /> {cfg.label}
                  </div>
                  <div className="flex-1 bg-muted rounded-full h-2">
                    <div className="h-2 rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: cfg.dot }} />
                  </div>
                  <span className="text-sm font-semibold w-8 text-right">{count}</span>
                </div>
              );
            })}
          </div>
        </Card>

        {/* By renovation type */}
        <Card className="p-5">
          <p className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
            <GitCompare className="w-4 h-4 text-primary" /> Comparisons by Renovation Type
          </p>
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={stats.byRenovationType} layout="vertical" margin={{ left: 8, right: 16 }}>
              <XAxis type="number" tick={{ fontSize: 11 }} />
              <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={130} />
              <Tooltip formatter={(v) => [v, 'Count']} />
              <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                {stats.byRenovationType.map((_, i) => <Cell key={i} fill="hsl(var(--primary))" fillOpacity={0.8 - i * 0.08} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>
      </div>

      {/* Top gaps */}
      {stats.topGaps.length > 0 && (
        <Card className="p-5">
          <p className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-red-500" /> Most Common Competitor Gaps
          </p>
          <div className="flex flex-wrap gap-2">
            {stats.topGaps.map(([title, count]) => (
              <div key={title} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 border border-red-200 text-sm">
                <span className="text-red-700 font-medium">{title}</span>
                <Badge className="bg-red-100 text-red-700 border-red-200 text-xs">{count}×</Badge>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Recent log table */}
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b">
          <p className="text-sm font-semibold text-foreground">Recent Comparisons</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted/50">
                {['Date', 'Customer', 'Renovation Type', 'Our Total', 'Competitor Total', 'Verdict', 'Gaps'].map(h => (
                  <th key={h} className="text-left text-xs font-semibold text-muted-foreground px-4 py-2.5">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {logs.slice(0, 20).map(log => {
                const cfg = VERDICT_CFG[log.overall_verdict || 'unknown'];
                const Icon = cfg.icon;
                return (
                  <tr key={log.id} className="border-t hover:bg-muted/20 transition-colors">
                    <td className="px-4 py-3 text-muted-foreground">{log.created_date ? format(new Date(log.created_date), 'MMM d, yyyy') : '—'}</td>
                    <td className="px-4 py-3 font-medium">{log.customer_name || '—'}</td>
                    <td className="px-4 py-3 text-muted-foreground">{log.renovation_type || '—'}</td>
                    <td className="px-4 py-3 font-semibold">{fmt(log.our_total)}</td>
                    <td className="px-4 py-3 text-muted-foreground">{fmt(log.competitor_normalized_total || log.competitor_stated_total)}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded-full font-medium ${cfg.color}`}>
                        <Icon className="w-3 h-3" />{cfg.label}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {(log.gap_count || 0) > 0
                        ? <Badge className="bg-red-50 text-red-700 border-red-200">{log.gap_count} gap{log.gap_count > 1 ? 's' : ''}</Badge>
                        : <span className="text-muted-foreground">—</span>}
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