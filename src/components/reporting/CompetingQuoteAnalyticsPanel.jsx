import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, LineChart, Line, CartesianGrid, Legend,
  ReferenceLine, ScatterChart, Scatter, ZAxis,
} from 'recharts';
import {
  TrendingUp, TrendingDown, Minus, ShieldAlert, DollarSign,
  FileText, BarChart2, AlertTriangle, CheckCircle, Percent,
  Calendar,
} from 'lucide-react';
import { format, subMonths, startOfMonth } from 'date-fns';
import { exportToExcel } from '@/lib/exportExcel';
import ExcelExportButton from './ExcelExportButton';

const VERDICT_CONFIG = {
  we_are_cheaper:     { label: 'We Were Cheaper',        color: '#10b981', icon: TrendingDown },
  competitor_cheaper: { label: 'Competitor Was Cheaper',  color: '#ef4444', icon: TrendingUp  },
  similar:            { label: 'Similar Price',           color: '#f59e0b', icon: Minus        },
  unknown:            { label: 'Unknown',                 color: '#94a3b8', icon: Minus        },
};

const RENO_SHORT = (s) => (s || 'Unknown').replace(' Renovation', '').replace('Bathroom', 'Bath').replace('Basement Bath New Build', 'Bsmt Bath');

const fmt = (n) => n != null ? `$${Number(n).toLocaleString('en-CA', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}` : '—';
const fmtDiff = (n) => {
  if (n == null) return '—';
  const sign = n >= 0 ? '+' : '';
  return `${sign}$${Math.abs(Math.round(n)).toLocaleString('en-CA')}`;
};

// Custom tooltip for price difference chart
const PriceDiffTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  const val = payload[0]?.value;
  const color = val >= 0 ? '#10b981' : '#ef4444';
  return (
    <div className="bg-white border border-border rounded-lg shadow-lg px-3 py-2 text-xs">
      <p className="font-semibold text-foreground mb-1">{label}</p>
      <p style={{ color }}>
        {val >= 0 ? 'We are cheaper by ' : 'Competitor cheaper by '}
        <strong>{fmt(Math.abs(val))}</strong>
      </p>
    </div>
  );
};

