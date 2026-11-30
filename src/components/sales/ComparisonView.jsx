import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { formatCurrency } from '@/lib/quoteUtils';
import { formatPersonName } from '@/lib/displayName';
import { TrendingUp, TrendingDown, Minus, BarChart2, Users, DollarSign, Target, Percent } from 'lucide-react';

// ── Period helpers ────────────────────────────────────────────────────────────

const currentYear = new Date().getFullYear();
const currentQ = Math.floor(new Date().getMonth() / 3) + 1;

const YEAR_OPTIONS = Array.from({ length: 5 }, (_, i) => currentYear - i);
const QUARTER_OPTIONS = [1, 2, 3, 4];

function getPeriodBounds(type, year, quarter) {
  if (type === 'year') {
    return { start: new Date(`${year}-01-01`), end: new Date(`${year}-12-31T23:59:59`) };
  }
  const startMonth = (quarter - 1) * 3 + 1;
  const endMonth = startMonth + 2;
  const endDay = new Date(year, endMonth, 0).getDate();
  return {
    start: new Date(`${year}-${String(startMonth).padStart(2, '0')}-01`),
    end: new Date(`${year}-${String(endMonth).padStart(2, '0')}-${endDay}T23:59:59`),
  };
}

function periodLabel(type, year, quarter) {
  if (type === 'year') return `FY ${year}`;
  return `Q${quarter} ${year}`;
}

// ── Metrics computation ───────────────────────────────────────────────────────

function computeMetrics(quotes, leads, bounds) {
  const { start, end } = bounds;

  const inRange = (q) => {
    const d = new Date(q.customer_signature_date || q.sold_date || q.updated_date || 0);
    return d >= start && d <= end;
  };

  const soldQuotes = quotes.filter(q =>
    ['Sold', 'Sold Paid in Full'].includes(q.status) && inRange(q)
  );

  const allQuotesInRange = quotes.filter(q => {
    const d = new Date(q.created_date || 0);
    return d >= start && d <= end;
  });

  const leadsInRange = leads.filter(l => {
    const d = new Date(l.created_date || 0);
    return d >= start && d <= end;
  });

  const revenue = soldQuotes.reduce((s, q) => s + (q.subtotal || q.total || 0), 0);
  const soldCount = soldQuotes.length;
  const avgDealSize = soldCount > 0 ? revenue / soldCount : 0;

  const soldLeadIds = new Set(soldQuotes.map(q => q.lead_id).filter(Boolean));
  const convertedLeads = leadsInRange.filter(l => soldLeadIds.has(l.id)).length;
  const conversionRate = leadsInRange.length > 0
    ? (convertedLeads / leadsInRange.length) * 100 : 0;

  // HD fee estimate (12.5% default)
  const hdFeeTotal = soldQuotes.reduce((s, q) => s + 0.125 * (q.subtotal || q.total || 0), 0);
  const disposalTotal = soldQuotes.length * 350;
  const materialsTotal = soldQuotes.reduce((s, q) => s + (q.material_total || 0), 0);
  const grossProfit = soldQuotes.reduce((s, q) => s + (q.subtotal || q.total || 0), 0)
    - materialsTotal - hdFeeTotal - disposalTotal;
  const profitMarginPct = revenue > 0 ? (grossProfit / revenue) * 100 : 0;

  // Store performance
  const storeMap = {};
  soldQuotes.forEach(q => {
    const key = q.store_number || 'Unknown';
    if (!storeMap[key]) storeMap[key] = { name: q.store_name || key, revenue: 0, sold: 0, quotes: 0 };
    storeMap[key].revenue += q.subtotal || q.total || 0;
    storeMap[key].sold += 1;
  });
  allQuotesInRange.forEach(q => {
    const key = q.store_number || 'Unknown';
    if (!storeMap[key]) storeMap[key] = { name: q.store_name || key, revenue: 0, sold: 0, quotes: 0 };
    storeMap[key].quotes += 1;
  });
  const storePerf = Object.entries(storeMap)
    .map(([num, s]) => ({ num, ...s, convPct: s.quotes > 0 ? (s.sold / s.quotes) * 100 : 0 }))
    .sort((a, b) => b.revenue - a.revenue);

  // Rep performance
  const repMap = {};
  soldQuotes.forEach(q => {
    const key = q.sales_rep_email || 'unknown';
    if (!repMap[key]) repMap[key] = { name: formatPersonName(q.sales_rep_name) || key, revenue: 0, sold: 0 };
    repMap[key].revenue += q.subtotal || q.total || 0;
    repMap[key].sold += 1;
  });
  const repPerf = Object.values(repMap).sort((a, b) => b.revenue - a.revenue);

  // Renovation type breakdown
  const renoMap = {};
  soldQuotes.forEach(q => {
    const key = q.renovation_type || 'Other';
    if (!renoMap[key]) renoMap[key] = { count: 0, revenue: 0 };
    renoMap[key].count += 1;
    renoMap[key].revenue += q.subtotal || q.total || 0;
  });
  const renoBreakdown = Object.entries(renoMap)
    .map(([type, v]) => ({ type, ...v }))
    .sort((a, b) => b.revenue - a.revenue);

  return {
    revenue, soldCount, avgDealSize, conversionRate,
    grossProfit, profitMarginPct,
    leadsCount: leadsInRange.length, convertedLeads,
    quotesCount: allQuotesInRange.length,
    storePerf, repPerf, renoBreakdown,
  };
}

