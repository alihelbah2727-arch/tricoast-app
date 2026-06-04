import React, { useMemo, useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { formatCurrency, formatDateISO } from '@/lib/quoteUtils';
import { DollarSign, TrendingUp, Users, FileText, CheckCircle2, AlertTriangle, Download, FolderDown } from 'lucide-react';
import { ResponsiveContainer, PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import ReportingKPICard from '@/components/reporting/ReportingKPICard';
import FinancePanel from '@/components/reporting/FinancePanel';
import CommissionsPanel from '@/components/reporting/CommissionsPanel';
import ContractorWorkloadPanel from '@/components/reporting/ContractorWorkloadPanel';
import LeadsReportingPanel from '@/components/reporting/LeadsReportingPanel';
import CostBreakdownCard from '@/components/reporting/CostBreakdownCard';
import ReportingTable from '@/components/reporting/ReportingTable';

const STATUS_COLORS = {
  'Pending': '#f59e0b',
  'Sent': '#3b82f6',
  'Sold': '#10b981',
  'Sold Paid in Full': '#059669',
};

export default function Reporting() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('sales');
  const [filterRegion, setFilterRegion] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterRep, setFilterRep] = useState('all');
  const [filterReno, setFilterReno] = useState('all');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [clickedFilter, setClickedFilter] = useState(null);
  const [showAllRows, setShowAllRows] = useState(false);
  const [showProjectExport, setShowProjectExport] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [exportingProject, setExportingProject] = useState(false);

  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['reporting-quotes'],
    queryFn: () => base44.entities.Quote.list('-created_date', 1000),
  });

  const { data: reports = [], isLoading: loadingReports } = useQuery({
    queryKey: ['reporting-reports'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 1000),
  });

  const { data: allServiceLines = [], isLoading: loadingServices } = useQuery({
    queryKey: ['reporting-service-lines'],
    queryFn: () => base44.entities.ServiceLineItem.list(),
  });

  const reportMap = useMemo(() => {
    const map = {};
    reports.forEach(r => { map[r.quote_id] = r; });
    return map;
  }, [reports]);

  const allRegions = useMemo(() => {
    const regions = quotes.map(q => q.region).filter(Boolean);
    const unique = [...new Set(regions)];
    unique.sort();
    return unique;
  }, [quotes]);

  const regionFilteredQuotes = useMemo(() => {
    if (filterRegion === 'all') return quotes;
    return quotes.filter(q => q.region === filterRegion);
  }, [quotes, filterRegion]);

  const soldQuotes = useMemo(() => {
    return regionFilteredQuotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');
  }, [regionFilteredQuotes]);

  const combinedRows = useMemo(() => {
    return soldQuotes.map(q => {
      const serviceLines = allServiceLines.filter(sl => sl.quote_id === q.id);
      const labour = serviceLines.reduce((sum, sl) => sum + (sl.scope_labour_prices?.Labour || 0), 0);
      const plumbing = serviceLines.reduce((sum, sl) => sum + (sl.scope_labour_prices?.Plumbing || 0), 0);
      const electrical = serviceLines.reduce((sum, sl) => sum + (sl.scope_labour_prices?.Electrical || 0), 0);
      const hvac = serviceLines.reduce((sum, sl) => sum + (sl.scope_labour_prices?.HVAC || 0), 0);
      const material = serviceLines.filter(sl => sl.category !== 'Custom').reduce((sum, sl) => sum + (sl.total_price || 0), 0);
      const hdFee = (q.total || 0) * 0.12;
      const additionalHdFee = (q.total || 0) * 0.0125;
      const profit = (q.subtotal || 0) - labour - plumbing - electrical - hvac - material - hdFee - additionalHdFee;
      const profitPct = (q.subtotal || 0) > 0 ? ((profit / q.subtotal) * 100) : 0;
      return {
        id: q.id,
        quote_number: q.quote_number,
        customer_name: q.customer_name,
        sales_rep_name: q.sales_rep_name,
        quote_date: q.quote_date,
        renovation_type: q.renovation_type,
        status: q.status,
        store_number: q.store_number,
        district: q.district,
        subtotal: q.subtotal || 0,
        total: q.total || 0,
        commission_amount: q.commission_amount || 0,
        labour, plumbing, electrical, hvac, material,
        hdFee, additionalHdFee, profit, profitPct,
        parent_quote_id: q.parent_quote_id,
      };
    });
  }, [soldQuotes, allServiceLines]);

  const allCombinedRows = useMemo(() => {
    return regionFilteredQuotes.map(q => {
      const serviceLines = allServiceLines.filter(sl => sl.quote_id === q.id);
      const labour = serviceLines.reduce((sum, sl) => sum + (sl.scope_labour_prices?.Labour || 0), 0);
      const plumbing = serviceLines.reduce((sum, sl) => sum + (sl.scope_labour_prices?.Plumbing || 0), 0);
      const electrical = serviceLines.reduce((sum, sl) => sum + (sl.scope_labour_prices?.Electrical || 0), 0);
      const hvac = serviceLines.reduce((sum, sl) => sum + (sl.scope_labour_prices?.HVAC || 0), 0);
      const material = serviceLines.filter(sl => sl.category !== 'Custom').reduce((sum, sl) => sum + (sl.total_price || 0), 0);
      const hdFee = (q.total || 0) * 0.12;
      const additionalHdFee = (q.total || 0) * 0.0125;
      const profit = (q.subtotal || 0) - labour - plumbing - electrical - hvac - material - hdFee - additionalHdFee;
      const profitPct = (q.subtotal || 0) > 0 ? ((profit / q.subtotal) * 100) : 0;
      return {
        id: q.id,
        quote_number: q.quote_number,
        customer_name: q.customer_name,
        sales_rep_name: q.sales_rep_name,
        quote_date: q.quote_date,
        renovation_type: q.renovation_type,
        status: q.status,
        store_number: q.store_number,
        district: q.district,
        subtotal: q.subtotal || 0,
        total: q.total || 0,
        commission_amount: q.commission_amount || 0,
        labour, plumbing, electrical, hvac, material,
        hdFee, additionalHdFee, profit, profitPct,
        parent_quote_id: q.parent_quote_id,
      };
    });
  }, [regionFilteredQuotes, allServiceLines]);

  useEffect(() => {
    setShowAllRows(false);
    setClickedFilter(null);
  }, [filterStatus, filterRep, filterReno, filterDateFrom, filterDateTo, activeTab]);

  const filteredRows = useMemo(() => {
    return allCombinedRows.filter(row => {
      if (filterStatus !== 'all' && row.status !== filterStatus) return false;
      if (filterRep !== 'all' && row.sales_rep_name !== filterRep) return false;
      if (filterReno !== 'all' && row.renovation_type !== filterReno) return false;
      if (filterDateFrom && row.quote_date && row.quote_date < filterDateFrom) return false;
      if (filterDateTo && row.quote_date && row.quote_date > filterDateTo) return false;
      if (clickedFilter) {
        if (clickedFilter.type === 'rep' && row.sales_rep_name !== clickedFilter.value) return false;
        if (clickedFilter.type === 'reno' && row.renovation_type !== clickedFilter.value) return false;
        if (clickedFilter.type === 'status' && row.status !== clickedFilter.value) return false;
      }
      return true;
    });
  }, [allCombinedRows, filterStatus, filterRep, filterReno, filterDateFrom, filterDateTo, clickedFilter]);

  const regionFilteredSoldQuotes = soldQuotes;

  const exportProjectSummaryCSV = async () => {
    if (!selectedProjectId) return;
    setExportingProject(true);

    const [services, materials] = await Promise.all([
      base44.entities.ServiceLineItem.filter({ quote_id: selectedProjectId }),
      base44.entities.MaterialLineItem.filter({ quote_id: selectedProjectId }),
    ]);

    const quote = quotes.find(q => q.id === selectedProjectId);
    const escape = v => `"${String(v ?? '').replace(/"/g, '""')}"`;

    const rows = [];

    rows.push(['PROJECT SUMMARY REPORT'].map(escape).join(','));
    rows.push(['Quote #', escape(quote?.quote_number || '')].join(','));
    rows.push(['Customer', escape(quote?.customer_name || '')].join(','));
    rows.push(['Sales Rep', escape(quote?.sales_rep_name || '')].join(','));
    rows.push(['Renovation Type', escape(quote?.renovation_type || '')].join(','));
    rows.push(['Status', escape(quote?.status || '')].join(','));
    rows.push(['Quote Date', escape(quote?.quote_date || '')].join(','));
    rows.push(['Total', escape(`$${(quote?.total || 0).toFixed(2)}`)].join(','));
    rows.push([''].join(','));

    rows.push(['--- SERVICES ---'].map(escape).join(','));
    rows.push(['Category', 'Service', 'Description', 'Qty', 'Unit Price', 'Total', 'Approval Status'].map(escape).join(','));
    services.forEach(s => {
      rows.push([
        s.category || '', s.line_item_name || '', s.description || '',
        s.quantity || 1, (s.unit_price || 0).toFixed(2), (s.total_price || 0).toFixed(2),
        s.approval_status || 'N/A'
      ].map(escape).join(','));
    });
    rows.push([''].join(','));

    rows.push(['--- MATERIALS ---'].map(escape).join(','));
    rows.push(['Material', 'SKU', 'Store', 'Source', 'ETA', 'Qty', 'Unit Price', 'Allowance', 'Total Allowance'].map(escape).join(','));
    materials.forEach(m => {
      rows.push([
        m.material || '', m.sku || '', m.store || '', m.source || 'N/A', m.eta || '',
        m.quantity || 1, (m.unit_price || 0).toFixed(2),
        (m.material_allowance || 0).toFixed(2), (m.total_allowance || 0).toFixed(2)
      ].map(escape).join(','));
    });

    const csv = rows.join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `project-summary-${quote?.quote_number || selectedProjectId}-${formatDateISO(new Date())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setExportingProject(false);
    setShowProjectExport(false);
    setSelectedProjectId('');
  };

  const exportFilteredCSV = () => {
    const headers = [
      'Quote #', 'Customer', 'Sales Rep', 'Sold Date', 'Total Cost (Pre-Tax)',
      'Store Number', 'District', 'Add On-Contract', 'Credit', 'Total Project',
      'HD Fee (12%)', 'Additional HD Fee (1.25%)', 'HD %', 'Sales Rep Commission %',
      'Labour Cost', 'Plumbing Cost', 'Electrical Cost', 'HVAC Cost',
      'Final Profit', 'Profit Percentage', 'Material Cost',
      '1st Payment', 'Date Paid', '2nd Payment', 'Date Paid', '3rd Payment', 'Date Paid'
    ];
    const escape = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filteredRows.map(r => {
      const report = reportMap[r.id] || {};
      const commissionPct = (r.subtotal || 0) > 0 ? ((r.commission_amount || 0) / r.subtotal * 100).toFixed(2) : '0.00';
      const isAddOn = !!r.parent_quote_id;
      return [
        r.quote_number, r.customer_name, r.sales_rep_name || '', r.quote_date || '',
        (r.subtotal || 0).toFixed(2),
        r.store_number || '', r.district || '',
        isAddOn ? 'Yes' : 'No',
        '', // Credit — manual entry
        (r.total || 0).toFixed(2),
        r.hdFee.toFixed(2), r.additionalHdFee.toFixed(2), '12%', `${commissionPct}%`,
        r.labour.toFixed(2), r.plumbing.toFixed(2), r.electrical.toFixed(2), r.hvac.toFixed(2),
        r.profit.toFixed(2), `${r.profitPct}%`, r.material.toFixed(2),
        (report.payment_1_amount || 0).toFixed(2), report.payment_1_date || '',
        (report.payment_2_amount || 0).toFixed(2), report.payment_2_date || '',
        (report.payment_3_amount || 0).toFixed(2), report.payment_3_date || '',
      ];
    });
    const csv = [headers.map(escape).join(','), ...rows.map(r => r.map(escape).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quotes-export-${formatDateISO(new Date())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleMarkPaidInFull = async (row) => {
    await base44.entities.Quote.update(row.id, { status: 'Sold Paid in Full' });
  };

  const canMarkPaidInFull = (row) => {
    return row.status === 'Sold';
  };

  const statusBreakdown = useMemo(() => {
    const counts = {};
    regionFilteredQuotes.forEach(q => {
      const s = q.status;
      counts[s] = (counts[s] || 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [regionFilteredQuotes]);

  const repPerformance = useMemo(() => {
    const map = {};
    soldQuotes.forEach(q => {
      const rep = q.sales_rep_name;
      if (!rep) return;
      map[rep] = (map[rep] || 0) + (q.total || 0);
    });
    return Object.entries(map).map(([rep, revenue]) => ({ rep, revenue })).sort((a, b) => b.revenue - a.revenue);
  }, [soldQuotes]);

  const renoBreakdown = useMemo(() => {
    const map = {};
    soldQuotes.forEach(q => {
      const type = q.renovation_type;
      if (!type) return;
      map[type] = (map[type] || 0) + (q.total || 0);
    });
    return Object.entries(map).map(([type, revenue]) => ({ type, revenue })).sort((a, b) => b.revenue - a.revenue);
  }, [soldQuotes]);

  const kpis = useMemo(() => {
    const totalRevenue = soldQuotes.reduce((sum, q) => sum + (q.subtotal || 0), 0);
    const totalProfit = combinedRows.reduce((sum, r) => sum + r.profit, 0);
    const totalCommission = soldQuotes.reduce((sum, q) => sum + (q.commission_amount || 0), 0);
    const commissionAfter3rdPayment = soldQuotes
      .filter(q => {
        const report = reportMap[q.id] || {};
        return report.payment_3_verified;
      })
      .reduce((sum, q) => sum + (q.commission_amount || 0), 0);
    const avgProfitPct = combinedRows.length > 0 
      ? (combinedRows.reduce((sum, r) => sum + r.profitPct, 0) / combinedRows.length).toFixed(1)
      : 0;
    return {
      totalRevenue,
      totalProfit,
      totalCommission,
      commissionAfter3rdPayment,
      avgProfitPct,
      soldCount: soldQuotes.length,
      totalQuotes: regionFilteredQuotes.length,
    };
  }, [soldQuotes, combinedRows, reportMap, regionFilteredQuotes]);

  const allReps = useMemo(() => [...new Set(regionFilteredQuotes.map(q => q.sales_rep_name).filter(Boolean))].sort(), [regionFilteredQuotes]);
  const allRenoTypes = useMemo(() => [...new Set(regionFilteredQuotes.map(q => q.renovation_type).filter(Boolean))].sort(), [regionFilteredQuotes]);
  const allStatuses = ['Pending', 'Sent', 'Sold', 'Sold Paid in Full'];

  if (user?.role !== 'admin' && user?.role !== 'finance') {
    return (
      <div className="flex flex-col items-center justify-center py-32 gap-4">
        <AlertTriangle className="w-12 h-12 text-muted-foreground" />
        <h2 className="text-lg font-semibold">Admin Access Required</h2>
        <p className="text-muted-foreground text-sm">This page is only accessible to admin users.</p>
      </div>
    );
  }

  if (loadingQuotes || loadingReports || loadingServices) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Reporting Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-1">Sales performance and profitability overview</p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <Button variant="outline" onClick={() => setShowProjectExport(true)} className="gap-2 h-8 text-sm">
            <FolderDown className="w-4 h-4" /> Project Summary Export
          </Button>
          <div className="flex items-center gap-2">
            <label className="text-xs text-muted-foreground whitespace-nowrap">Region</label>
            <Select value={filterRegion} onValueChange={setFilterRegion}>
              <SelectTrigger className="h-8 text-sm w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Regions</SelectItem>
                {allRegions.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="flex gap-1 bg-muted rounded-lg p-1 w-fit">
            <button
              onClick={() => setActiveTab('sales')}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${activeTab === 'sales' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              Sales
            </button>
            <button
              onClick={() => setActiveTab('finance')}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${activeTab === 'finance' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              Finance
            </button>
            <button
              onClick={() => setActiveTab('commissions')}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${activeTab === 'commissions' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              Commissions
            </button>
            <button
              onClick={() => setActiveTab('contractors')}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${activeTab === 'contractors' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              Contractors
            </button>
            <button
              onClick={() => setActiveTab('leads')}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${activeTab === 'leads' ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              Leads
            </button>
          </div>
        </div>
      </div>

      {activeTab === 'finance' && (
        <FinancePanel soldQuotes={soldQuotes} reportMap={reportMap} combinedRows={combinedRows} />
      )}

      {activeTab === 'commissions' && (
        <CommissionsPanel soldQuotes={soldQuotes} reportMap={reportMap} />
      )}

      {activeTab === 'contractors' && (
        <ContractorWorkloadPanel soldQuotes={soldQuotes} reports={reports} allServiceLines={allServiceLines} />
      )}

      {activeTab === 'leads' && <LeadsReportingPanel />}

      {activeTab === 'sales' && <>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <ReportingKPICard title="Total Revenue (Sold)" value={formatCurrency(kpis.totalRevenue)} icon={DollarSign} color="text-emerald-600" />
        <ReportingKPICard title="Total Profit" value={formatCurrency(kpis.totalProfit)} icon={TrendingUp} color="text-blue-600" sub={`${kpis.avgProfitPct}% avg margin`} />
        <ReportingKPICard title="Commission Paid" value={formatCurrency(kpis.totalCommission)} icon={Users} color="text-purple-600" />
        <ReportingKPICard title="Commission (3rd Pmt Verified)" value={formatCurrency(kpis.commissionAfter3rdPayment)} icon={CheckCircle2} color="text-emerald-600" sub="When payment 3 verified" />
        <ReportingKPICard title="Quotes" value={`${kpis.soldCount} sold / ${kpis.totalQuotes} total`} icon={FileText} color="text-primary" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold">Quotes by Status</h3>
            {clickedFilter?.type === 'status' && (
              <button onClick={() => setClickedFilter(null)} className="text-xs text-primary hover:underline">Clear filter</button>
            )}
          </div>
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <Pie
                data={statusBreakdown}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                outerRadius={80}
                label={({ name, value }) => `${name}: ${value}`}
                onClick={(data) => setClickedFilter({ type: 'status', value: data.name })}
              >
                {statusBreakdown.map((entry, idx) => (
                  <Cell key={idx} fill={STATUS_COLORS[entry.name] || '#94a3b8'} style={{ cursor: 'pointer' }} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold">Revenue by Sales Rep</h3>
            {clickedFilter?.type === 'rep' && (
              <button onClick={() => setClickedFilter(null)} className="text-xs text-primary hover:underline">Clear filter</button>
            )}
          </div>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={repPerformance} layout="vertical" margin={{ left: 8, right: 16 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis type="number" tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
              <YAxis type="category" dataKey="rep" tick={{ fontSize: 11 }} width={90} />
              <Tooltip formatter={v => formatCurrency(v)} />
              <Bar
                dataKey="revenue"
                fill="hsl(var(--primary))"
                radius={[0, 4, 4, 0]}
                onClick={(data) => setClickedFilter({ type: 'rep', value: data.rep })}
                style={{ cursor: 'pointer' }}
              />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold">Revenue by Renovation Type</h3>
            {clickedFilter?.type === 'reno' && (
              <button onClick={() => setClickedFilter(null)} className="text-xs text-primary hover:underline">Clear filter</button>
            )}
          </div>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={renoBreakdown} margin={{ left: 8, right: 16, bottom: 40 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="type" tick={{ fontSize: 10 }} angle={-25} textAnchor="end" />
              <YAxis tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
              <Tooltip formatter={v => formatCurrency(v)} />
              <Bar
                dataKey="revenue"
                fill="hsl(var(--secondary))"
                radius={[4, 4, 0, 0]}
                onClick={(data) => setClickedFilter({ type: 'reno', value: data.type })}
                style={{ cursor: 'pointer' }}
              />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <CostBreakdownCard soldQuotes={soldQuotes} allServiceLines={allServiceLines} combinedRows={combinedRows} />
      </div>

      <Card className="p-6">
        <div className="flex flex-col sm:flex-row sm:items-end gap-3 mb-5">
          <div className="flex-1 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Status</label>
              <Select value={filterStatus} onValueChange={setFilterStatus}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  {allStatuses.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Sales Rep</label>
              <Select value={filterRep} onValueChange={setFilterRep}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Reps</SelectItem>
                  {allReps.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Renovation Type</label>
              <Select value={filterReno} onValueChange={setFilterReno}>
                <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  {allRenoTypes.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Date From</label>
              <Input type="date" className="h-9 text-sm" value={filterDateFrom} onChange={e => setFilterDateFrom(e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Date To</label>
              <Input type="date" className="h-9 text-sm" value={filterDateTo} onChange={e => setFilterDateTo(e.target.value)} />
            </div>
          </div>
          <Button onClick={exportFilteredCSV} className="gap-2 shrink-0 h-9">
            <Download className="w-4 h-4" /> Export CSV ({filteredRows.length})
          </Button>
        </div>
        <h3 className="text-sm font-semibold mb-4">Filtered Quotes — Detailed Profitability</h3>
        <ReportingTable rows={showAllRows ? filteredRows : filteredRows.slice(0, 15)} reportMap={reportMap} onMarkPaidInFull={handleMarkPaidInFull} canMarkPaidInFull={canMarkPaidInFull} />
        {filteredRows.length > 15 && (
          <div className="mt-4 flex justify-center">
            <Button variant="outline" size="sm" onClick={() => setShowAllRows(v => !v)}>
              {showAllRows ? 'Show Less' : `Show All ${filteredRows.length} Rows`}
            </Button>
          </div>
        )}
      </Card>
      </>}

      <Dialog open={showProjectExport} onOpenChange={setShowProjectExport}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FolderDown className="w-5 h-5 text-primary" /> Export Project Summary
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Select a project to export a full CSV summary of its services and materials.</p>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Project / Quote</label>
              <Select value={selectedProjectId} onValueChange={setSelectedProjectId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a quote..." />
                </SelectTrigger>
                <SelectContent>
                  {quotes.map(q => (
                    <SelectItem key={q.id} value={q.id}>
                      {q.quote_number} — {q.customer_name} ({q.renovation_type})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowProjectExport(false)}>Cancel</Button>
            <Button onClick={exportProjectSummaryCSV} disabled={!selectedProjectId || exportingProject} className="gap-2">
              <Download className="w-4 h-4" />
              {exportingProject ? 'Exporting...' : 'Export CSV'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}