export default function CompetingQuoteAnalyticsPanel() {
  const [filterReno, setFilterReno] = useState('all');
  const [filterVerdict, setFilterVerdict] = useState('all');

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['quote-comparison-logs'],
    queryFn: () => base44.entities.QuoteComparisonLog.list('-created_date', 500),
  });

  const renoTypes = useMemo(() => ['all', ...[...new Set(logs.map(l => l.renovation_type).filter(Boolean))].sort()], [logs]);

  const filteredLogs = useMemo(() => {
    return logs.filter(l => {
      if (filterReno !== 'all' && l.renovation_type !== filterReno) return false;
      if (filterVerdict !== 'all' && l.overall_verdict !== filterVerdict) return false;
      return true;
    });
  }, [logs, filterReno, filterVerdict]);

  // ── Derived analytics ────────────────────────────────────────────────────
  const analytics = useMemo(() => {
    const total = filteredLogs.length;
    if (total === 0) return null;

    const weCheaper       = filteredLogs.filter(l => l.overall_verdict === 'we_are_cheaper').length;
    const compCheaper     = filteredLogs.filter(l => l.overall_verdict === 'competitor_cheaper').length;
    const similar         = filteredLogs.filter(l => l.overall_verdict === 'similar').length;
    const permitsExcluded = filteredLogs.filter(l => l.permits_included === false).length;
    const avgGaps         = (filteredLogs.reduce((s, l) => s + (l.gap_count || 0), 0) / total);
    const avgHidden       = (filteredLogs.reduce((s, l) => s + (l.hidden_cost_count || 0), 0) / total);

    // Average price difference (positive = we are cheaper)
    const withDiff = filteredLogs.filter(l =>
      l.our_total != null && (l.competitor_normalized_total || l.competitor_stated_total) != null
    );
    const avgPriceDiff = withDiff.length > 0
      ? withDiff.reduce((s, l) => s + ((l.competitor_normalized_total || l.competitor_stated_total) - l.our_total), 0) / withDiff.length
      : null;

    // Price diff by renovation type
    const renoMap = {};
    filteredLogs.forEach(l => {
      const key = RENO_SHORT(l.renovation_type);
      if (!renoMap[key]) renoMap[key] = { name: key, total: 0, withDiff: 0, diffSum: 0, weCheaper: 0 };
      renoMap[key].total++;
      if (l.overall_verdict === 'we_are_cheaper') renoMap[key].weCheaper++;
      const comp = l.competitor_normalized_total || l.competitor_stated_total;
      if (l.our_total != null && comp != null) {
        renoMap[key].withDiff++;
        renoMap[key].diffSum += comp - l.our_total;
      }
    });
    const renoPriceData = Object.values(renoMap)
      .map(r => ({
        ...r,
        avgDiff: r.withDiff > 0 ? Math.round(r.diffSum / r.withDiff) : null,
        winRate: r.total > 0 ? Math.round((r.weCheaper / r.total) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);

    // Monthly trend (last 6 months)
    const now = new Date();
    const months = Array.from({ length: 6 }, (_, i) => {
      const d = subMonths(startOfMonth(now), 5 - i);
      return { key: format(d, 'yyyy-MM'), label: format(d, 'MMM'), total: 0, weCheaper: 0, compCheaper: 0, diffSum: 0, diffCount: 0 };
    });
    filteredLogs.forEach(l => {
      if (!l.created_date) return;
      const mKey = format(new Date(l.created_date), 'yyyy-MM');
      const m = months.find(m => m.key === mKey);
      if (!m) return;
      m.total++;
      if (l.overall_verdict === 'we_are_cheaper') m.weCheaper++;
      if (l.overall_verdict === 'competitor_cheaper') m.compCheaper++;
      const comp = l.competitor_normalized_total || l.competitor_stated_total;
      if (l.our_total != null && comp != null) {
        m.diffSum += comp - l.our_total;
        m.diffCount++;
      }
    });
    const monthlyTrend = months.map(m => ({
      ...m,
      avgDiff: m.diffCount > 0 ? Math.round(m.diffSum / m.diffCount) : null,
    }));

    // Verdict pie
    const verdictCounts = {};
    filteredLogs.forEach(l => { const v = l.overall_verdict || 'unknown'; verdictCounts[v] = (verdictCounts[v] || 0) + 1; });
    const pieData = Object.entries(verdictCounts).map(([key, value]) => ({
      name: VERDICT_CONFIG[key]?.label || key, value, color: VERDICT_CONFIG[key]?.color || '#94a3b8',
    }));

    // Top gap titles
    const gapFreq = {};
    filteredLogs.forEach(l => (l.gap_titles || []).forEach(t => { gapFreq[t] = (gapFreq[t] || 0) + 1; }));
    const topGaps = Object.entries(gapFreq).sort((a, b) => b[1] - a[1]).slice(0, 8);

    // Top competitors by frequency
    const compFreq = {};
    filteredLogs.forEach(l => {
      if (!l.competitor_name) return;
      const key = l.competitor_name.trim();
      if (!compFreq[key]) compFreq[key] = { name: key, total: 0, cheaper: 0 };
      compFreq[key].total++;
      if (l.overall_verdict === 'competitor_cheaper') compFreq[key].cheaper++;
    });
    const topCompetitors = Object.values(compFreq).sort((a, b) => b.total - a.total).slice(0, 8).map(c => ({
      ...c,
      winRate: Math.round(((c.total - c.cheaper) / c.total) * 100),
    }));

    // Cost-cutting areas: permits, warranty, hidden costs aggregate
    const costCuttingAreas = [
      { label: 'Permits Not Included', count: permitsExcluded, pct: Math.round((permitsExcluded / total) * 100), color: '#ef4444', bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200', icon: AlertTriangle },
      { label: 'Avg Gaps Per Quote', count: avgGaps.toFixed(1), pct: null, color: '#f59e0b', bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200', icon: ShieldAlert },
      { label: 'Avg Hidden Costs Found', count: avgHidden.toFixed(1), pct: null, color: '#8b5cf6', bg: 'bg-purple-50', text: 'text-purple-700', border: 'border-purple-200', icon: DollarSign },
      { label: 'Competitor Had Warranty', count: filteredLogs.filter(l => l.warranty_stated).length, pct: Math.round((filteredLogs.filter(l => l.warranty_stated).length / total) * 100), color: '#3b82f6', bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200', icon: CheckCircle },
    ];

    return { total, weCheaper, compCheaper, similar, permitsExcluded, avgGaps, avgPriceDiff, renoPriceData, monthlyTrend, pieData, topGaps, costCuttingAreas, topCompetitors, withDiffCount: withDiff.length };
  }, [filteredLogs]);

  // ── Render ────────────────────────────────────────────────────────────────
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

  const a = analytics;

  return (
    <div className="space-y-6">

      {/* ── Filters ── */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <label className="text-xs text-muted-foreground whitespace-nowrap">Renovation Type</label>
          <Select value={filterReno} onValueChange={setFilterReno}>
            <SelectTrigger className="h-8 text-sm w-48"><SelectValue /></SelectTrigger>
            <SelectContent>
              {renoTypes.map(r => <SelectItem key={r} value={r}>{r === 'all' ? 'All Types' : r}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-muted-foreground whitespace-nowrap">Verdict</label>
          <Select value={filterVerdict} onValueChange={setFilterVerdict}>
            <SelectTrigger className="h-8 text-sm w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Verdicts</SelectItem>
              {Object.entries(VERDICT_CONFIG).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {(filterReno !== 'all' || filterVerdict !== 'all') && (
          <button onClick={() => { setFilterReno('all'); setFilterVerdict('all'); }} className="text-xs text-primary hover:underline">Clear filters</button>
        )}
        <span className="text-xs text-muted-foreground ml-auto">{filteredLogs.length} of {logs.length} comparisons</span>
        <ExcelExportButton
          onClick={() => exportToExcel('competitor-quote-comparisons', [{
            name: 'Comparisons',
            headers: ['Date', 'Customer', 'Renovation Type', 'Competitor', 'Our Total', 'Competitor Total', 'Difference', 'Verdict', 'Gaps', 'Permits'],
            rows: filteredLogs.map(l => {
              const comp = l.competitor_normalized_total || l.competitor_stated_total;
              const diff = (l.our_total != null && comp != null) ? comp - l.our_total : '';
              const verdict = VERDICT_CONFIG[l.overall_verdict]?.label || l.overall_verdict || '';
              const permits = l.permits_included === false ? 'Excluded' : l.permits_included === true ? 'Included' : 'Unknown';
              return [
                l.created_date ? format(new Date(l.created_date), 'yyyy-MM-dd') : '',
                l.customer_name || '', l.renovation_type || '', l.competitor_name || '',
                l.our_total ?? '', comp ?? '', diff, verdict, l.gap_count || 0, permits,
              ];
            }),
          }])}
          count={filteredLogs.length}
          className="h-8 text-xs"
        />
      </div>

      {!a ? (
        <Card className="p-8 text-center"><p className="text-muted-foreground text-sm">No data matches the selected filters.</p></Card>
      ) : <>

        {/* ── KPI Row ── */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {[
            { label: 'Total Comparisons', value: a.total, icon: FileText, color: 'text-blue-600', bg: 'bg-blue-50' },
            { label: 'We Were Cheaper', value: `${a.weCheaper} (${a.total ? Math.round(a.weCheaper/a.total*100) : 0}%)`, icon: TrendingDown, color: 'text-emerald-600', bg: 'bg-emerald-50' },
            { label: 'Competitor Cheaper', value: `${a.compCheaper} (${a.total ? Math.round(a.compCheaper/a.total*100) : 0}%)`, icon: TrendingUp, color: 'text-red-600', bg: 'bg-red-50' },
            { label: 'Avg Price Difference', value: a.avgPriceDiff != null ? fmtDiff(a.avgPriceDiff) : '—', icon: DollarSign, color: a.avgPriceDiff >= 0 ? 'text-emerald-600' : 'text-red-600', bg: a.avgPriceDiff >= 0 ? 'bg-emerald-50' : 'bg-red-50', sub: a.avgPriceDiff >= 0 ? 'competitor higher' : 'competitor lower' },
            { label: 'Permits Excluded', value: `${a.permitsExcluded} (${a.total ? Math.round(a.permitsExcluded/a.total*100) : 0}%)`, icon: AlertTriangle, color: 'text-amber-600', bg: 'bg-amber-50' },
            { label: 'Avg Gaps / Quote', value: a.avgGaps.toFixed(1), icon: ShieldAlert, color: 'text-purple-600', bg: 'bg-purple-50' },
          ].map(({ label, value, icon: Icon, color, bg, sub }) => (
            <Card key={label} className="p-4">
              <div className={`w-8 h-8 rounded-lg ${bg} flex items-center justify-center mb-2`}>
                <Icon className={`w-4 h-4 ${color}`} />
              </div>
              <p className="text-xl font-bold text-foreground">{value}</p>
              {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
              <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
            </Card>
          ))}
        </div>

        {/* ── Row 1: Monthly Trend + Verdict Pie ── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Monthly volume + win-rate trend */}
          <Card className="p-5 lg:col-span-2">
            <div className="flex items-center gap-2 mb-4">
              <Calendar className="w-4 h-4 text-muted-foreground" />
              <h3 className="text-sm font-semibold text-foreground">Monthly Comparison Activity (Last 6 Months)</h3>
            </div>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={a.monthlyTrend} margin={{ left: 0, right: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="weCheaper" name="We Were Cheaper" fill="#10b981" radius={[3,3,0,0]} stackId="a" />
                <Bar dataKey="compCheaper" name="Competitor Cheaper" fill="#ef4444" radius={[3,3,0,0]} stackId="a" />
                <Bar dataKey="similar" name="Similar" fill="#f59e0b" radius={[3,3,0,0]} stackId="a" />
              </BarChart>
            </ResponsiveContainer>
          </Card>

          {/* Verdict pie */}
          <Card className="p-5">
            <h3 className="text-sm font-semibold text-foreground mb-4">Price Verdict Breakdown</h3>
            <ResponsiveContainer width="100%" height={180}>
              <PieChart>
                <Pie data={a.pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={72} innerRadius={36}>
                  {a.pieData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                </Pie>
                <Tooltip formatter={(v) => `${v} comparisons`} />
              </PieChart>
            </ResponsiveContainer>
            <div className="space-y-1.5 mt-2">
              {a.pieData.map(d => (
                <div key={d.name} className="flex items-center gap-2 text-xs">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: d.color }} />
                  <span className="text-foreground flex-1">{d.name}</span>
                  <span className="font-semibold text-foreground">{d.value}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* ── Row 2: Avg Price Diff by Reno Type + Monthly Avg Diff trend ── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* Avg price diff by reno type */}
          <Card className="p-5">
            <h3 className="text-sm font-semibold text-foreground mb-1">Avg. Price Difference by Renovation Type</h3>
            <p className="text-xs text-muted-foreground mb-4">Positive = competitor quoted higher; Negative = they quoted lower</p>
            {a.renoPriceData.filter(r => r.avgDiff != null).length === 0 ? (
              <p className="text-xs text-muted-foreground py-6 text-center">Not enough pricing data yet.</p>
            ) : (
              <ResponsiveContainer width="100%" height={240}>
                <BarChart
                  data={a.renoPriceData.filter(r => r.avgDiff != null)}
                  layout="vertical"
                  margin={{ left: 4, right: 16 }}
                >
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" />
                  <XAxis type="number" tickFormatter={v => `$${(v/1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="name" width={90} tick={{ fontSize: 11 }} />
                  <ReferenceLine x={0} stroke="hsl(var(--border))" strokeWidth={2} />
                  <Tooltip content={<PriceDiffTooltip />} />
                  <Bar dataKey="avgDiff" name="Avg Price Diff" radius={[0,3,3,0]}
                    fill="#10b981"
                    label={false}
                  >
                    {a.renoPriceData.filter(r => r.avgDiff != null).map((entry, i) => (
                      <Cell key={i} fill={entry.avgDiff >= 0 ? '#10b981' : '#ef4444'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </Card>

          {/* Monthly avg price diff trend */}
          <Card className="p-5">
            <h3 className="text-sm font-semibold text-foreground mb-1">Monthly Avg. Price Difference Trend</h3>
            <p className="text-xs text-muted-foreground mb-4">How our pricing has compared to competitors over time</p>
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={a.monthlyTrend} margin={{ left: 4, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis tickFormatter={v => `$${(v/1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
                <ReferenceLine y={0} stroke="hsl(var(--border))" strokeDasharray="4 2" />
                <Tooltip
                  formatter={(v, name) => [v != null ? fmtDiff(v) : '—', 'Avg Price Diff']}
                  labelFormatter={(l) => `Month: ${l}`}
                />
                <Line
                  type="monotone"
                  dataKey="avgDiff"
                  name="Avg Price Diff"
                  stroke="#3b82f6"
                  strokeWidth={2}
                  dot={{ r: 4, fill: '#3b82f6' }}
                  activeDot={{ r: 6 }}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </Card>
        </div>

        {/* ── Row 3: Cost-Cutting Areas + Win Rate by Type ── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* Where competitors cut costs */}
          <Card className="p-5">
            <div className="flex items-center gap-2 mb-4">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              <h3 className="text-sm font-semibold text-foreground">Where Competitors Cut Costs</h3>
            </div>
            <div className="grid grid-cols-2 gap-3 mb-5">
              {a.costCuttingAreas.map(({ label, count, pct, color, bg, text, border, icon: Icon }) => (
                <div key={label} className={`rounded-lg border p-3 ${bg} ${border}`}>
                  <div className="flex items-center gap-1.5 mb-1">
                    <Icon className={`w-3.5 h-3.5 ${text}`} />
                    <span className={`text-xs font-semibold ${text}`}>{label}</span>
                  </div>
                  <p className={`text-xl font-bold ${text}`}>{count}</p>
                  {pct != null && <p className="text-xs opacity-70 font-medium">{pct}% of quotes</p>}
                </div>
              ))}
            </div>

            {/* Top gaps bar list */}
            {a.topGaps.length > 0 && (
              <>
                <p className="text-xs font-semibold text-muted-foreground uppercase mb-3">Most Frequent Gaps Identified</p>
                <div className="space-y-2.5">
                  {a.topGaps.map(([title, count]) => (
                    <div key={title} className="flex items-center gap-3">
                      <div className="flex-1 text-xs text-foreground truncate">{title}</div>
                      <div className="w-28 bg-muted rounded-full h-1.5 overflow-hidden shrink-0">
                        <div className="h-1.5 bg-amber-400 rounded-full" style={{ width: `${(count / a.total) * 100}%` }} />
                      </div>
                      <span className="text-xs text-muted-foreground w-14 text-right shrink-0">{count}x · {Math.round(count/a.total*100)}%</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </Card>

          {/* Win rate by reno type */}
          <Card className="p-5">
            <h3 className="text-sm font-semibold text-foreground mb-1">Our "Cheaper" Win Rate by Type</h3>
            <p className="text-xs text-muted-foreground mb-4">% of comparisons where we were the better price</p>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={a.renoPriceData} layout="vertical" margin={{ left: 4, right: 40 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" />
                <XAxis type="number" domain={[0, 100]} tickFormatter={v => `${v}%`} tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={90} tick={{ fontSize: 11 }} />
                <ReferenceLine x={50} stroke="#94a3b8" strokeDasharray="4 2" label={{ value: '50%', position: 'top', fontSize: 10, fill: '#94a3b8' }} />
                <Tooltip formatter={(v) => [`${v}%`, 'Win Rate']} />
                <Bar dataKey="winRate" name="Win Rate" radius={[0,3,3,0]}>
                  {a.renoPriceData.map((entry, i) => (
                    <Cell key={i} fill={entry.winRate >= 50 ? '#10b981' : '#ef4444'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </Card>
        </div>

        {/* ── Top Competitors ── */}
        {a.topCompetitors.length > 0 && (
          <Card className="p-5">
            <h3 className="text-sm font-semibold text-foreground mb-4">Top Competing Contractors</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    {['Competitor', 'Times Seen', 'They Were Cheaper', 'We Were Cheaper / Neutral', 'Our Win Rate'].map(h => (
                      <th key={h} className="pb-2.5 text-left text-xs font-semibold text-muted-foreground pr-6">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {a.topCompetitors.map((c) => (
                    <tr key={c.name} className="border-b last:border-0 hover:bg-muted/20">
                      <td className="py-2.5 pr-6 font-medium text-foreground">{c.name}</td>
                      <td className="py-2.5 pr-6 text-muted-foreground">{c.total}</td>
                      <td className="py-2.5 pr-6">
                        <span className="text-red-600 font-semibold">{c.cheaper}</span>
                        <span className="text-muted-foreground text-xs ml-1">({Math.round((c.cheaper/c.total)*100)}%)</span>
                      </td>
                      <td className="py-2.5 pr-6">
                        <span className="text-emerald-600 font-semibold">{c.total - c.cheaper}</span>
                        <span className="text-muted-foreground text-xs ml-1">({Math.round(((c.total-c.cheaper)/c.total)*100)}%)</span>
                      </td>
                      <td className="py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="w-24 bg-muted rounded-full h-1.5 overflow-hidden">
                            <div className="h-1.5 rounded-full" style={{ width: `${c.winRate}%`, background: c.winRate >= 50 ? '#10b981' : '#ef4444' }} />
                          </div>
                          <span className={`text-xs font-bold ${c.winRate >= 50 ? 'text-emerald-600' : 'text-red-600'}`}>{c.winRate}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}

        {/* ── Recent Log Table ── */}
        <Card className="overflow-hidden">
          <div className="px-5 py-4 border-b flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">Recent Comparisons</h3>
            <span className="text-xs text-muted-foreground">{filteredLogs.length} records</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40">
                  {['Date', 'Customer', 'Renovation Type', 'Competitor', 'Our Total', 'Competitor Total', 'Difference', 'Verdict', 'Gaps', 'Permits'].map(h => (
                    <th key={h} className="px-4 py-2.5 text-left text-xs font-semibold text-muted-foreground">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredLogs.slice(0, 25).map((log) => {
                  const vc = VERDICT_CONFIG[log.overall_verdict] || VERDICT_CONFIG.unknown;
                  const Icon = vc.icon;
                  const comp = log.competitor_normalized_total || log.competitor_stated_total;
                  const diff = (log.our_total != null && comp != null) ? comp - log.our_total : null;
                  return (
                    <tr key={log.id} className="border-b last:border-0 hover:bg-muted/20 transition-colors">
                      <td className="px-4 py-2.5 text-xs text-muted-foreground whitespace-nowrap">{log.created_date ? format(new Date(log.created_date), 'MMM d, yyyy') : '—'}</td>
                      <td className="px-4 py-2.5 font-medium max-w-[120px] truncate">{log.customer_name || '—'}</td>
                      <td className="px-4 py-2.5 text-muted-foreground text-xs">{log.renovation_type || '—'}</td>
                      <td className="px-4 py-2.5 text-xs font-medium text-foreground">{log.competitor_name || <span className="text-muted-foreground">Unknown</span>}</td>
                      <td className="px-4 py-2.5 font-medium">{fmt(log.our_total)}</td>
                      <td className="px-4 py-2.5">{fmt(comp)}</td>
                      <td className="px-4 py-2.5">
                        {diff != null ? (
                          <span className={`text-xs font-semibold ${diff >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{fmtDiff(diff)}</span>
                        ) : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-full" style={{ background: vc.color + '18', color: vc.color }}>
                          <Icon className="w-3 h-3" />{vc.label}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        {log.gap_count > 0 ? <Badge className="bg-amber-50 text-amber-700 border-amber-200 text-xs">{log.gap_count}</Badge> : <span className="text-muted-foreground text-xs">0</span>}
                      </td>
                      <td className="px-4 py-2.5 text-xs">
                        {log.permits_included === false
                          ? <span className="text-red-600 font-medium">Excluded</span>
                          : log.permits_included === true
                          ? <span className="text-emerald-600 font-medium">Included</span>
                          : <span className="text-muted-foreground">Unknown</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </>}
    </div>
  );
}