// ── Delta badge ───────────────────────────────────────────────────────────────

function Delta({ a, b, fmt = v => v, higherIsBetter = true }) {
  if (!b || b === 0) return null;
  const pct = ((a - b) / Math.abs(b)) * 100;
  const positive = pct >= 0;
  const good = higherIsBetter ? positive : !positive;
  if (Math.abs(pct) < 0.1) return <span className="text-xs text-muted-foreground flex items-center gap-0.5"><Minus className="w-3 h-3" /> 0%</span>;
  return (
    <span className={`text-xs font-semibold flex items-center gap-0.5 ${good ? 'text-emerald-600' : 'text-red-500'}`}>
      {positive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
      {positive ? '+' : ''}{pct.toFixed(1)}%
    </span>
  );
}

// ── Period selector ───────────────────────────────────────────────────────────

function PeriodSelector({ label, type, setType, year, setYear, quarter, setQuarter }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{label}</p>
      <div className="flex gap-2 flex-wrap">
        <select
          value={type}
          onChange={e => setType(e.target.value)}
          className="text-sm border rounded-lg px-2.5 py-1.5 bg-background h-8"
        >
          <option value="quarter">Quarter</option>
          <option value="year">Year</option>
        </select>
        {type === 'quarter' && (
          <select
            value={quarter}
            onChange={e => setQuarter(Number(e.target.value))}
            className="text-sm border rounded-lg px-2.5 py-1.5 bg-background h-8"
          >
            {QUARTER_OPTIONS.map(q => <option key={q} value={q}>Q{q}</option>)}
          </select>
        )}
        <select
          value={year}
          onChange={e => setYear(Number(e.target.value))}
          className="text-sm border rounded-lg px-2.5 py-1.5 bg-background h-8"
        >
          {YEAR_OPTIONS.map(y => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>
      <p className="text-sm font-bold text-primary">{periodLabel(type, year, quarter)}</p>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function ComparisonView({ selectedRep, selectedRegion, selectedDistrict, selectedStore, isSalesManagerWithRegions, managedRegions }) {
  const { user } = useAuth();

  // Period A (left — default: current quarter)
  const [typeA, setTypeA] = useState('quarter');
  const [yearA, setYearA] = useState(currentYear);
  const [quarterA, setQuarterA] = useState(currentQ);

  // Period B (right — default: previous quarter)
  const [typeB, setTypeB] = useState('quarter');
  const [yearB, setYearB] = useState(currentQ === 1 ? currentYear - 1 : currentYear);
  const [quarterB, setQuarterB] = useState(currentQ === 1 ? 4 : currentQ - 1);

  const { data: quotes = [] } = useQuery({
    queryKey: ['comparison-quotes'],
    queryFn: () => base44.entities.Quote.list('-updated_date', 3000),
  });

  const { data: leads = [] } = useQuery({
    queryKey: ['comparison-leads'],
    queryFn: () => base44.entities.Lead.list('-created_date', 2000),
  });

  const boundsA = useMemo(() => getPeriodBounds(typeA, yearA, quarterA), [typeA, yearA, quarterA]);
  const boundsB = useMemo(() => getPeriodBounds(typeB, yearB, quarterB), [typeB, yearB, quarterB]);

  // Apply the parent dashboard's rep/region/district/store filters so the
  // comparison reflects the same scope as the rest of the Manager Overview.
  const inManagerRegion = (region) => !isSalesManagerWithRegions || (managedRegions || []).includes(region);

  const filteredQuotes = useMemo(() => quotes.filter(q =>
    (!selectedRep || q.sales_rep_email === selectedRep) &&
    (selectedRegion ? q.region === selectedRegion : inManagerRegion(q.region)) &&
    (!selectedDistrict || q.district === selectedDistrict) &&
    (!selectedStore || q.store_number === selectedStore)
  ), [quotes, selectedRep, selectedRegion, selectedDistrict, selectedStore, isSalesManagerWithRegions, managedRegions]);

  const filteredLeads = useMemo(() => leads.filter(l =>
    (!selectedRep || l.assigned_to_email === selectedRep) &&
    (selectedRegion ? l.region === selectedRegion : inManagerRegion(l.region)) &&
    (!selectedDistrict || l.district === selectedDistrict) &&
    (!selectedStore || l.store_number === selectedStore)
  ), [leads, selectedRep, selectedRegion, selectedDistrict, selectedStore, isSalesManagerWithRegions, managedRegions]);

  const mA = useMemo(() => computeMetrics(filteredQuotes, filteredLeads, boundsA), [filteredQuotes, filteredLeads, boundsA]);
  const mB = useMemo(() => computeMetrics(filteredQuotes, filteredLeads, boundsB), [filteredQuotes, filteredLeads, boundsB]);

  const labelA = periodLabel(typeA, yearA, quarterA);
  const labelB = periodLabel(typeB, yearB, quarterB);

  // All store keys across both periods
  const allStores = useMemo(() => {
    const keys = new Set([
      ...mA.storePerf.map(s => s.num),
      ...mB.storePerf.map(s => s.num),
    ]);
    return [...keys];
  }, [mA, mB]);

  // All reno types across both periods
  const allRenos = useMemo(() => {
    const keys = new Set([
      ...mA.renoBreakdown.map(r => r.type),
      ...mB.renoBreakdown.map(r => r.type),
    ]);
    return [...keys];
  }, [mA, mB]);

  const summaryMetrics = [
    { icon: DollarSign, label: 'Total Revenue', a: mA.revenue, b: mB.revenue, fmt: formatCurrency, color: 'text-emerald-600', bg: 'bg-emerald-50' },
    { icon: BarChart2, label: 'Deals Closed', a: mA.soldCount, b: mB.soldCount, fmt: v => v, color: 'text-blue-600', bg: 'bg-blue-50' },
    { icon: DollarSign, label: 'Avg Deal Size', a: mA.avgDealSize, b: mB.avgDealSize, fmt: formatCurrency, color: 'text-purple-600', bg: 'bg-purple-50' },
    { icon: Users, label: 'Leads', a: mA.leadsCount, b: mB.leadsCount, fmt: v => v, color: 'text-indigo-600', bg: 'bg-indigo-50' },
    { icon: Percent, label: 'Conversion Rate', a: mA.conversionRate, b: mB.conversionRate, fmt: v => `${v.toFixed(1)}%`, color: 'text-amber-600', bg: 'bg-amber-50' },
    { icon: TrendingUp, label: 'Gross Profit', a: mA.grossProfit, b: mB.grossProfit, fmt: formatCurrency, color: 'text-teal-600', bg: 'bg-teal-50' },
    { icon: Percent, label: 'Profit Margin', a: mA.profitMarginPct, b: mB.profitMarginPct, fmt: v => `${v.toFixed(1)}%`, color: 'text-rose-600', bg: 'bg-rose-50' },
    { icon: BarChart2, label: 'Quotes Created', a: mA.quotesCount, b: mB.quotesCount, fmt: v => v, color: 'text-slate-600', bg: 'bg-slate-50' },
  ];

  return (
    <div className="space-y-6">
      {/* Period selectors */}
      <Card className="p-5">
        <h3 className="font-semibold text-sm mb-4 flex items-center gap-2">
          <BarChart2 className="w-4 h-4 text-primary" /> Compare Periods
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="p-4 rounded-xl bg-primary/5 border border-primary/20">
            <PeriodSelector label="Period A" type={typeA} setType={setTypeA} year={yearA} setYear={setYearA} quarter={quarterA} setQuarter={setQuarterA} />
          </div>
          <div className="p-4 rounded-xl bg-muted/50 border">
            <PeriodSelector label="Period B" type={typeB} setType={setTypeB} year={yearB} setYear={setYearB} quarter={quarterB} setQuarter={setQuarterB} />
          </div>
        </div>
      </Card>

      {/* Summary KPI grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {summaryMetrics.map(({ icon: Icon, label, a, b, fmt, color, bg }) => (
          <Card key={label} className="p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-muted-foreground font-medium">{label}</span>
              <div className={`p-1 rounded-md ${bg}`}><Icon className={`w-3 h-3 ${color}`} /></div>
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-primary/70">{labelA}</span>
                <span className={`text-sm font-bold ${color}`}>{fmt(a)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">{labelB}</span>
                <span className="text-sm font-semibold text-muted-foreground">{fmt(b)}</span>
              </div>
              <div className="flex justify-end pt-1">
                <Delta a={a} b={b} fmt={fmt} />
              </div>
            </div>
          </Card>
        ))}
      </div>

      {/* Store performance comparison */}
      <Card className="overflow-hidden">
        <div className="px-5 py-3.5 border-b flex items-center gap-2">
          <Target className="w-4 h-4 text-primary" />
          <h2 className="font-semibold text-sm">Store Performance Comparison</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40">
              <tr>
                <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Store</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-primary/80">{labelA} Revenue</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">{labelB} Revenue</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Δ Revenue</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-primary/80">{labelA} Deals</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">{labelB} Deals</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-primary/80">{labelA} Conv</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">{labelB} Conv</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {allStores.length === 0 && (
                <tr><td colSpan={8} className="px-5 py-8 text-center text-sm text-muted-foreground">No data for selected periods</td></tr>
              )}
              {allStores.map(num => {
                const sA = mA.storePerf.find(s => s.num === num) || { name: num, revenue: 0, sold: 0, convPct: 0 };
                const sB = mB.storePerf.find(s => s.num === num) || { name: num, revenue: 0, sold: 0, convPct: 0 };
                const revDiff = sA.revenue - sB.revenue;
                const revDiffPct = sB.revenue > 0 ? ((revDiff / sB.revenue) * 100) : null;
                return (
                  <tr key={num} className="hover:bg-muted/20 transition-colors">
                    <td className="px-5 py-2.5 font-medium">{sA.name || sB.name}</td>
                    <td className="text-right px-4 py-2.5 font-semibold text-emerald-600">{formatCurrency(sA.revenue)}</td>
                    <td className="text-right px-4 py-2.5 text-muted-foreground">{formatCurrency(sB.revenue)}</td>
                    <td className="text-right px-4 py-2.5">
                      {revDiffPct !== null ? (
                        <span className={`text-xs font-semibold ${revDiff >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                          {revDiff >= 0 ? '+' : ''}{revDiffPct.toFixed(1)}%
                        </span>
                      ) : <span className="text-xs text-muted-foreground">—</span>}
                    </td>
                    <td className="text-right px-4 py-2.5 font-semibold">{sA.sold}</td>
                    <td className="text-right px-4 py-2.5 text-muted-foreground">{sB.sold}</td>
                    <td className="text-right px-4 py-2.5">
                      <span className={`text-xs font-semibold ${sA.convPct >= 30 ? 'text-emerald-600' : sA.convPct >= 15 ? 'text-amber-600' : 'text-red-500'}`}>
                        {sA.convPct.toFixed(0)}%
                      </span>
                    </td>
                    <td className="text-right px-4 py-2.5">
                      <span className={`text-xs ${sB.convPct >= 30 ? 'text-emerald-600' : sB.convPct >= 15 ? 'text-amber-600' : 'text-red-500'} text-muted-foreground`}>
                        {sB.convPct.toFixed(0)}%
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Renovation type comparison */}
      <Card className="overflow-hidden">
        <div className="px-5 py-3.5 border-b flex items-center gap-2">
          <BarChart2 className="w-4 h-4 text-primary" />
          <h2 className="font-semibold text-sm">Renovation Type Breakdown</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40">
              <tr>
                <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Type</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-primary/80">{labelA} Count</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">{labelB} Count</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-primary/80">{labelA} Revenue</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">{labelB} Revenue</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Δ Count</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {allRenos.length === 0 && (
                <tr><td colSpan={6} className="px-5 py-8 text-center text-sm text-muted-foreground">No data for selected periods</td></tr>
              )}
              {allRenos.map(type => {
                const rA = mA.renoBreakdown.find(r => r.type === type) || { count: 0, revenue: 0 };
                const rB = mB.renoBreakdown.find(r => r.type === type) || { count: 0, revenue: 0 };
                const countDiff = rA.count - rB.count;
                return (
                  <tr key={type} className="hover:bg-muted/20 transition-colors">
                    <td className="px-5 py-2.5 font-medium">{type}</td>
                    <td className="text-right px-4 py-2.5 font-semibold">{rA.count}</td>
                    <td className="text-right px-4 py-2.5 text-muted-foreground">{rB.count}</td>
                    <td className="text-right px-4 py-2.5 font-semibold text-emerald-600">{formatCurrency(rA.revenue)}</td>
                    <td className="text-right px-4 py-2.5 text-muted-foreground">{formatCurrency(rB.revenue)}</td>
                    <td className="text-right px-4 py-2.5">
                      <span className={`text-xs font-semibold ${countDiff > 0 ? 'text-emerald-600' : countDiff < 0 ? 'text-red-500' : 'text-muted-foreground'}`}>
                        {countDiff > 0 ? '+' : ''}{countDiff}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Top reps comparison */}
      <Card className="overflow-hidden">
        <div className="px-5 py-3.5 border-b flex items-center gap-2">
          <Users className="w-4 h-4 text-primary" />
          <h2 className="font-semibold text-sm">Consultant Performance</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40">
              <tr>
                <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Consultant</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-primary/80">{labelA} Revenue</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">{labelB} Revenue</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Δ</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-primary/80">{labelA} Deals</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">{labelB} Deals</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {(() => {
                const allEmails = new Set([
                  ...mA.repPerf.map(r => r.name),
                  ...mB.repPerf.map(r => r.name),
                ]);
                if (allEmails.size === 0) return (
                  <tr><td colSpan={6} className="px-5 py-8 text-center text-sm text-muted-foreground">No data for selected periods</td></tr>
                );
                return [...allEmails].map(name => {
                  const rA = mA.repPerf.find(r => r.name === name) || { revenue: 0, sold: 0 };
                  const rB = mB.repPerf.find(r => r.name === name) || { revenue: 0, sold: 0 };
                  const diff = rA.revenue - rB.revenue;
                  const diffPct = rB.revenue > 0 ? (diff / rB.revenue) * 100 : null;
                  return (
                    <tr key={name} className="hover:bg-muted/20 transition-colors">
                      <td className="px-5 py-2.5 font-medium">{name}</td>
                      <td className="text-right px-4 py-2.5 font-semibold text-emerald-600">{formatCurrency(rA.revenue)}</td>
                      <td className="text-right px-4 py-2.5 text-muted-foreground">{formatCurrency(rB.revenue)}</td>
                      <td className="text-right px-4 py-2.5">
                        {diffPct !== null ? (
                          <span className={`text-xs font-semibold ${diff >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                            {diff >= 0 ? '+' : ''}{diffPct.toFixed(1)}%
                          </span>
                        ) : <span className="text-xs text-muted-foreground">—</span>}
                      </td>
                      <td className="text-right px-4 py-2.5 font-semibold">{rA.sold}</td>
                      <td className="text-right px-4 py-2.5 text-muted-foreground">{rB.sold}</td>
                    </tr>
                  );
                });
              })()}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}