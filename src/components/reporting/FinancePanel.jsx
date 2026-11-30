import React, { useMemo, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatCurrency } from '@/lib/reportingCurrency';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend, PieChart, Pie, Cell } from 'recharts';
import { CheckCircle2, Clock, AlertCircle, X, Wrench, Users, TrendingUp, Search, ChevronRight } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { exportToExcel } from '@/lib/exportExcel';
import ExcelExportButton from './ExcelExportButton';
import useSubcontractorFinance from '@/lib/useSubcontractorFinance';
import SubcontractorKpiDialog from './SubcontractorKpiDialog';
import PaymentKpiDialog from './PaymentKpiDialog';
import { formatPersonName } from '@/lib/displayName';

function PaymentStatusBadge({ received, outstanding }) {
  if (outstanding <= 0) {
    return <span className="flex items-center gap-1 text-emerald-600 text-xs font-medium"><CheckCircle2 className="w-3.5 h-3.5" /> Paid</span>;
  }
  if (received > 0) {
    return <span className="flex items-center gap-1 text-amber-600 text-xs font-medium"><Clock className="w-3.5 h-3.5" /> Partial</span>;
  }
  return <span className="flex items-center gap-1 text-red-500 text-xs font-medium"><AlertCircle className="w-3.5 h-3.5" /> Unpaid</span>;
}

