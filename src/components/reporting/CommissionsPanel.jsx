import React, { useEffect, useMemo, useState } from 'react';
import { formatCurrency } from '@/lib/reportingCurrency';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { X } from 'lucide-react';
import CommissionDetailPanel from './CommissionDetailPanel';
import MonthlyCommissionsChart from './MonthlyCommissionsChart';
import ConsultantInvoicesPanel from '@/components/finance/ConsultantInvoicesPanel';
import { exportToExcel } from '@/lib/exportExcel';
import ExcelExportButton from './ExcelExportButton';
import { isAddOnQuote, resolveAddOnCommission } from '@/lib/commissionRollup';

const COLORS = [
  '#f97316', '#3b82f6', '#10b981', '#8b5cf6', '#f59e0b',
  '#ef4444', '#06b6d4', '#84cc16', '#ec4899', '#6366f1',
];

export default function CommissionsPanel({ soldQuotes, reportMap = {}, deductions = [], initialView = 'summary' }) {
  const [activeView, setActiveView] = useState(initialView);

  // Deep-link support: ?view=invoices (or ?view=detail) opens that sub-view
  // directly so the Finance Hub quick-access cards can target it.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const view = params.get('view');
    if (view === 'invoices' || view === 'detail') setActiveView(view);
  }, []);

  const [selectedYear, setSelectedYear] = useState(() => String(new Date().getFullYear()));
  const [selectedRep, setSelectedRep] = useState(null);
  const [selectedMonth, setSelectedMonth] = useState(null);
  const [kpiDialog, setKpiDialog] = useState(null);

  // Commissions are earned when a deal is SOLD — attribute by sold_date,
  // falling back to quote_date only when sold_date isn't set.
  const periodDate = (q) => q.sold_date || q.quote_date || '';

  // Map each rep's email → their display name (first non-empty name seen).
  // Deals sometimes have sales_rep_name blank while sales_rep_email is set;
  // keying reps by email and showing the name avoids lumping those deals into
  // an "Unknown" bucket, which undercounted the per-rep "Deals Sold" column.
  const nameByEmail = useMemo(() => {
    const m = {};
    soldQuotes.forEach(q => {
      const email = q.sales_rep_email;
      if (!email) return;
      if (!m[email] && q.sales_rep_name) m[email] = q.sales_rep_name;
    });
    return m;
  }, [soldQuotes]);

  const repDisplayName = (q) => {
    const email = q.sales_rep_email;
    if (email) return nameByEmail[email] || email;
    return q.sales_rep_name || 'Unknown';
  };

  const parentById = useMemo(() => {
    const m = {};
    soldQuotes.forEach(q => { if (q.id) m[q.id] = q; });
    return m;
  }, [soldQuotes]);

  // An AFS / add-on contract earns its own commission and is paid on its own
  // row in the detailed breakdown, so the summary counts that amount too —
  // it is never folded into the main contract's payout.
  const rolledCommission = (q) => {
    if (isAddOnQuote(q)) return resolveAddOnCommission(q, parentById[q.parent_quote_id]);
    return q.commission_amount || 0;
  };

  // Sum deductions per quote so net commission = commission_amount - deductions.
  const deductionByQuote = useMemo(() => {
    const m = {};
    deductions.forEach(d => { if (d.quote_id) m[d.quote_id] = (m[d.quote_id] || 0) + (d.amount || 0); });
    return m;
  }, [deductions]);

  const filteredCommissions = useMemo(() => {
    const filtered = soldQuotes.filter(q => rolledCommission(q) > 0);
    if (selectedRep) {
      return filtered.filter(q => repDisplayName(q) === selectedRep);
    }
    if (selectedMonth) {
      const monthKey = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
      return filtered.filter(q => periodDate(q)?.startsWith(monthKey));
    }
    return filtered;
  }, [soldQuotes, selectedRep, selectedMonth, selectedYear]);

  const availableYears = useMemo(() => {
    const years = new Set(soldQuotes.map(q => periodDate(q)?.slice(0, 4)).filter(Boolean));
    return [...years].sort((a, b) => b - a);
  }, [soldQuotes]);

  // Build month × rep commission matrix
  const { monthlyData, reps } = useMemo(() => {
    const repSet = new Set();
    const monthMap = {}; // { '2025-01': { repName: amount } }

    soldQuotes.forEach(q => {
      const pd = periodDate(q);
      if (!pd || pd.slice(0, 4) !== selectedYear) return;
      const month = pd.slice(0, 7); // 'YYYY-MM'
      const rep = repDisplayName(q);
      const commission = rolledCommission(q);
      repSet.add(rep);
      if (!monthMap[month]) monthMap[month] = {};
      monthMap[month][rep] = (monthMap[month][rep] || 0) + commission;
    });

    const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthlyData = Array.from({ length: 12 }, (_, i) => {
      const key = `${selectedYear}-${String(i + 1).padStart(2, '0')}`;
      const entry = { month: MONTH_LABELS[i], ...(monthMap[key] || {}) };
      return entry;
    });

    return { monthlyData, reps: [...repSet].sort() };
  }, [soldQuotes, selectedYear]);

  // Per-rep totals for the selected year
  const repTotals = useMemo(() => {
    const map = {};
    soldQuotes.forEach(q => {
      const pd = periodDate(q);
      if (!pd || pd.slice(0, 4) !== selectedYear) return;
      const key = q.sales_rep_email || q.sales_rep_name || 'Unknown';
      const ded = deductionByQuote[q.id] || 0;
      if (!map[key]) map[key] = { rep: repDisplayName(q), total: 0, count: 0, deductions: 0, net: 0 };
      map[key].total += rolledCommission(q);
      map[key].deductions += ded;
      // An add-on is a change order on an existing deal, not a deal of its own.
      if (!isAddOnQuote(q)) map[key].count += 1;
    });
    Object.values(map).forEach(r => { r.net = r.total - r.deductions; });
    return Object.values(map).sort((a, b) => b.total - a.total);
  }, [soldQuotes, selectedYear, parentById]);

  // Yearly KPI totals for the clickable KPI cards. Includes paid-out and
  // balance-owing so finance can see exactly where the money sits.
  const yearlyKpis = useMemo(() => {
    let totalCommission = 0;
    let totalDeductions = 0;
    let dealsCount = 0;
    let paidOut = 0;
    let verifiedCommission = 0;

    soldQuotes.forEach(q => {
      const pd = periodDate(q);
      if (!pd || pd.slice(0, 4) !== selectedYear) return;
      dealsCount += 1;
      const commission = rolledCommission(q);
      if (commission <= 0) return;
      const ded = deductionByQuote[q.id] || 0;
      totalCommission += commission;
      totalDeductions += ded;

      const report = reportMap[q.id] || {};
      const payments = [report.payment_1_amount || 0, report.payment_2_amount || 0, report.payment_3_amount || 0];
      const paymentTotal = payments.reduce((s, p) => s + p, 0);

      let quoteVerified = 0;
      [1, 2, 3].forEach((k, i) => {
        const amount = report[`payment_${k}_amount`] || 0;
        const verified = report[`payment_${k}_verified`] || false;
        if (verified) {
          const share = paymentTotal > 0 && amount > 0
            ? (amount / paymentTotal) * commission
            : (i === 0 && paymentTotal === 0 ? commission : 0);
          quoteVerified += share;
        }
      });
      verifiedCommission += quoteVerified;
      paidOut += (report.commission_paid_1 || 0) + (report.commission_paid_2 || 0) + (report.commission_paid_3 || 0);
    });

    return {
      totalCommission,
      totalDeductions,
      netCommission: totalCommission - totalDeductions,
      dealsCount,
      paidOut,
      verifiedCommission,
      balanceOwing: verifiedCommission - paidOut,
    };
  }, [soldQuotes, selectedYear, deductionByQuote, reportMap]);

  // All commissioned quotes for the selected year, newest first — used by the
  // KPI detail dialog so every KPI card can drill into the same sorted list.
  const yearCommissions = useMemo(() => {
    return soldQuotes
      .filter(q => {
        const pd = periodDate(q);
        return pd && pd.slice(0, 4) === selectedYear && rolledCommission(q) > 0;
      })
      .sort((a, b) => (periodDate(b) || '').localeCompare(periodDate(a) || ''));
  }, [soldQuotes, selectedYear]);

  const quotePaidOut = (q) => {
    const r = reportMap[q.id] || {};
    return (r.commission_paid_1 || 0) + (r.commission_paid_2 || 0) + (r.commission_paid_3 || 0);
  };

  const quoteVerifiedCommission = (q) => {
    const r = reportMap[q.id] || {};
    const commission = rolledCommission(q);
    const payments = [r.payment_1_amount || 0, r.payment_2_amount || 0, r.payment_3_amount || 0];
    const paymentTotal = payments.reduce((s, p) => s + p, 0);
    let verified = 0;
    [1, 2, 3].forEach((k, i) => {
      const amount = r[`payment_${k}_amount`] || 0;
      if (r[`payment_${k}_verified`]) {
        verified += paymentTotal > 0 && amount > 0
          ? (amount / paymentTotal) * commission
          : (i === 0 && paymentTotal === 0 ? commission : 0);
      }
    });
    return verified;
  };

  // Filter the year's commissions based on which KPI was clicked.
  const kpiFiltered = useMemo(() => {
    if (!kpiDialog) return [];
    if (kpiDialog === 'deductions') return yearCommissions.filter(q => (deductionByQuote[q.id] || 0) > 0);
    if (kpiDialog === 'paid') return yearCommissions.filter(q => quotePaidOut(q) > 0);
    if (kpiDialog === 'balance') return yearCommissions.filter(q => quoteVerifiedCommission(q) - quotePaidOut(q) > 0.01);
    return yearCommissions;
  }, [kpiDialog, yearCommissions, deductionByQuote, reportMap]);

  const KPI_LABELS = {
    total: 'Total Commission Earned',
    deals: 'Deals Sold',
    deductions: 'Deductions / Chargebacks',
    net: 'Net Commission',
    paid: 'Commission Paid Out',
    balance: 'Balance Owing',
  };

  const exportRepSummary = () => {
    const headers = ['Sales Rep', 'Deals Sold', 'Total Commission', 'Deductions', 'Net Commission'];
    const rows = repTotals.map(r => [r.rep, r.count, r.total, r.deductions, r.net]);
    rows.push(['Total', repTotals.reduce((s, r) => s + r.count, 0), repTotals.reduce((s, r) => s + r.total, 0), repTotals.reduce((s, r) => s + r.deductions, 0), repTotals.reduce((s, r) => s + r.net, 0)]);
    exportToExcel(`commission-summary-${selectedYear}`, [{ name: 'Commission Summary', headers, rows }]);
  };

  const exportFilteredCommissions = () => {
    const headers = ['Quote #', 'Customer', 'Date', 'Renovation Type', 'Total', 'Commission', 'Deductions', 'Net'];
    const rows = filteredCommissions.map(q => {
      const ded = deductionByQuote[q.id] || 0;
      return [
        q.quote_number, q.customer_name, periodDate(q) || '', q.renovation_type || '',
        q.total, rolledCommission(q), ded, rolledCommission(q) - ded,
      ];
    });
    exportToExcel('commissions-detail', [{ name: 'Commissions', headers, rows }]);
  };

  return (
    <div className="space-y-6">
      {/* View toggle */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex gap-1 bg-muted rounded-lg p-1 w-fit">
          <button
            onClick={() => setActiveView('summary')}
            className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${activeView === 'summary' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
          >
            Summary
          </button>
          <button
            onClick={() => setActiveView('detail')}
            className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${activeView === 'detail' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
          >
            Detailed Breakdown
          </button>
          <button
            onClick={() => setActiveView('invoices')}
            className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${activeView === 'invoices' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
          >
            Consultant Invoices
          </button>
        </div>

        {activeView === 'summary' && (
        <div className="flex items-center gap-3">
        <label className="text-sm text-muted-foreground">Year</label>
        <Select value={selectedYear} onValueChange={setSelectedYear}>
          <SelectTrigger className="w-32 h-9 text-sm"><SelectValue /></SelectTrigger>
          <SelectContent>
            {availableYears.map(y => <SelectItem key={y} value={y}>{y}</SelectItem>)}
            {!availableYears.includes(selectedYear) && (
              <SelectItem value={selectedYear}>{selectedYear}</SelectItem>
            )}
          </SelectContent>
        </Select>
        </div>
        )}
      </div>

      {activeView === 'detail' && (
        <CommissionDetailPanel soldQuotes={soldQuotes} reportMap={reportMap} deductions={deductions} />
      )}

      {activeView === 'invoices' && (
        <ConsultantInvoicesPanel />
      )}

      {activeView === 'summary' && <>
      {/* KPI cards — click any card to drill into the detail list */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        {[
          { key: 'total', label: 'Total Commission Earned', value: formatCurrency(yearlyKpis.totalCommission), color: 'text-primary' },
          { key: 'deals', label: 'Deals Sold', value: yearlyKpis.dealsCount, color: 'text-foreground' },
          { key: 'deductions', label: 'Deductions / Chargebacks', value: formatCurrency(yearlyKpis.totalDeductions), color: 'text-red-600' },
          { key: 'net', label: 'Net Commission', value: formatCurrency(yearlyKpis.netCommission), color: 'text-primary' },
          { key: 'paid', label: 'Commission Paid Out', value: formatCurrency(yearlyKpis.paidOut), color: 'text-blue-600' },
          { key: 'balance', label: 'Balance Owing', value: formatCurrency(yearlyKpis.balanceOwing), color: 'text-amber-600' },
        ].map(kpi => (
          <Card
            key={kpi.key}
            className="p-4 cursor-pointer hover:shadow-md hover:border-primary/30 transition-all"
            onClick={() => setKpiDialog(kpi.key)}
          >
            <div className="text-xs text-muted-foreground mb-1">{kpi.label}</div>
            <div className={`text-xl font-bold ${kpi.color}`}>{kpi.value}</div>
          </Card>
        ))}
      </div>

      {/* Monthly composed chart */}
      <MonthlyCommissionsChart
        monthlyData={monthlyData}
        reps={reps}
        selectedYear={selectedYear}
        onSelectRep={(rep) => { setSelectedRep(rep); setSelectedMonth(null); }}
      />
      {(selectedRep || selectedMonth) && (
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={() => { setSelectedRep(null); setSelectedMonth(null); }} className="gap-1 h-7 text-xs">
            <X className="w-3 h-3" /> Clear filter
          </Button>
        </div>
      )}

      {/* Filtered Commissions Dialog */}
      <Dialog open={!!selectedRep || !!selectedMonth} onOpenChange={() => { setSelectedRep(null); setSelectedMonth(null); }}>
        <DialogContent className="max-w-4xl max-h-[80vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between">
              <span>
                {selectedRep ? `Commissions — ${selectedRep}` : `Commissions — ${new Date(selectedYear, selectedMonth - 1).toLocaleString('default', { month: 'long' })} ${selectedYear}`}
              </span>
              <Button variant="ghost" size="sm" onClick={() => { setSelectedRep(null); setSelectedMonth(null); }} className="h-6 w-6 p-0"><X className="w-4 h-4" /></Button>
            </DialogTitle>
          </DialogHeader>
          <div className="overflow-y-auto flex-1 mt-4">
            {filteredCommissions.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">No commissions found.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-background">
                  <tr className="border-b">
                    <th className="text-left py-2 px-3 text-muted-foreground font-medium">Quote #</th>
                    <th className="text-left py-2 px-3 text-muted-foreground font-medium">Customer</th>
                    <th className="text-left py-2 px-3 text-muted-foreground font-medium">Date</th>
                    <th className="text-left py-2 px-3 text-muted-foreground font-medium">Renovation Type</th>
                    <th className="text-right py-2 px-3 text-muted-foreground font-medium">Total</th>
                    <th className="text-right py-2 px-3 text-muted-foreground font-medium">Commission</th>
                    <th className="text-right py-2 px-3 text-muted-foreground font-medium">Deductions</th>
                    <th className="text-right py-2 px-3 text-muted-foreground font-medium">Net</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCommissions.map((q, idx) => (
                    <tr key={q.id} className={`border-b last:border-0 ${idx % 2 === 0 ? '' : 'bg-muted/20'}`}>
                      <td className="py-2 px-3 font-mono">{q.quote_number}</td>
                      <td className="py-2 px-3 font-medium">{q.customer_name}</td>
                      <td className="py-2 px-3 text-muted-foreground">{periodDate(q) || '—'}</td>
                      <td className="py-2 px-3 text-muted-foreground">{q.renovation_type || '—'}</td>
                      <td className="py-2 px-3 text-right font-semibold">{formatCurrency(q.total)}</td>
                      <td className="py-2 px-3 text-right font-semibold text-primary">{formatCurrency(rolledCommission(q))}</td>
                      <td className="py-2 px-3 text-right font-semibold text-red-600">{formatCurrency(deductionByQuote[q.id] || 0)}</td>
                      <td className="py-2 px-3 text-right font-semibold">{formatCurrency(rolledCommission(q) - (deductionByQuote[q.id] || 0))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="mt-4 pt-4 border-t flex justify-between items-center gap-3">
            <p className="text-sm text-muted-foreground">{filteredCommissions.length} commission{filteredCommissions.length !== 1 ? 's' : ''}</p>
            <p className="text-sm font-semibold">Net Commission: {formatCurrency(filteredCommissions.reduce((sum, q) => sum + rolledCommission(q) - (deductionByQuote[q.id] || 0), 0))}</p>
            <div className="flex items-center gap-2">
              <ExcelExportButton onClick={exportFilteredCommissions} count={filteredCommissions.length} className="h-8 text-xs" />
              <Button onClick={() => { setSelectedRep(null); setSelectedMonth(null); }}>Close</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* KPI detail dialog */}
      <Dialog open={!!kpiDialog} onOpenChange={() => setKpiDialog(null)}>
        <DialogContent className="max-w-5xl max-h-[80vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between">
              <span>{kpiDialog ? `${KPI_LABELS[kpiDialog]} — ${selectedYear}` : ''}</span>
              <Button variant="ghost" size="sm" onClick={() => setKpiDialog(null)} className="h-6 w-6 p-0"><X className="w-4 h-4" /></Button>
            </DialogTitle>
          </DialogHeader>
          <div className="overflow-y-auto flex-1 mt-4">
            {kpiFiltered.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">No commissions found for this KPI in {selectedYear}.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-background">
                  <tr className="border-b">
                    <th className="text-left py-2 px-3 text-muted-foreground font-medium">Quote #</th>
                    <th className="text-left py-2 px-3 text-muted-foreground font-medium">Customer</th>
                    <th className="text-left py-2 px-3 text-muted-foreground font-medium">Date</th>
                    <th className="text-left py-2 px-3 text-muted-foreground font-medium hidden md:table-cell">Renovation Type</th>
                    <th className="text-right py-2 px-3 text-muted-foreground font-medium">Total</th>
                    <th className="text-right py-2 px-3 text-muted-foreground font-medium">Commission</th>
                    <th className="text-right py-2 px-3 text-muted-foreground font-medium">Deductions</th>
                    <th className="text-right py-2 px-3 text-muted-foreground font-medium">Net</th>
                    <th className="text-right py-2 px-3 text-muted-foreground font-medium">Paid Out</th>
                    <th className="text-right py-2 px-3 text-muted-foreground font-medium">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {kpiFiltered.map((q, idx) => {
                    const ded = deductionByQuote[q.id] || 0;
                    const paid = quotePaidOut(q);
                    const verified = quoteVerifiedCommission(q);
                    const balance = Math.max(0, verified - paid);
                    return (
                      <tr key={q.id} className={`border-b last:border-0 ${idx % 2 === 0 ? '' : 'bg-muted/20'}`}>
                        <td className="py-2 px-3 font-mono">{q.quote_number}</td>
                        <td className="py-2 px-3 font-medium">{q.customer_name}</td>
                        <td className="py-2 px-3 text-muted-foreground">{periodDate(q) || '—'}</td>
                        <td className="py-2 px-3 text-muted-foreground hidden md:table-cell">{q.renovation_type || '—'}</td>
                        <td className="py-2 px-3 text-right font-semibold">{formatCurrency(q.total)}</td>
                        <td className="py-2 px-3 text-right font-semibold text-primary">{formatCurrency(rolledCommission(q))}</td>
                        <td className="py-2 px-3 text-right font-semibold text-red-600">{formatCurrency(ded)}</td>
                        <td className="py-2 px-3 text-right font-semibold">{formatCurrency(rolledCommission(q) - ded)}</td>
                        <td className="py-2 px-3 text-right font-semibold text-blue-600">{formatCurrency(paid)}</td>
                        <td className="py-2 px-3 text-right font-semibold text-amber-600">{formatCurrency(balance)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
          <div className="mt-4 pt-4 border-t flex justify-between items-center gap-3">
            <p className="text-sm text-muted-foreground">{kpiFiltered.length} commission{kpiFiltered.length !== 1 ? 's' : ''}</p>
            <p className="text-sm font-semibold">Net: {formatCurrency(kpiFiltered.reduce((sum, q) => sum + rolledCommission(q) - (deductionByQuote[q.id] || 0), 0))}</p>
            <Button onClick={() => setKpiDialog(null)}>Close</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Per-rep summary table */}
      <Card className="p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold">Commission Summary — {selectedYear}</h3>
          <ExcelExportButton onClick={exportRepSummary} count={repTotals.length} className="h-7 text-xs" />
        </div>
        {repTotals.length === 0 ? (
          <p className="text-sm text-muted-foreground">No sold quotes found for {selectedYear}.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-2 pr-4 text-muted-foreground font-medium">Sales Rep</th>
                  <th className="text-right py-2 pr-4 text-muted-foreground font-medium">Deals Sold</th>
                  <th className="text-right py-2 pr-4 text-muted-foreground font-medium">Total Commission</th>
                  <th className="text-right py-2 pr-4 text-muted-foreground font-medium">Deductions</th>
                  <th className="text-right py-2 text-muted-foreground font-medium">Net Commission</th>
                </tr>
              </thead>
              <tbody>
                {repTotals.map((r, i) => (
                  <tr 
                    key={r.rep} 
                    className={`border-b last:border-0 ${i % 2 === 0 ? '' : 'bg-muted/30'} hover:bg-muted/50 cursor-pointer`}
                    onClick={() => setSelectedRep(r.rep)}
                  >
                    <td className="py-2 pr-4 font-medium">{r.rep}</td>
                    <td className="py-2 pr-4 text-right text-muted-foreground">{r.count}</td>
                    <td className="py-2 pr-4 text-right font-semibold text-primary">{formatCurrency(r.total)}</td>
                    <td className="py-2 pr-4 text-right font-semibold text-red-600">{formatCurrency(r.deductions)}</td>
                    <td className="py-2 text-right font-semibold">{formatCurrency(r.net)}</td>
                  </tr>
                ))}
                <tr className="border-t-2 font-bold">
                  <td className="py-2 pr-4">Total</td>
                  <td className="py-2 pr-4 text-right">{repTotals.reduce((s, r) => s + r.count, 0)}</td>
                  <td className="py-2 pr-4 text-right text-primary">{formatCurrency(repTotals.reduce((s, r) => s + r.total, 0))}</td>
                  <td className="py-2 pr-4 text-right text-red-600">{formatCurrency(repTotals.reduce((s, r) => s + r.deductions, 0))}</td>
                  <td className="py-2 text-right">{formatCurrency(repTotals.reduce((s, r) => s + r.net, 0))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>
      </>}
    </div>
  );
}