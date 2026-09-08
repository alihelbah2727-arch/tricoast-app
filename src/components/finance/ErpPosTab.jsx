import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/lib/quoteUtils';
import {
  Users, DollarSign, Calendar, Clock, FileSignature,
  TrendingUp, Percent, BarChart2, ArrowRight, Filter, X
} from 'lucide-react';

const RENOVATION_TYPES = [
  '3PC Bathroom', '4 Piece Bathroom', 'Powder Room', 'Basement Bath New Build',
  'Full Kitchen Renovation', 'Miscellaneous Fees', 'Tub to Shower Conversion', 'Tile Install',
];

function KPICard({ icon: Icon, label, value, sub, color, bgColor }) {
  return (
    <Card className="p-4 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{label}</span>
        <div className={`p-1.5 rounded-lg ${bgColor}`}>
          <Icon className={`w-3.5 h-3.5 ${color}`} />
        </div>
      </div>
      <p className={`text-base font-bold leading-tight truncate ${color}`} title={String(value)}>{value}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </Card>
  );
}

const selectClass = "h-8 rounded-md border border-input bg-background px-2 text-xs focus:outline-none focus:ring-1 focus:ring-ring";

export default function ErpPosTab() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = ['admin', 'finance', 'sales_manager'].includes(user?.role);

  // ERP filters — applied to both leads and quotes
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [storeFilter, setStoreFilter] = useState('');
  const [districtFilter, setDistrictFilter] = useState('');
  const [renoFilter, setRenoFilter] = useState('');

  const { data: leads = [] } = useQuery({
    queryKey: ['erppos-leads'],
    queryFn: () => base44.entities.Lead.list('-created_date', 500),
    enabled: isAdmin,
  });

  const { data: quotes = [] } = useQuery({
    queryKey: ['erppos-quotes'],
    queryFn: () => base44.entities.Quote.list('-updated_date', 2000),
    enabled: isAdmin,
  });

  const { data: reports = [] } = useQuery({
    queryKey: ['erppos-reports'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 500),
    enabled: isAdmin,
  });

  // ── Option lists derived from the full quote pool ──
  const storeOptions = useMemo(() => {
    const map = {};
    quotes.forEach(q => {
      const key = q.store_number || '';
      if (!key) return;
      if (!map[key]) map[key] = q.store_name || key;
    });
    return Object.entries(map).sort((a, b) => a[1].localeCompare(b[1]));
  }, [quotes]);

  const districtOptions = useMemo(() => {
    const set = new Set();
    quotes.forEach(q => { if (q.district) set.add(q.district); });
    leads.forEach(l => { if (l.district) set.add(l.district); });
    return Array.from(set).sort();
  }, [quotes, leads]);

  // ── Date helper — effective date of a record ──
  const quoteDate = (q) => q.quote_date || q.sold_date || q.created_date;
  const leadDate = (l) => l.date_lead_captured || l.created_date;

  const inDateRange = (d) => {
    if (!d) return false;
    const t = new Date(d).getTime();
    if (dateFrom && t < new Date(dateFrom).getTime()) return false;
    if (dateTo) {
      const end = new Date(dateTo).getTime();
      // include the full "to" day
      if (t > end + 24 * 60 * 60 * 1000 - 1) return false;
    }
    return true;
  };

  const hasFilters = dateFrom || dateTo || storeFilter || districtFilter || renoFilter;

  const filteredQuotes = useMemo(() => {
    if (!hasFilters) return quotes;
    return quotes.filter(q => {
      if (storeFilter && (q.store_number || '') !== storeFilter) return false;
      if (districtFilter && q.district !== districtFilter) return false;
      if (renoFilter && q.renovation_type !== renoFilter) return false;
      if ((dateFrom || dateTo) && !inDateRange(quoteDate(q))) return false;
      return true;
    });
  }, [quotes, hasFilters, storeFilter, districtFilter, renoFilter, dateFrom, dateTo]);

  const filteredLeads = useMemo(() => {
    if (!hasFilters) return leads;
    return leads.filter(l => {
      if (storeFilter && (l.store_number || '') !== storeFilter) return false;
      if (districtFilter && l.district !== districtFilter) return false;
      if (renoFilter && l.renovation_type !== renoFilter) return false;
      if ((dateFrom || dateTo) && !inDateRange(leadDate(l))) return false;
      return true;
    });
  }, [leads, hasFilters, storeFilter, districtFilter, renoFilter, dateFrom, dateTo]);

  const soldQuotes = useMemo(
    () => filteredQuotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full'),
    [filteredQuotes]
  );

  const clearFilters = () => {
    setDateFrom(''); setDateTo(''); setStoreFilter(''); setDistrictFilter(''); setRenoFilter('');
  };

  const totals = useMemo(() => {
    const totalLeads = filteredLeads.length;
    const totalQuotes = filteredQuotes.length;
    const totalRevenue = soldQuotes.reduce((s, q) => s + (q.total || 0), 0);
    const avgDealSize = soldQuotes.length > 0 ? totalRevenue / soldQuotes.length : 0;
    const soldLeadIds = new Set(soldQuotes.map(q => q.lead_id).filter(Boolean));
    const convertedLeads = filteredLeads.filter(l => soldLeadIds.has(l.id)).length;
    const conversionRate = totalLeads > 0 ? Math.round((convertedLeads / totalLeads) * 100) : 0;
    const activeQuoteValue = filteredQuotes
      .filter(q => !['Sold', 'Sold Paid in Full', 'Merged'].includes(q.status))
      .reduce((s, q) => s + (q.total || 0), 0);
    const pipelineCoverage = totalRevenue > 0 ? (activeQuoteValue / totalRevenue).toFixed(1) : '—';
    const agingQuotes = filteredQuotes.filter(q => {
      if (['Sold', 'Sold Paid in Full', 'Merged'].includes(q.status)) return false;
      return (Date.now() - new Date(q.updated_date || q.created_date || 0)) > 14 * 24 * 60 * 60 * 1000;
    }).length;
    const cycleValid = soldQuotes.filter(q => q.site_visit_date && q.customer_signature_date);
    const avgCycleTimeDays = cycleValid.length > 0
      ? Math.round(cycleValid.reduce((s, q) => s + Math.max(0, (new Date(q.customer_signature_date) - new Date(q.site_visit_date)) / 86400000), 0) / cycleValid.length)
      : null;
    return { totalLeads, totalQuotes, soldQuotes: soldQuotes.length, totalRevenue, avgDealSize, convertedLeads, conversionRate, pipelineCoverage, agingQuotes, avgCycleTimeDays };
  }, [filteredLeads, filteredQuotes, soldQuotes]);

  const reportByQuote = useMemo(() => {
    const m = {};
    reports.forEach(r => { if (r.quote_id) m[r.quote_id] = r; });
    return m;
  }, [reports]);

  // POS = 1st & 2nd payments collected; ERP = final/3rd payment received.
  const posErp = useMemo(() => {
    const soldQ = filteredQuotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');
    const notSold = filteredQuotes.length - soldQ.length;
    let posComplete = 0, posPartial = 0, posNone = 0, erpPaidFull = 0, erpPending = 0;
    soldQ.forEach(q => {
      const r = reportByQuote[q.id];
      const p1 = !!r?.payment_1_verified;
      const p2 = !!r?.payment_2_verified;
      const p3 = !!r?.payment_3_verified || q.status === 'Sold Paid in Full';
      if (p1 && p2) posComplete++;
      else if (p1 || p2) posPartial++;
      else posNone++;
      if (p3) erpPaidFull++;
      else erpPending++;
    });
    return { sold: soldQ.length, notSold, posComplete, posPartial, posNone, erpPaidFull, erpPending };
  }, [filteredQuotes, reportByQuote]);

  const storeStats = useMemo(() => {
    const map = {};
    filteredQuotes.forEach(q => {
      const store = q.store_number || 'Unknown';
      if (!map[store]) map[store] = { name: q.store_name || store, quotes: 0, sold: 0, revenue: 0 };
      map[store].quotes++;
      if (q.status === 'Sold' || q.status === 'Sold Paid in Full') {
        map[store].sold++;
        map[store].revenue += q.total || 0;
      }
    });
    return Object.values(map).sort((a, b) => b.revenue - a.revenue);
  }, [filteredQuotes]);

  const soldForMargin = soldQuotes;

  const leadFunnel = useMemo(() => {
    const quotesByLead = {};
    filteredQuotes.forEach(q => {
      if (!q.lead_id) return;
      if (!quotesByLead[q.lead_id]) quotesByLead[q.lead_id] = [];
      quotesByLead[q.lead_id].push(q);
    });
    let open = 0, quotedNotSold = 0, lost = 0;
    filteredLeads.forEach(l => {
      const ls = l.status;
      if (ls === 'Lost' || ls === 'No Opportunity') { lost++; return; }
      if (ls === 'Sold') return;
      const lqs = quotesByLead[l.id] || [];
      if (lqs.length === 0) { open++; return; }
      const hasSold = lqs.some(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');
      if (!hasSold) quotedNotSold++;
    });
    return { open, quotedNotSold, lost, total: filteredLeads.length };
  }, [filteredLeads, filteredQuotes]);

  if (!isAdmin) {
    return <div className="p-6 text-center text-muted-foreground">Access restricted to Finance and Admin roles.</div>;
  }

  const pct = (count) => filteredQuotes.length > 0 ? Math.round(count / filteredQuotes.length * 100) : 0;
  const leadPct = (count) => leadFunnel.total > 0 ? Math.round(count / leadFunnel.total * 100) : 0;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold">ERP & POS Analytics</h2>
          <p className="text-sm text-muted-foreground">Manager overview metrics — revenue, conversion, ERP/POS status & margins</p>
        </div>
        <Button onClick={() => navigate('/sales-manager')} variant="outline" size="sm">
          Full Manager Dashboard <ArrowRight className="w-3.5 h-3.5 ml-1" />
        </Button>
      </div>

      {/* Filters */}
      <Card className="p-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground pr-1">
            <Filter className="w-3.5 h-3.5" /> Filters
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[10px] uppercase tracking-wide text-muted-foreground">From</label>
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className={selectClass} />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[10px] uppercase tracking-wide text-muted-foreground">To</label>
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className={selectClass} />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[10px] uppercase tracking-wide text-muted-foreground">Store</label>
            <select value={storeFilter} onChange={e => setStoreFilter(e.target.value)} className={selectClass}>
              <option value="">All stores</option>
              {storeOptions.map(([num, name]) => <option key={num} value={num}>{name}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[10px] uppercase tracking-wide text-muted-foreground">District</label>
            <select value={districtFilter} onChange={e => setDistrictFilter(e.target.value)} className={selectClass}>
              <option value="">All districts</option>
              {districtOptions.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[10px] uppercase tracking-wide text-muted-foreground">Renovation Type</label>
            <select value={renoFilter} onChange={e => setRenoFilter(e.target.value)} className={selectClass}>
              <option value="">All types</option>
              {RENOVATION_TYPES.map(r => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>
          {hasFilters && (
            <Button variant="ghost" size="sm" className="gap-1 text-xs h-8" onClick={clearFilters}>
              <X className="w-3.5 h-3.5" /> Clear
            </Button>
          )}
          {hasFilters && (
            <span className="text-xs text-muted-foreground ml-auto">
              {filteredQuotes.length} quotes · {filteredLeads.length} leads
            </span>
          )}
        </div>
      </Card>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-8 gap-3">
        <KPICard icon={Users} label="Total Leads" value={totals.totalLeads} sub={`${filteredLeads.filter(l => l.status === 'Sold').length} sold`} color="text-blue-600" bgColor="bg-blue-50" />
        <KPICard icon={FileSignature} label="Total Quotes" value={totals.totalQuotes} sub={`${totals.soldQuotes} closed`} color="text-indigo-600" bgColor="bg-indigo-50" />
        <KPICard icon={DollarSign} label="Revenue" value={formatCurrency(totals.totalRevenue)} sub="from sold quotes" color="text-emerald-600" bgColor="bg-emerald-50" />
        <KPICard icon={Percent} label="Conversion" value={`${totals.conversionRate}%`} sub={`${totals.convertedLeads} of ${totals.totalLeads} leads`} color="text-blue-600" bgColor="bg-blue-50" />
        <KPICard icon={TrendingUp} label="Avg Deal" value={formatCurrency(totals.avgDealSize)} sub="per sold quote" color="text-purple-600" bgColor="bg-purple-50" />
        <KPICard icon={BarChart2} label="Pipeline" value={`${totals.pipelineCoverage}x`} sub="open vs closed" color="text-amber-600" bgColor="bg-amber-50" />
        <KPICard
          icon={Clock}
          label="Avg Cycle Time"
          value={totals.avgCycleTimeDays !== null ? `${totals.avgCycleTimeDays}d` : 'N/A'}
          sub="site visit → signed"
          color={totals.avgCycleTimeDays !== null && totals.avgCycleTimeDays > 14 ? 'text-orange-600' : 'text-indigo-600'}
          bgColor={totals.avgCycleTimeDays !== null && totals.avgCycleTimeDays > 14 ? 'bg-orange-50' : 'bg-indigo-50'}
        />
        <KPICard
          icon={Calendar}
          label="Aging Quotes"
          value={totals.agingQuotes}
          sub="idle 14+ days"
          color={totals.agingQuotes > 0 ? 'text-orange-600' : 'text-emerald-600'}
          bgColor={totals.agingQuotes > 0 ? 'bg-orange-50' : 'bg-emerald-50'}
        />
      </div>

      {/* POS vs ERP vs Lead Funnel */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <Card className="p-5">
          <h3 className="font-semibold text-sm mb-4 flex items-center gap-2"><TrendingUp className="w-4 h-4 text-blue-600" /> POS Sales Status</h3>
          <p className="text-xs text-muted-foreground -mt-2 mb-3">Payments 1 & 2 collected (POS stage)</p>
          <div className="space-y-3">
            {[['POS Complete (P1+P2)', posErp.posComplete, 'bg-emerald-500'], ['Partial (P1 or P2)', posErp.posPartial, 'bg-amber-400'], ['No Payments', posErp.posNone, 'bg-slate-300']].map(([label, count, bar]) => (
              <div key={label}>
                <div className="flex justify-between text-xs mb-1"><span className="text-muted-foreground">{label}</span><span className="font-semibold">{count} ({pct(count)}%)</span></div>
                <div className="h-2 bg-muted rounded-full overflow-hidden"><div className={`h-full rounded-full ${bar}`} style={{ width: `${pct(count)}%` }} /></div>
              </div>
            ))}
          </div>
        </Card>
        <Card className="p-5">
          <h3 className="font-semibold text-sm mb-4 flex items-center gap-2"><DollarSign className="w-4 h-4 text-emerald-600" /> ERP Payment Status</h3>
          <p className="text-xs text-muted-foreground -mt-2 mb-3">Final/3rd payment received → ERP</p>
          <div className="space-y-3">
            {[['ERP — Paid in Full', posErp.erpPaidFull, 'bg-emerald-500'], ['Awaiting Final Payment', posErp.erpPending, 'bg-amber-400'], ['Not Sold', posErp.notSold, 'bg-slate-300']].map(([label, count, bar]) => (
              <div key={label}>
                <div className="flex justify-between text-xs mb-1"><span className="text-muted-foreground">{label}</span><span className="font-semibold">{count} ({pct(count)}%)</span></div>
                <div className="h-2 bg-muted rounded-full overflow-hidden"><div className={`h-full rounded-full ${bar}`} style={{ width: `${pct(count)}%` }} /></div>
              </div>
            ))}
          </div>
        </Card>
        <Card className="p-5">
          <h3 className="font-semibold text-sm mb-4 flex items-center gap-2"><Filter className="w-4 h-4 text-primary" /> Lead Pipeline Funnel</h3>
          <p className="text-xs text-muted-foreground -mt-2 mb-3">Lead-based: where are the unconverted leads?</p>
          <div className="space-y-3">
            {[
              ['Open Leads (unquoted)', leadFunnel.open, 'bg-blue-500', 'open'],
              ['Quoted, Not Sold', leadFunnel.quotedNotSold, 'bg-amber-400', 'quoted_not_sold'],
              ['Lost', leadFunnel.lost, 'bg-slate-400', 'lost'],
            ].map(([label, count, bar, param]) => (
              <button
                key={label}
                type="button"
                onClick={() => navigate(`/leads?funnel=${param}`)}
                className="w-full text-left group focus:outline-none"
              >
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-muted-foreground group-hover:text-foreground transition-colors">{label}</span>
                  <span className="font-semibold">{count} ({leadPct(count)}%)</span>
                </div>
                <div className="h-2 bg-muted rounded-full overflow-hidden">
                  <div className={`h-full rounded-full ${bar} group-hover:opacity-80 transition-opacity`} style={{ width: `${leadPct(count)}%` }} />
                </div>
              </button>
            ))}
          </div>
        </Card>
      </div>

      {/* Margin table */}
      <Card className="overflow-hidden">
        <div className="px-5 py-3.5 border-b flex items-center gap-2">
          <DollarSign className="w-4 h-4 text-purple-600" />
          <h2 className="font-semibold text-sm">Margin by Quote</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40">
              <tr>
                <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Consultant</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Quote #</th>
                <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Customer</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Total</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Est. Cost</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Profit</th>
                <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Margin %</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {soldForMargin.slice(0, 50).map(q => {
                const report = reports.find(r => r.quote_id === q.id);
                const tradeCosts = (report?.labour_cost || 0) + (report?.plumbing_cost || 0) + (report?.electrical_cost || 0) + (report?.hvac_cost || 0);
                const hdFee = ((report?.hd_fee_pct ?? 12.5) / 100) * (q.total || 0);
                const disposalFee = report?.disposal_fee ?? 350;
                const materialCost = q.material_total || 0;
                const cost = tradeCosts + hdFee + disposalFee + materialCost;
                const base = q.subtotal || q.total || 0;
                const margin = base - materialCost - hdFee - disposalFee - tradeCosts;
                const marginPct = base > 0 ? ((margin / base) * 100).toFixed(1) : 0;
                return (
                  <tr key={q.id} className="hover:bg-muted/20 transition-colors cursor-pointer" onClick={() => navigate(`/quote/${q.id}`)}>
                    <td className="px-5 py-2.5 font-medium">{q.sales_rep_name || '—'}</td>
                    <td className="px-5 py-2.5 text-muted-foreground">{q.quote_number || '—'}</td>
                    <td className="px-5 py-2.5">{q.customer_name}</td>
                    <td className="text-right px-4 py-2.5 font-medium">{formatCurrency(q.total || 0)}</td>
                    <td className="text-right px-4 py-2.5 text-muted-foreground" title={`Materials: ${formatCurrency(materialCost)} · HD Fee: ${formatCurrency(hdFee)} · Disposal: ${formatCurrency(disposalFee)} · Trade: ${formatCurrency(tradeCosts)}`}>{formatCurrency(cost)}</td>
                    <td className="text-right px-4 py-2.5 font-medium text-emerald-600">{formatCurrency(margin)}</td>
                    <td className="text-right px-4 py-2.5 font-bold">
                      <span className={marginPct >= 30 ? 'text-emerald-600' : marginPct >= 15 ? 'text-amber-600' : 'text-red-500'}>{marginPct}%</span>
                    </td>
                  </tr>
                );
              })}
              {soldForMargin.length === 0 && (
                <tr><td colSpan={7} className="px-5 py-10 text-center text-sm text-muted-foreground">No sold quotes match the current filters</td></tr>
              )}
              {soldForMargin.length > 50 && (
                <tr><td colSpan={7} className="px-5 py-3 text-center text-xs text-muted-foreground">+ {soldForMargin.length - 50} more</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Store performance */}
      <Card className="overflow-hidden">
        <div className="px-5 py-3.5 border-b flex items-center gap-2">
          <Users className="w-4 h-4 text-primary" />
          <h2 className="font-semibold text-sm">Store Performance</h2>
        </div>
        <div className="overflow-x-auto">
          {storeStats.length === 0 ? (
            <p className="px-5 py-10 text-sm text-muted-foreground text-center">No store data available for the current filters</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-muted/40">
                <tr>
                  <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Store</th>
                  <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Quotes</th>
                  <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Sold</th>
                  <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Conv %</th>
                  <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Revenue</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {storeStats.map(s => {
                  const c = s.quotes > 0 ? Math.round(s.sold / s.quotes * 100) : 0;
                  return (
                    <tr key={s.name} className="hover:bg-muted/20 transition-colors">
                      <td className="px-5 py-2.5 font-medium">{s.name}</td>
                      <td className="text-right px-4 py-2.5">{s.quotes}</td>
                      <td className="text-right px-4 py-2.5 font-medium text-emerald-600">{s.sold}</td>
                      <td className="text-right px-4 py-2.5">
                        <span className={c >= 30 ? 'text-emerald-600 font-semibold' : c >= 15 ? 'text-amber-600' : 'text-red-500'}>{c}%</span>
                      </td>
                      <td className="text-right px-4 py-2.5 font-semibold">{formatCurrency(s.revenue)}</td>
                      <td className="text-right px-4 py-2.5">
                        <Button variant="ghost" size="sm" onClick={() => navigate('/quotes')} className="h-7 text-xs gap-1">Quotes <ArrowRight className="w-3 h-3" /></Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </Card>
    </div>
  );
}