export default function FinancePanel({ soldQuotes, reportMap, combinedRows, allServiceLines = [] }) {
  const [selectedRenoType, setSelectedRenoType] = useState(null);

  // Payment Tracking filters
  const [ptSearch, setPtSearch] = useState('');
  const [ptStatus, setPtStatus] = useState('all');
  // Payment stage collected: p1 / p2 / p3 received, or settled in full.
  const [ptStage, setPtStage] = useState('all');
  const [ptReno, setPtReno] = useState('all');
  const [ptRep, setPtRep] = useState('all');

  // Restrict service lines to the filtered sold-quotes set so the
  // subcontractor / installer analytics respect the global region + date filter.
  const soldQuoteIds = useMemo(() => new Set(soldQuotes.map(q => q.id)), [soldQuotes]);
  const filteredServiceLines = useMemo(
    () => allServiceLines.filter(s => s.quote_id && soldQuoteIds.has(s.quote_id)),
    [allServiceLines, soldQuoteIds]
  );

  // Subcontractor finance: contracted cost, paid out and still owing.
  const { rows: subcontractorRows, totals: subcontractorTotals } = useSubcontractorFinance(soldQuoteIds);
  // Which subcontractor KPI card is expanded into its job-level detail.
  const [subKpi, setSubKpi] = useState(null);
  // Which cash-flow KPI card is expanded into its job-level detail.
  const [payKpi, setPayKpi] = useState(null);

  // Installer/Subcontractor analytics
  const installerAnalytics = useMemo(() => {
    const tradeBreakdown = {};
    const installerByTrade = {};
    
    filteredServiceLines.forEach(item => {
      if (!item.assigned_contractor_name || !item.quote_id) return;
      const trade = item.assigned_contractor_trade || 'Labour';
      const contractor = item.assigned_contractor_name;
      
      if (!tradeBreakdown[trade]) {
        tradeBreakdown[trade] = { trade, cost: 0, jobs: 0, contractors: new Set() };
      }
      tradeBreakdown[trade].contractors.add(contractor);
      const prices = item.scope_labour_prices || {};
      const cost = (prices[trade] || 0) * (item.quantity || 1);
      tradeBreakdown[trade].cost += cost;
      tradeBreakdown[trade].jobs += 1;
      
      if (!installerByTrade[trade]) installerByTrade[trade] = new Set();
      installerByTrade[trade].add(contractor);
    });
    
    return {
      byTrade: Object.values(tradeBreakdown),
      totalInstallers: new Set(Object.values(installerByTrade).flatMap(s => Array.from(s))).size,
    };
  }, [filteredServiceLines]);

  const filteredQuotes = useMemo(() => {
    if (!selectedRenoType) return [];
    return soldQuotes.filter(q => q.renovation_type === selectedRenoType);
  }, [selectedRenoType, soldQuotes]);

  // Payment tracking: mirror PaymentSummary logic so the Reporting finance
  // view stays in sync with the Payment Summary page. Only payments that have
  // a date are counted as received (collected); undated amounts are pending.
  // Add-on contracts are included as their own rows.
  const paymentRows = useMemo(() => {
    return soldQuotes.map(q => {
      const r = reportMap[q.id] || {};
      const p1 = r.payment_1_amount || 0;
      const p2 = r.payment_2_amount || 0;
      const p3 = r.payment_3_amount || 0;
      const received = (r.payment_1_date ? p1 : 0) + (r.payment_2_date ? p2 : 0) + (r.payment_3_date ? p3 : 0);
      const totalDefined = p1 + p2 + p3;
      const allInstallmentsPaid = totalDefined > 0 &&
        (!p1 || r.payment_1_date) && (!p2 || r.payment_2_date) && (!p3 || r.payment_3_date);
      const outstanding = allInstallmentsPaid ? 0 : (q.total || 0) - received;
      return { ...q, p1, p2, p3, received, outstanding, report: r };
    }).sort((a, b) => b.outstanding - a.outstanding);
  }, [soldQuotes, reportMap]);

  // Cash flow KPIs
  const cashFlowKPIs = useMemo(() => {
    const totalProjected = soldQuotes.reduce((s, q) => s + (q.subtotal || q.total || 0), 0);
    const totalReceived = paymentRows.reduce((s, r) => s + r.received, 0);
    const totalOutstanding = paymentRows.reduce((s, r) => s + Math.max(r.outstanding, 0), 0);
    const fullyPaid = paymentRows.filter(r => r.outstanding <= 0).length;
    const partial = paymentRows.filter(r => r.received > 0 && r.outstanding > 0).length;
    const unpaid = paymentRows.filter(r => r.received <= 0).length;
    return { totalProjected, totalReceived, totalOutstanding, fullyPaid, partial, unpaid };
  }, [paymentRows, soldQuotes]);

  // Revenue vs Cost by renovation type
  const renoComparison = useMemo(() => {
    const map = {};
    combinedRows.forEach(r => {
      const type = r.renovation_type || 'Other';
      if (!map[type]) map[type] = { type, revenue: 0, costs: 0, profit: 0 };
      map[type].revenue += r.subtotal || r.total || 0;
      map[type].costs += r.totalCosts + r.hdFee;
      map[type].profit += r.profit;
    });
    return Object.values(map).sort((a, b) => b.revenue - a.revenue);
  }, [combinedRows]);

  // Filter options derived from the full payment-rows set
  const renoOptions = useMemo(() => {
    const set = new Set();
    paymentRows.forEach(r => { if (r.renovation_type) set.add(r.renovation_type); });
    return Array.from(set).sort();
  }, [paymentRows]);

  const repOptions = useMemo(() => {
    const set = new Set();
    paymentRows.forEach(r => { if (r.sales_rep_name) set.add(r.sales_rep_name); });
    return Array.from(set).sort();
  }, [paymentRows]);

  // Payment Tracking rows after applying the filter bar
  const filteredPaymentRows = useMemo(() => {
    const q = ptSearch.trim().toLowerCase();
    return paymentRows.filter(r => {
      if (ptStatus === 'paid' && r.outstanding > 0) return false;
      if (ptStatus === 'partial' && !(r.received > 0 && r.outstanding > 0)) return false;
      if (ptStatus === 'unpaid' && r.received > 0) return false;
      if (ptStage !== 'all') {
        const p1Received = !!r.report.payment_1_date;
        const p2Received = !!r.report.payment_2_date;
        const p3Received = !!r.report.payment_3_date;
        if (ptStage === 'p1' && !p1Received) return false;
        if (ptStage === 'p2' && !p2Received) return false;
        if (ptStage === 'p3' && !p3Received) return false;
        if (ptStage === 'full' && r.outstanding > 0) return false;
      }
      if (ptReno !== 'all' && r.renovation_type !== ptReno) return false;
      if (ptRep !== 'all' && r.sales_rep_name !== ptRep) return false;
      if (q) {
        const hay = `${r.quote_number || ''} ${r.customer_name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [paymentRows, ptSearch, ptStatus, ptStage, ptReno, ptRep]);

  const ptFiltersActive = ptSearch || ptStatus !== 'all' || ptStage !== 'all' || ptReno !== 'all' || ptRep !== 'all';

  const exportPaymentTracking = () => {
    const headers = ['Quote #', 'Customer', 'Status', 'Total', 'Payment 1', 'Date', 'Payment 2', 'Date', 'Payment 3', 'Date', 'Received', 'Outstanding', 'Payment Status'];
    const rows = filteredPaymentRows.map(r => [
      r.quote_number, r.customer_name, r.status, r.total,
      r.p1 || 0, r.report.payment_1_date || '',
      r.p2 || 0, r.report.payment_2_date || '',
      r.p3 || 0, r.report.payment_3_date || '',
      r.received, r.outstanding > 0 ? r.outstanding : 0,
      r.outstanding <= 0 ? 'Paid' : r.received > 0 ? 'Partial' : 'Unpaid',
    ]);
    exportToExcel('payment-tracking', [{ name: 'Payment Tracking', headers, rows }]);
  };

  const exportSubcontractorCosts = () => {
    const headers = ['Subcontractor', 'Trade', 'Trades Priced', 'Jobs', 'Contracted', 'Paid', 'Balance Owing'];
    const rows = subcontractorRows.map(c => [
      c.name,
      c.trade || '',
      Object.entries(c.trades).map(([t, v]) => `${t}: ${formatCurrency(v)}`).join('; '),
      c.jobCount, c.contracted, c.paid, c.balance,
    ]);
    exportToExcel('subcontractor-report', [{ name: 'Subcontractors', headers, rows }]);
  };

  return (
    <div className="space-y-6">
      {/* Cash Flow KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        <Card className="p-5">
          <p className="text-xs text-muted-foreground mb-1">Total Projected Revenue</p>
          <p className="text-xl font-bold">{formatCurrency(cashFlowKPIs.totalProjected)}</p>
          <p className="text-xs text-muted-foreground mt-1">From {soldQuotes.length} sold quotes</p>
        </Card>
        <Card
          className="p-5 cursor-pointer transition-shadow hover:shadow-md hover:border-primary/40"
          onClick={() => setPayKpi('received')}
        >
          <div className="flex items-start justify-between">
            <p className="text-xs text-muted-foreground mb-1">Payments Received</p>
            <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
          </div>
          <p className="text-xl font-bold text-emerald-600">{formatCurrency(cashFlowKPIs.totalReceived)}</p>
          <p className="text-xs text-muted-foreground mt-1">
            {cashFlowKPIs.totalProjected > 0
              ? `${((cashFlowKPIs.totalReceived / cashFlowKPIs.totalProjected) * 100).toFixed(1)}% collected`
              : '0% collected'}
          </p>
        </Card>
        <Card
          className="p-5 col-span-2 lg:col-span-1 cursor-pointer transition-shadow hover:shadow-md hover:border-primary/40"
          onClick={() => setPayKpi('outstanding')}
        >
          <div className="flex items-start justify-between">
            <p className="text-xs text-muted-foreground mb-1">Outstanding Balance</p>
            <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
          </div>
          <p className="text-xl font-bold text-amber-600">{formatCurrency(cashFlowKPIs.totalOutstanding)}</p>
          <p className="text-xs text-muted-foreground mt-1">
            {cashFlowKPIs.fullyPaid} paid · {cashFlowKPIs.partial} partial · {cashFlowKPIs.unpaid} unpaid
          </p>
        </Card>
        <Card
          className="p-5 cursor-pointer transition-shadow hover:shadow-md hover:border-primary/40"
          onClick={() => setSubKpi('contracted')}
        >
          <div className="flex items-start justify-between">
            <p className="text-xs text-muted-foreground mb-1">Subcontractor Costs</p>
            <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
          </div>
          <p className="text-xl font-bold">{formatCurrency(subcontractorTotals.contracted)}</p>
          <p className="text-xs text-muted-foreground mt-1">
            Across {subcontractorTotals.count} subcontractor{subcontractorTotals.count !== 1 ? 's' : ''}
          </p>
        </Card>
        <Card
          className="p-5 cursor-pointer transition-shadow hover:shadow-md hover:border-primary/40"
          onClick={() => setSubKpi('paid')}
        >
          <div className="flex items-start justify-between">
            <p className="text-xs text-muted-foreground mb-1">Paid to Subcontractors</p>
            <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
          </div>
          <p className="text-xl font-bold text-emerald-600">{formatCurrency(subcontractorTotals.paid)}</p>
          <p className="text-xs text-muted-foreground mt-1">
            {subcontractorTotals.contracted > 0
              ? `${((subcontractorTotals.paid / subcontractorTotals.contracted) * 100).toFixed(1)}% of contracted cost`
              : 'No subcontractor cost yet'}
          </p>
        </Card>
        <Card
          className="p-5 cursor-pointer transition-shadow hover:shadow-md hover:border-primary/40"
          onClick={() => setSubKpi('balance')}
        >
          <div className="flex items-start justify-between">
            <p className="text-xs text-muted-foreground mb-1">Owed to Subcontractors</p>
            <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
          </div>
          <p className="text-xl font-bold text-amber-600">{formatCurrency(subcontractorTotals.balance)}</p>
          <p className="text-xs text-muted-foreground mt-1">
            {subcontractorTotals.owingCount} subcontractor{subcontractorTotals.owingCount !== 1 ? 's' : ''} with a balance
          </p>
        </Card>
      </div>

      {/* Revenue vs Cost chart */}
      <Card className="p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold">Revenue vs. Costs by Renovation Type (Sold)</h3>
          {selectedRenoType && (
            <Button variant="outline" size="sm" onClick={() => setSelectedRenoType(null)} className="gap-1 h-7 text-xs">
              <X className="w-3 h-3" /> Clear filter
            </Button>
          )}
        </div>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={renoComparison} margin={{ left: 8, right: 16, bottom: 40 }}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="type" tick={{ fontSize: 10 }} angle={-25} textAnchor="end" />
            <YAxis tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
            <Tooltip formatter={v => formatCurrency(v)} />
            <Legend />
            <Bar dataKey="revenue" name="Revenue (Pre-Tax)" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} onClick={(data) => setSelectedRenoType(data.type)} style={{ cursor: 'pointer' }} />
            <Bar dataKey="costs" name="Total Costs" fill="#f59e0b" radius={[4, 4, 0, 0]} onClick={(data) => setSelectedRenoType(data.type)} style={{ cursor: 'pointer' }} />
            <Bar dataKey="profit" name="Profit" fill="#10b981" radius={[4, 4, 0, 0]} onClick={(data) => setSelectedRenoType(data.type)} style={{ cursor: 'pointer' }} />
          </BarChart>
        </ResponsiveContainer>
      </Card>

      {/* Subcontractor & Installer Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Wrench className="w-4 h-4 text-slate-500" />
              <h3 className="text-sm font-semibold">Subcontractor Report</h3>
            </div>
            <div className="flex items-center gap-3">
              <ExcelExportButton onClick={exportSubcontractorCosts} count={subcontractorRows.length} className="h-7 text-xs" />
              <div className="text-right">
                <p className="text-xs text-muted-foreground">Owing</p>
                <p className="text-sm font-bold text-amber-600">{formatCurrency(subcontractorTotals.balance)}</p>
              </div>
            </div>
          </div>
          {subcontractorRows.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">No subcontractor assignments found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b text-muted-foreground bg-muted/30">
                    <th className="text-left py-2 px-3 font-medium">Subcontractor</th>
                    <th className="text-center py-2 px-3 font-medium">Trades</th>
                    <th className="text-right py-2 px-3 font-medium">Jobs</th>
                    <th className="text-right py-2 px-3 font-medium">Contracted</th>
                    <th className="text-right py-2 px-3 font-medium">Paid</th>
                    <th className="text-right py-2 px-3 font-medium">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {subcontractorRows.map((c) => (
                    <tr key={c.name} className="border-b hover:bg-muted/20 transition-colors">
                      <td className="py-2 px-3 font-medium">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span>{c.name}</span>
                          {c.isActive === false && (
                            <span className="text-[10px] font-medium px-1.5 py-0 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                              Inactive
                            </span>
                          )}
                        </div>
                        {c.trade && (
                          <span className="block text-[11px] text-muted-foreground font-normal">{c.trade}</span>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        <div className="flex gap-1 flex-wrap justify-center">
                          {Object.entries(c.trades).map(([trade, cost]) => (
                            <span key={trade} className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-medium">
                              {trade}: {formatCurrency(cost)}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right text-muted-foreground">{c.jobCount}</td>
                      <td className="py-2 px-3 text-right">{formatCurrency(c.contracted)}</td>
                      <td className="py-2 px-3 text-right text-emerald-600">{formatCurrency(c.paid)}</td>
                      <td className={`py-2 px-3 text-right font-semibold ${c.balance > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                        {c.balance > 0 ? formatCurrency(c.balance) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t bg-muted/30 font-semibold">
                    <td className="py-2 px-3">Total</td>
                    <td className="py-2 px-3"></td>
                    <td className="py-2 px-3 text-right text-muted-foreground font-normal">{subcontractorTotals.count}</td>
                    <td className="py-2 px-3 text-right">{formatCurrency(subcontractorTotals.contracted)}</td>
                    <td className="py-2 px-3 text-right text-emerald-600">{formatCurrency(subcontractorTotals.paid)}</td>
                    <td className="py-2 px-3 text-right text-amber-600">{formatCurrency(subcontractorTotals.balance)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-slate-500" />
              <h3 className="text-sm font-semibold">Installer Workforce Analytics</h3>
            </div>
            <div className="text-right">
              <p className="text-xs text-muted-foreground">Active Installers</p>
              <p className="text-sm font-bold text-primary">{installerAnalytics.totalInstallers}</p>
            </div>
          </div>
          {installerAnalytics.byTrade.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">No installer data available.</p>
          ) : (
            <div className="space-y-3">
              <ResponsiveContainer width="100%" height={180}>
                <BarChart data={installerAnalytics.byTrade} margin={{ left: 8, right: 16, bottom: 40 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="trade" tick={{ fontSize: 10 }} angle={-25} textAnchor="end" />
                  <YAxis tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={v => formatCurrency(v)} />
                  <Bar dataKey="cost" name="Total Cost" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
              <div className="grid grid-cols-2 gap-3 mt-4">
                {installerAnalytics.byTrade.map(t => (
                  <div key={t.trade} className="p-3 rounded-lg bg-muted/30 border">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-semibold text-muted-foreground">{t.trade}</span>
                      <span className="text-xs text-primary font-medium">{t.contractors.size} installers</span>
                    </div>
                    <p className="text-sm font-bold text-foreground">{formatCurrency(t.cost)}</p>
                    <p className="text-xs text-muted-foreground mt-1">{t.jobs} assignments</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Filtered Quotes Dialog */}
      <Dialog open={!!selectedRenoType} onOpenChange={() => setSelectedRenoType(null)}>
        <DialogContent className="max-w-4xl max-h-[80vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between">
              <span>Quotes — {selectedRenoType}</span>
              <Button variant="ghost" size="sm" onClick={() => setSelectedRenoType(null)} className="h-6 w-6 p-0"><X className="w-4 h-4" /></Button>
            </DialogTitle>
          </DialogHeader>
          <div className="overflow-y-auto flex-1 mt-4">
            {filteredQuotes.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">No quotes found for this renovation type.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-background">
                  <tr className="border-b">
                    <th className="text-left py-2 px-3 text-muted-foreground font-medium">Quote #</th>
                    <th className="text-left py-2 px-3 text-muted-foreground font-medium">Customer</th>
                    <th className="text-left py-2 px-3 text-muted-foreground font-medium">Sales Rep</th>
                    <th className="text-right py-2 px-3 text-muted-foreground font-medium">Total</th>
                    <th className="text-right py-2 px-3 text-muted-foreground font-medium">Revenue</th>
                    <th className="text-right py-2 px-3 text-muted-foreground font-medium">Costs</th>
                    <th className="text-right py-2 px-3 text-muted-foreground font-medium">Profit</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredQuotes.map((q, idx) => {
                    const row = combinedRows.find(r => r.id === q.id);
                    return (
                      <tr key={q.id} className={`border-b last:border-0 ${idx % 2 === 0 ? '' : 'bg-muted/20'}`}>
                        <td className="py-2 px-3 font-mono">{q.quote_number}</td>
                        <td className="py-2 px-3 font-medium">{q.customer_name}</td>
                        <td className="py-2 px-3 text-muted-foreground">{formatPersonName(q.sales_rep_name) || '—'}</td>
                        <td className="py-2 px-3 text-right font-semibold">{formatCurrency(q.total)}</td>
                        <td className="py-2 px-3 text-right">{formatCurrency(row?.subtotal || 0)}</td>
                        <td className="py-2 px-3 text-right text-amber-600">{formatCurrency((row?.totalCosts || 0) + (row?.hdFee || 0))}</td>
                        <td className={`py-2 px-3 text-right font-semibold ${row?.profit >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>{formatCurrency(row?.profit || 0)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
          <div className="mt-4 pt-4 border-t flex justify-between items-center">
            <p className="text-sm text-muted-foreground">{filteredQuotes.length} quote{filteredQuotes.length !== 1 ? 's' : ''}</p>
            <Button onClick={() => setSelectedRenoType(null)}>Close</Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Payment Tracking Table */}
      <Card className="p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold">
            Payment Tracking — Sold Quotes
            <span className="ml-2 text-xs text-muted-foreground font-normal">
              {filteredPaymentRows.length} of {paymentRows.length}
            </span>
          </h3>
          <ExcelExportButton onClick={exportPaymentTracking} count={filteredPaymentRows.length} className="h-7 text-xs" />
        </div>

        {/* Filter bar */}
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
            <Input
              value={ptSearch}
              onChange={e => setPtSearch(e.target.value)}
              placeholder="Search quote # or customer…"
              className="h-8 w-56 pl-8 text-xs"
            />
          </div>
          <Select value={ptStatus} onValueChange={setPtStatus}>
            <SelectTrigger className="h-8 w-36 text-xs"><SelectValue placeholder="Payment status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="paid">Paid</SelectItem>
              <SelectItem value="partial">Partial</SelectItem>
              <SelectItem value="unpaid">Unpaid</SelectItem>
            </SelectContent>
          </Select>
          <Select value={ptStage} onValueChange={setPtStage}>
            <SelectTrigger className="h-8 w-44 text-xs"><SelectValue placeholder="Payment stage" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All payment stages</SelectItem>
              <SelectItem value="p1">P1 received</SelectItem>
              <SelectItem value="p2">P2 received</SelectItem>
              <SelectItem value="p3">P3 received</SelectItem>
              <SelectItem value="full">Paid in full</SelectItem>
            </SelectContent>
          </Select>
          <Select value={ptReno} onValueChange={setPtReno}>
            <SelectTrigger className="h-8 w-44 text-xs"><SelectValue placeholder="Renovation type" /></SelectTrigger>
            <SelectContent className="max-h-[60vh]">
              <SelectItem value="all">All renovation types</SelectItem>
              {renoOptions.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={ptRep} onValueChange={setPtRep}>
            <SelectTrigger className="h-8 w-40 text-xs"><SelectValue placeholder="Sales rep" /></SelectTrigger>
            <SelectContent className="max-h-[60vh]">
              <SelectItem value="all">All sales reps</SelectItem>
              {repOptions.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
            </SelectContent>
          </Select>
          {ptFiltersActive && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => { setPtSearch(''); setPtStatus('all'); setPtStage('all'); setPtReno('all'); setPtRep('all'); }}
              className="h-8 text-xs gap-1"
            >
              <X className="w-3 h-3" /> Clear
            </Button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b text-muted-foreground bg-muted/30">
                <th className="text-left py-2 px-3 font-medium">Quote #</th>
                <th className="text-left py-2 px-3 font-medium">Customer</th>
                <th className="text-left py-2 px-3 font-medium">Status</th>
                <th className="text-right py-2 px-3 font-medium">Total</th>
                <th className="text-right py-2 px-3 font-medium">Payment 1</th>
                <th className="text-left py-2 px-3 font-medium">Date</th>
                <th className="text-right py-2 px-3 font-medium">Payment 2</th>
                <th className="text-left py-2 px-3 font-medium">Date</th>
                <th className="text-right py-2 px-3 font-medium">Payment 3</th>
                <th className="text-left py-2 px-3 font-medium">Date</th>
                <th className="text-right py-2 px-3 font-medium">Received</th>
                <th className="text-right py-2 px-3 font-medium">Outstanding</th>
                <th className="text-left py-2 px-3 font-medium">Payment Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredPaymentRows.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-8 text-center text-muted-foreground">
                    No quotes match the current filters.
                  </td>
                </tr>
              ) : filteredPaymentRows.map(row => (
                <tr key={row.id} className="border-b hover:bg-muted/20 transition-colors">
                  <td className="py-2 px-3 font-mono">{row.quote_number}</td>
                  <td className="py-2 px-3 font-medium">{row.customer_name}</td>
                  <td className="py-2 px-3">
                    <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${
                      row.status === 'Sold Paid in Full' ? 'bg-purple-50 text-purple-700' : 'bg-emerald-50 text-emerald-700'
                    }`}>{row.status}</span>
                  </td>
                  <td className="py-2 px-3 text-right font-semibold">{formatCurrency(row.total)}</td>
                  <td className="py-2 px-3 text-right">{row.p1 > 0 ? formatCurrency(row.p1) : '—'}</td>
                  <td className="py-2 px-3 text-muted-foreground">{row.report.payment_1_date || '—'}</td>
                  <td className="py-2 px-3 text-right">{row.p2 > 0 ? formatCurrency(row.p2) : '—'}</td>
                  <td className="py-2 px-3 text-muted-foreground">{row.report.payment_2_date || '—'}</td>
                  <td className="py-2 px-3 text-right">{row.p3 > 0 ? formatCurrency(row.p3) : '—'}</td>
                  <td className="py-2 px-3 text-muted-foreground">{row.report.payment_3_date || '—'}</td>
                  <td className="py-2 px-3 text-right text-emerald-600 font-medium">{formatCurrency(row.received)}</td>
                  <td className={`py-2 px-3 text-right font-semibold ${row.outstanding > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                    {row.outstanding > 0 ? formatCurrency(row.outstanding) : '—'}
                  </td>
                  <td className="py-2 px-3">
                    <PaymentStatusBadge received={row.received} outstanding={row.outstanding} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <PaymentKpiDialog
        open={!!payKpi}
        onOpenChange={(v) => { if (!v) setPayKpi(null); }}
        mode={payKpi}
        rows={paymentRows}
      />

      <SubcontractorKpiDialog
        open={!!subKpi}
        onOpenChange={(v) => { if (!v) setSubKpi(null); }}
        mode={subKpi}
        rows={subcontractorRows}
        totals={subcontractorTotals}
      />
    </div>
  );
}