import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell, PieChart, Pie
} from 'recharts';
import { formatCurrency } from '@/lib/quoteUtils';
import {
  TrendingUp, Users, DollarSign, Target, Calendar, Filter,
  ArrowRight, Clock, FileSignature, FileClock, Package, Truck,
  CheckCircle2, ChevronDown, X, BarChart2, Percent
} from 'lucide-react';
import RepTargetTracker from '@/components/sales/RepTargetTracker';
import CommissionBreakdown from '@/components/sales/CommissionBreakdown';

const BAR_COLORS = ['#ea580c', '#1e3a5f', '#0d9488', '#7c3aed', '#db2777', '#ca8a04', '#16a34a'];

function KPICard({ icon: Icon, label, value, sub, color, bgColor, trend }) {
  return (
    <Card className="p-5 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{label}</span>
        <div className={`p-1.5 rounded-lg ${bgColor}`}>
          <Icon className={`w-3.5 h-3.5 ${color}`} />
        </div>
      </div>
      <p className={`text-2xl font-bold ${color}`}>{value}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </Card>
  );
}

export default function SalesManagerDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = ['admin', 'sales_manager', 'finance'].includes(user?.role);

  const [selectedRep, setSelectedRep] = useState(null);
  const [selectedRegion, setSelectedRegion] = useState('');
  const [selectedDistrict, setSelectedDistrict] = useState('');
  const [dateRange, setDateRange] = useState('month');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [targetMonth, setTargetMonth] = useState(new Date().toISOString().slice(0, 7));
  const [filtersOpen, setFiltersOpen] = useState(false);

  const { data: leads = [] } = useQuery({
    queryKey: ['sales-mgr-leads'],
    queryFn: () => base44.entities.Lead.list('-created_date', 500),
    enabled: isAdmin,
  });

  const { data: quotes = [] } = useQuery({
    queryKey: ['sales-mgr-quotes'],
    queryFn: () => base44.entities.Quote.list('-updated_date', 2000),
    enabled: isAdmin,
  });

  const { data: allSoldQuotes = [] } = useQuery({
    queryKey: ['sales-mgr-sold-quotes'],
    queryFn: async () => {
      const [sold, soldPif] = await Promise.all([
        base44.entities.Quote.filter({ status: 'Sold' }, '-updated_date', 2000),
        base44.entities.Quote.filter({ status: 'Sold Paid in Full' }, '-updated_date', 2000),
      ]);
      return [...sold, ...soldPif];
    },
    enabled: isAdmin,
  });

  const { data: allUsers = [] } = useQuery({
    queryKey: ['sales-mgr-users'],
    queryFn: async () => {
      const res = await base44.functions.invoke('listAllUsers', {});
      return res.data?.users || [];
    },
    enabled: isAdmin,
  });

  const { data: reports = [] } = useQuery({
    queryKey: ['sales-mgr-reports'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 500),
    enabled: isAdmin,
  });

  const { data: materialOrders = [] } = useQuery({
    queryKey: ['sales-mgr-material-orders'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 500),
    enabled: isAdmin,
  });

  const salesReps = useMemo(() => {
    const isSalesManagerWithRegions = user?.role === 'sales_manager' && user?.managed_regions?.length > 0;
    return allUsers.filter(u => {
      if (!['user', 'sales_manager'].includes(u.role)) return false;
      if (isSalesManagerWithRegions && !user.managed_regions.includes(u.region)) return false;
      return true;
    });
  }, [allUsers, user]);

  const regions = useMemo(() => {
    const set = new Set();
    leads.forEach(l => l.region && set.add(l.region));
    quotes.forEach(q => q.region && set.add(q.region));
    return [...set].sort();
  }, [leads, quotes]);

  const districts = useMemo(() => {
    const set = new Set();
    leads.forEach(l => (!selectedRegion || l.region === selectedRegion) && l.district && set.add(l.district));
    quotes.forEach(q => (!selectedRegion || q.region === selectedRegion) && q.district && set.add(q.district));
    return [...set].sort();
  }, [leads, quotes, selectedRegion]);

  const getDateRange = () => {
    const now = new Date();
    let start = new Date(now.getFullYear(), 0, 1);
    if (dateRange === 'month') start = new Date(now.getFullYear(), now.getMonth(), 1);
    else if (dateRange === 'quarter') start = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
    else if (dateRange === 'year') start = new Date(now.getFullYear(), 0, 1);
    else if (dateRange === 'custom' && startDate) start = new Date(startDate);
    const end = endDate ? new Date(endDate) : now;
    return { start, end };
  };

  const { start: filterStart, end: filterEnd } = getDateRange();

  const filteredLeads = useMemo(() => leads.filter(l => {
    const d = new Date(l.created_date || 0);
    return d >= filterStart && d <= filterEnd
      && (!selectedRep || l.assigned_to_email === selectedRep)
      && (!selectedRegion || l.region === selectedRegion)
      && (!selectedDistrict || l.district === selectedDistrict);
  }), [leads, filterStart, filterEnd, selectedRep, selectedRegion, selectedDistrict]);

  const filteredQuotes = useMemo(() => quotes.filter(q => {
    const d = new Date(q.created_date || 0);
    return d >= filterStart && d <= filterEnd
      && (!selectedRep || q.sales_rep_email === selectedRep)
      && (!selectedRegion || q.region === selectedRegion)
      && (!selectedDistrict || q.district === selectedDistrict);
  }), [quotes, filterStart, filterEnd, selectedRep, selectedRegion, selectedDistrict]);

  // All sold quotes filtered by rep/region/district AND date range (using updated_date as sold date)
  const filteredAllSold = useMemo(() => allSoldQuotes.filter(q => {
    const d = new Date(q.updated_date || q.created_date || 0);
    return d >= filterStart && d <= filterEnd
      && (!selectedRep || q.sales_rep_email === selectedRep)
      && (!selectedRegion || q.region === selectedRegion)
      && (!selectedDistrict || q.district === selectedDistrict);
  }), [allSoldQuotes, filterStart, filterEnd, selectedRep, selectedRegion, selectedDistrict]);

  const totalLeads = filteredLeads.length;
  const totalQuotes = filteredQuotes.length;
  const soldQuotes = filteredAllSold.length;
  const totalRevenue = filteredAllSold.reduce((s, q) => s + (q.total || 0), 0);
  const avgDealSize = soldQuotes > 0 ? totalRevenue / soldQuotes : 0;
  const conversionRate = totalLeads > 0 ? Math.round((soldQuotes / totalLeads) * 100) : 0;
  const activeQuoteValue = filteredQuotes.filter(q => !['Sold', 'Sold Paid in Full', 'Merged'].includes(q.status)).reduce((s, q) => s + (q.total || 0), 0);
  const pipelineCoverage = totalRevenue > 0 ? (activeQuoteValue / totalRevenue).toFixed(1) : '—';

  const agingQuotes = useMemo(() => {
    const now = new Date();
    return filteredQuotes.filter(q => {
      if (['Sold', 'Sold Paid in Full', 'Merged'].includes(q.status)) return false;
      return (now - new Date(q.updated_date || q.created_date || 0)) > 14 * 24 * 60 * 60 * 1000;
    }).sort((a, b) => new Date(a.updated_date || a.created_date) - new Date(b.updated_date || b.created_date));
  }, [filteredQuotes]);

  const repPerformanceData = useMemo(() => {
    return salesReps.map(rep => {
      const repLeads = filteredLeads.filter(l => l.assigned_to_email === rep.email);
      const repQuotes = filteredQuotes.filter(q => q.sales_rep_email === rep.email);
      // Use all sold quotes (not date-filtered) for revenue/sold counts
      const repSold = filteredAllSold.filter(q => q.sales_rep_email === rep.email);
      const repRevenue = repSold.reduce((s, q) => s + (q.total || 0), 0);
      const linkedLeadsFromQuotes = repQuotes.filter(q => q.lead_id).length;
      const repConversion = repLeads.length > 0 ? Math.round((repSold.length / repLeads.length) * 100) : 0;
      const repCommissionTotal = repSold.reduce((s, q) => {
        const r = reports.find(r => r.quote_id === q.id);
        return s + (r ? (r.commission_paid_1 || 0) + (r.commission_paid_2 || 0) + (r.commission_paid_3 || 0) : 0);
      }, 0);
      return {
        name: rep.full_name?.split(' ')[0] || rep.email?.split('@')[0] || '?',
        fullName: rep.full_name || rep.email,
        email: rep.email,
        leads: repLeads.length,
        linkedLeadsFromQuotes,
        quotes: repQuotes.length,
        sold: repSold.length,
        revenue: repRevenue,
        conversion: repConversion,
        commissionTotal: repCommissionTotal,
      };
    }).filter(r => r.leads > 0 || r.quotes > 0 || r.sold > 0).sort((a, b) => b.revenue - a.revenue);
  }, [salesReps, filteredLeads, filteredQuotes, filteredAllSold, reports]);

  const leadPipelineData = useMemo(() => {
    const statuses = {};
    filteredLeads.forEach(l => { statuses[l.status] = (statuses[l.status] || 0) + 1; });
    return Object.entries(statuses).map(([status, count]) => ({
      name: status, value: count,
      color: status === 'Sold' ? '#10b981' : status === 'In Progress' ? '#f59e0b' : status === 'New' ? '#3b82f6' : '#6b7280',
    }));
  }, [filteredLeads]);

  const pipelineStats = useMemo(() => ({
    new: filteredLeads.filter(l => l.status === 'New').length,
    inProgress: filteredLeads.filter(l => l.status === 'In Progress').length,
    sold: filteredLeads.filter(l => l.status === 'Sold').length,
    lost: filteredLeads.filter(l => l.status === 'Lost').length,
  }), [filteredLeads]);

  const unsignedContractQuotes = useMemo(() => quotes
    .filter(q => ['Sold', 'Sold Paid in Full'].includes(q.status))
    .filter(q => !q.customer_signature || !q.rep_signature || !q.signed_contract_url)
    .sort((a, b) => new Date(b.updated_date) - new Date(a.updated_date)), [quotes]);

  const activeFiltersCount = [selectedRep, selectedRegion, selectedDistrict, dateRange !== 'month' ? dateRange : null].filter(Boolean).length;

  const dateRangeLabel = { all: 'All Time', month: 'This Month', quarter: 'This Quarter', year: 'This Year', custom: 'Custom' }[dateRange] || dateRange;

  if (!isAdmin) {
    return <div className="p-6 text-center text-muted-foreground">Access restricted to Sales Managers and Admins only.</div>;
  }

  return (
    <div className="space-y-5">

      {/* Filter Bar */}
      <div className="bg-muted/40 border rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground mr-1">
            <Filter className="w-3.5 h-3.5" /> Filters
          </div>

          {/* Date Range pills */}
          {['month', 'quarter', 'year', 'all'].map(range => (
            <button
              key={range}
              onClick={() => setDateRange(range)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                dateRange === range
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-background border hover:bg-muted'
              }`}
            >
              {{ month: 'This Month', quarter: 'This Quarter', year: 'This Year', all: 'All Time' }[range]}
            </button>
          ))}

          <div className="h-4 w-px bg-border mx-1" />

          {/* Consultant select */}
          <select
            value={selectedRep || ''}
            onChange={e => setSelectedRep(e.target.value || null)}
            className="text-xs border rounded-lg px-2.5 py-1.5 bg-background h-7"
          >
            <option value="">All Consultants</option>
            {salesReps.map(rep => <option key={rep.email} value={rep.email}>{rep.full_name || rep.email}</option>)}
          </select>

          {/* Region select */}
          <select
            value={selectedRegion}
            onChange={e => { setSelectedRegion(e.target.value); setSelectedDistrict(''); }}
            className="text-xs border rounded-lg px-2.5 py-1.5 bg-background h-7"
          >
            <option value="">All Regions</option>
            {regions.map(r => <option key={r} value={r}>{r}</option>)}
          </select>

          {/* District select */}
          {districts.length > 0 && (
            <select
              value={selectedDistrict}
              onChange={e => setSelectedDistrict(e.target.value)}
              className="text-xs border rounded-lg px-2.5 py-1.5 bg-background h-7"
            >
              <option value="">All Districts</option>
              {districts.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          )}

          {/* Clear filters */}
          {(selectedRep || selectedRegion || selectedDistrict) && (
            <button
              onClick={() => { setSelectedRep(null); setSelectedRegion(''); setSelectedDistrict(''); }}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors ml-1"
            >
              <X className="w-3 h-3" /> Clear
            </button>
          )}

          {/* Custom date range */}
          {dateRange === 'custom' && (
            <div className="flex items-center gap-2 ml-1">
              <Input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="h-7 text-xs w-32" />
              <span className="text-xs text-muted-foreground">to</span>
              <Input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} className="h-7 text-xs w-32" />
            </div>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
        <KPICard icon={Users} label="Total Leads" value={totalLeads} sub={`${pipelineStats.sold} sold`} color="text-blue-600" bgColor="bg-blue-50" />
        <KPICard icon={FileSignature} label="Total Quotes" value={totalQuotes} sub={`${soldQuotes} closed`} color="text-indigo-600" bgColor="bg-indigo-50" />
        <KPICard icon={DollarSign} label="Revenue" value={formatCurrency(totalRevenue)} sub="from sold quotes" color="text-emerald-600" bgColor="bg-emerald-50" />
        <KPICard icon={Percent} label="Conversion" value={`${conversionRate}%`} sub="lead to sold" color="text-blue-600" bgColor="bg-blue-50" />
        <KPICard icon={TrendingUp} label="Avg Deal" value={formatCurrency(avgDealSize)} sub="per sold quote" color="text-purple-600" bgColor="bg-purple-50" />
        <KPICard icon={BarChart2} label="Pipeline" value={`${pipelineCoverage}x`} sub="open vs closed" color="text-amber-600" bgColor="bg-amber-50" />
        <KPICard
          icon={Clock}
          label="Aging Quotes"
          value={agingQuotes.length}
          sub="idle 14+ days"
          color={agingQuotes.length > 0 ? 'text-orange-600' : 'text-emerald-600'}
          bgColor={agingQuotes.length > 0 ? 'bg-orange-50' : 'bg-emerald-50'}
        />
      </div>

      {/* Tabs */}
      <Tabs defaultValue="reps" className="space-y-4">
        <div className="border-b">
          <TabsList className="h-auto bg-transparent p-0 gap-0 flex flex-wrap">
            {[
              { value: 'reps', label: 'Consultants', icon: Users },
              { value: 'quotes', label: 'Quotes', icon: FileSignature },
              { value: 'pipeline', label: 'Pipeline', icon: Target },
              { value: 'analytics', label: 'Analytics', icon: BarChart2 },
              { value: 'contracts', label: 'Contracts', icon: FileSignature, badge: quotes.filter(q => q.customer_signature).length, badgeColor: 'bg-emerald-500' },
              { value: 'unsigned', label: 'Unsigned', icon: FileClock, badge: unsignedContractQuotes.length, badgeColor: 'bg-red-500' },
              { value: 'materials', label: 'Materials', icon: Package, badge: materialOrders.filter(o => o.status !== 'Complete').length, badgeColor: 'bg-amber-500' },
              { value: 'commissions', label: 'Commissions', icon: DollarSign },
            ].map(tab => (
              <TabsTrigger
                key={tab.value}
                value={tab.value}
                className="relative flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none text-muted-foreground hover:text-foreground transition-colors"
              >
                <tab.icon className="w-3.5 h-3.5" />
                {tab.label}
                {tab.badge > 0 && (
                  <span className={`ml-1 ${tab.badgeColor} text-white text-xs rounded-full w-4 h-4 flex items-center justify-center leading-none font-bold`}>
                    {tab.badge > 9 ? '9+' : tab.badge}
                  </span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        {/* Quotes Tab */}
        <TabsContent value="quotes" className="space-y-5 mt-0">
          <Card className="overflow-hidden">
            <div className="px-5 py-3.5 border-b flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSignature className="w-4 h-4 text-primary" />
                <h2 className="font-semibold text-sm">All Quotes</h2>
                <span className="text-xs text-muted-foreground ml-1">({filteredQuotes.length} quotes)</span>
              </div>
              <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={() => navigate('/quotes')}>
                Full Page <ArrowRight className="w-3 h-3" />
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/40">
                  <tr>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Quote #</th>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Customer</th>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Consultant</th>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Type</th>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Status</th>
                    <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Total</th>
                    <th className="text-left px-4 py-3 text-xs font-medium text-muted-foreground">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredQuotes.slice(0, 20).map(q => (
                    <tr key={q.id} onClick={() => navigate(`/quote/${q.id}`)} className="hover:bg-muted/20 transition-colors cursor-pointer">
                      <td className="px-5 py-3 font-medium">{q.quote_number || '—'}</td>
                      <td className="px-5 py-3">{q.customer_name}</td>
                      <td className="px-5 py-3">{q.sales_rep_name || '—'}</td>
                      <td className="px-5 py-3 text-muted-foreground">{q.renovation_type || '—'}</td>
                      <td className="px-5 py-3">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                          q.status === 'Sold' || q.status === 'Sold Paid in Full' ? 'bg-emerald-50 text-emerald-700' :
                          q.status === 'Pending' ? 'bg-amber-50 text-amber-700' :
                          q.status === 'Sent' ? 'bg-blue-50 text-blue-700' :
                          'bg-muted text-muted-foreground'
                        }`}>{q.status}</span>
                      </td>
                      <td className="text-right px-4 py-3 font-semibold">{formatCurrency(q.total || 0)}</td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">{new Date(q.quote_date || q.created_date).toLocaleDateString()}</td>
                    </tr>
                  ))}
                  {filteredQuotes.length === 0 && (
                    <tr><td colSpan={7} className="px-5 py-10 text-center text-sm text-muted-foreground">No quotes for selected period</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* Consultants Tab */}
        <TabsContent value="reps" className="space-y-5 mt-0">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-muted-foreground">Monthly target tracking</p>
            <Input type="month" value={targetMonth} onChange={e => setTargetMonth(e.target.value)} className="w-40 text-sm h-8" />
          </div>
          <RepTargetTracker repPerformanceData={repPerformanceData} selectedMonth={targetMonth} canEdit={['admin', 'sales_manager'].includes(user?.role)} />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Revenue chart */}
            <Card className="overflow-hidden">
              <div className="px-5 py-3.5 border-b flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-emerald-600" />
                <h2 className="font-semibold text-sm">Revenue by Consultant</h2>
              </div>
              <div className="p-4">
                {repPerformanceData.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-10">No data for selected period</p>
                ) : (
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={repPerformanceData} barCategoryGap="25%">
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} axisLine={false} tickLine={false} />
                      <Tooltip formatter={v => formatCurrency(v)} contentStyle={{ borderRadius: '8px', fontSize: 12 }} />
                      <Bar dataKey="revenue" radius={[4, 4, 0, 0]}>
                        {repPerformanceData.map((_, i) => <Cell key={i} fill={BAR_COLORS[i % BAR_COLORS.length]} />)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </Card>

            {/* Conversion chart */}
            <Card className="overflow-hidden">
              <div className="px-5 py-3.5 border-b flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-blue-600" />
                <h2 className="font-semibold text-sm">Conversion Rate by Consultant</h2>
              </div>
              <div className="p-4">
                {repPerformanceData.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-10">No data for selected period</p>
                ) : (
                  <ResponsiveContainer width="100%" height={240}>
                    <BarChart data={repPerformanceData} layout="vertical" barCategoryGap="20%">
                      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                      <XAxis type="number" domain={[0, 100]} tickFormatter={v => `${v}%`} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={65} axisLine={false} tickLine={false} />
                      <Tooltip formatter={v => `${v}%`} contentStyle={{ borderRadius: '8px', fontSize: 12 }} />
                      <Bar dataKey="conversion" radius={[0, 4, 4, 0]}>
                        {repPerformanceData.map((e, i) => (
                          <Cell key={i} fill={e.conversion >= 40 ? '#10b981' : e.conversion >= 20 ? '#f59e0b' : '#ef4444'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </Card>
          </div>

          {/* Rep details table */}
          <Card className="overflow-hidden">
            <div className="px-5 py-3.5 border-b flex items-center gap-2">
              <Users className="w-4 h-4 text-primary" />
              <h2 className="font-semibold text-sm">Consultant Performance</h2>
              <span className="text-xs text-muted-foreground ml-1">({repPerformanceData.length} reps)</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/40">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium text-xs text-muted-foreground">Consultant</th>
                    <th className="text-right px-4 py-3 font-medium text-xs text-muted-foreground">Leads</th>
                    <th className="text-right px-4 py-3 font-medium text-xs text-muted-foreground">Quotes</th>
                    <th className="text-right px-4 py-3 font-medium text-xs text-muted-foreground">Sold</th>
                    <th className="text-right px-4 py-3 font-medium text-xs text-muted-foreground">Conversion</th>
                    <th className="text-right px-4 py-3 font-medium text-xs text-muted-foreground">Revenue</th>
                    <th className="text-right px-4 py-3 font-medium text-xs text-muted-foreground">Commission</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {repPerformanceData.length === 0 && (
                    <tr><td colSpan={8} className="px-5 py-10 text-center text-sm text-muted-foreground">No data for selected period</td></tr>
                  )}
                  {repPerformanceData.map(rep => (
                    <tr key={rep.email} className="hover:bg-muted/20 transition-colors">
                      <td className="px-5 py-3">
                        <button onClick={() => setSelectedRep(rep.email)} className="font-medium hover:text-primary transition-colors text-sm">
                          {rep.fullName}
                        </button>
                      </td>
                      <td className="text-right px-4 py-3 text-sm">{rep.leads}</td>
                      <td className="text-right px-4 py-3 text-sm">{rep.quotes}</td>
                      <td className="text-right px-4 py-3 text-sm font-semibold text-emerald-600">{rep.sold}</td>
                      <td className="text-right px-4 py-3">
                        <span className={`text-sm font-semibold ${rep.conversion >= 40 ? 'text-emerald-600' : rep.conversion >= 20 ? 'text-amber-600' : 'text-red-500'}`}>
                          {rep.conversion}%
                        </span>
                      </td>
                      <td className="text-right px-4 py-3 text-sm font-semibold">{formatCurrency(rep.revenue)}</td>
                      <td className="text-right px-4 py-3 text-sm text-emerald-600">{formatCurrency(rep.commissionTotal)}</td>
                      <td className="px-4 py-3 text-right">
                        <Button variant="ghost" size="sm" onClick={() => navigate('/sales-rep/' + rep.email)} className="h-7 text-xs gap-1">
                          Profile <ArrowRight className="w-3 h-3" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* Pipeline Tab */}
        <TabsContent value="pipeline" className="space-y-5 mt-0">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'New Leads', value: pipelineStats.new, pct: totalLeads > 0 ? Math.round(pipelineStats.new / totalLeads * 100) : 0, color: 'text-blue-600', border: 'border-l-blue-500', bg: 'bg-blue-50' },
              { label: 'In Progress', value: pipelineStats.inProgress, pct: totalLeads > 0 ? Math.round(pipelineStats.inProgress / totalLeads * 100) : 0, color: 'text-amber-600', border: 'border-l-amber-500', bg: 'bg-amber-50' },
              { label: 'Sold', value: pipelineStats.sold, pct: totalLeads > 0 ? Math.round(pipelineStats.sold / totalLeads * 100) : 0, color: 'text-emerald-600', border: 'border-l-emerald-500', bg: 'bg-emerald-50' },
              { label: 'Lost', value: pipelineStats.lost, pct: totalLeads > 0 ? Math.round(pipelineStats.lost / totalLeads * 100) : 0, color: 'text-red-500', border: 'border-l-red-500', bg: 'bg-red-50' },
            ].map(s => (
              <Card key={s.label} className={`p-4 border-l-4 ${s.border}`}>
                <p className="text-xs text-muted-foreground mb-1">{s.label}</p>
                <p className={`text-3xl font-bold ${s.color}`}>{s.value}</p>
                <div className="mt-2 flex items-center gap-2">
                  <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                    <div className={`h-full rounded-full ${s.bg.replace('bg-', 'bg-').replace('50', '400')}`} style={{ width: `${s.pct}%` }} />
                  </div>
                  <span className="text-xs text-muted-foreground">{s.pct}%</span>
                </div>
              </Card>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Card className="overflow-hidden">
              <div className="px-5 py-3.5 border-b flex items-center gap-2">
                <Target className="w-4 h-4 text-purple-600" />
                <h2 className="font-semibold text-sm">Lead Status Distribution</h2>
              </div>
              <div className="p-4 flex items-center justify-center">
                {leadPipelineData.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-10">No data available</p>
                ) : (
                  <ResponsiveContainer width="100%" height={240}>
                    <PieChart>
                      <Pie data={leadPipelineData} cx="50%" cy="50%" outerRadius={90} innerRadius={40} dataKey="value" paddingAngle={2}
                        label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`} labelLine={false}>
                        {leadPipelineData.map((e, i) => <Cell key={i} fill={e.color} />)}
                      </Pie>
                      <Tooltip contentStyle={{ borderRadius: '8px', fontSize: 12 }} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>
            </Card>

            <Card className="overflow-hidden">
              <div className="px-5 py-3.5 border-b flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-blue-600" />
                  <h2 className="font-semibold text-sm">Recent Leads</h2>
                </div>
                <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={() => navigate('/leads')}>
                  View All <ArrowRight className="w-3 h-3" />
                </Button>
              </div>
              <div className="divide-y">
                {filteredLeads.slice(0, 6).map(lead => (
                  <div key={lead.id} className="flex items-center justify-between px-5 py-2.5 hover:bg-muted/20 transition-colors">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{lead.customer_name}</p>
                      <p className="text-xs text-muted-foreground">{lead.assigned_to_name || 'Unassigned'} · {lead.renovation_type || '—'}</p>
                    </div>
                    <span className={`shrink-0 ml-3 px-2 py-0.5 rounded-full text-xs font-medium ${
                      lead.status === 'Sold' ? 'bg-emerald-50 text-emerald-700' :
                      lead.status === 'In Progress' ? 'bg-amber-50 text-amber-700' :
                      lead.status === 'New' ? 'bg-blue-50 text-blue-700' :
                      'bg-muted text-muted-foreground'
                    }`}>{lead.status}</span>
                  </div>
                ))}
                {filteredLeads.length === 0 && <p className="px-5 py-8 text-sm text-muted-foreground text-center">No leads for selected period</p>}
              </div>
            </Card>
          </div>
        </TabsContent>

        {/* Analytics Tab */}
        <TabsContent value="analytics" className="space-y-5 mt-0">
          {/* POS vs ERP */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {(() => {
              const sold = filteredQuotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full').length;
              const notSold = filteredQuotes.length - sold;
              const paidFull = filteredQuotes.filter(q => q.status === 'Sold Paid in Full').length;
              const pending = sold - paidFull;
              return (
                <>
                  <Card className="p-5">
                    <h3 className="font-semibold text-sm mb-4 flex items-center gap-2"><TrendingUp className="w-4 h-4 text-blue-600" /> POS Sales Status</h3>
                    <div className="space-y-3">
                      {[['Sold', sold, 'bg-emerald-500'], ['Not Sold', notSold, 'bg-slate-300']].map(([label, count, bar]) => (
                        <div key={label}>
                          <div className="flex justify-between text-xs mb-1"><span className="text-muted-foreground">{label}</span><span className="font-semibold">{count} ({filteredQuotes.length > 0 ? Math.round(count / filteredQuotes.length * 100) : 0}%)</span></div>
                          <div className="h-2 bg-muted rounded-full overflow-hidden"><div className={`h-full rounded-full ${bar}`} style={{ width: `${filteredQuotes.length > 0 ? (count / filteredQuotes.length) * 100 : 0}%` }} /></div>
                        </div>
                      ))}
                    </div>
                  </Card>
                  <Card className="p-5">
                    <h3 className="font-semibold text-sm mb-4 flex items-center gap-2"><DollarSign className="w-4 h-4 text-emerald-600" /> ERP Payment Status</h3>
                    <div className="space-y-3">
                      {[['Paid in Full', paidFull, 'bg-emerald-500'], ['Payment Pending', pending, 'bg-amber-400'], ['Not Sold', notSold, 'bg-slate-300']].map(([label, count, bar]) => (
                        <div key={label}>
                          <div className="flex justify-between text-xs mb-1"><span className="text-muted-foreground">{label}</span><span className="font-semibold">{count} ({filteredQuotes.length > 0 ? Math.round(count / filteredQuotes.length * 100) : 0}%)</span></div>
                          <div className="h-2 bg-muted rounded-full overflow-hidden"><div className={`h-full rounded-full ${bar}`} style={{ width: `${filteredQuotes.length > 0 ? (count / filteredQuotes.length) * 100 : 0}%` }} /></div>
                        </div>
                      ))}
                    </div>
                  </Card>
                </>
              );
            })()}
          </div>

          {/* Margin table */}
          <Card className="overflow-hidden">
            <div className="px-5 py-3.5 border-b flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-purple-600" />
              <h2 className="font-semibold text-sm">Margin by Consultant & Quote</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/40">
                  <tr>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Consultant</th>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Quote #</th>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Customer</th>
                    <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Total</th>
                    <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Cost</th>
                    <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Margin</th>
                    <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">%</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredQuotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full').map(q => {
                    const report = reports.find(r => r.quote_id === q.id);
                    const cost = (report?.labour_cost || 0) + (report?.plumbing_cost || 0) + (report?.electrical_cost || 0) + (report?.hvac_cost || 0);
                    const margin = (q.total || 0) - cost;
                    const pct = (q.total || 0) > 0 ? ((margin / q.total) * 100).toFixed(1) : 0;
                    return (
                      <tr key={q.id} className="hover:bg-muted/20 transition-colors">
                        <td className="px-5 py-2.5 font-medium">{q.sales_rep_name || '—'}</td>
                        <td className="px-5 py-2.5 text-muted-foreground">{q.quote_number || '—'}</td>
                        <td className="px-5 py-2.5">{q.customer_name}</td>
                        <td className="text-right px-4 py-2.5 font-medium">{formatCurrency(q.total || 0)}</td>
                        <td className="text-right px-4 py-2.5 text-muted-foreground">{formatCurrency(cost)}</td>
                        <td className="text-right px-4 py-2.5 font-medium text-emerald-600">{formatCurrency(margin)}</td>
                        <td className="text-right px-4 py-2.5 font-bold">
                          <span className={pct >= 30 ? 'text-emerald-600' : pct >= 15 ? 'text-amber-600' : 'text-red-500'}>{pct}%</span>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredQuotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full').length === 0 && (
                    <tr><td colSpan={7} className="px-5 py-10 text-center text-sm text-muted-foreground">No sold quotes for selected period</td></tr>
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
              {(() => {
                const storeStats = {};
                filteredQuotes.forEach(q => {
                  const store = q.store_number || 'Unknown';
                  if (!storeStats[store]) storeStats[store] = { name: q.store_name || store, quotes: 0, sold: 0, revenue: 0 };
                  storeStats[store].quotes++;
                  if (q.status === 'Sold' || q.status === 'Sold Paid in Full') { storeStats[store].sold++; storeStats[store].revenue += q.total || 0; }
                });
                const storeData = Object.values(storeStats).sort((a, b) => b.revenue - a.revenue);
                return storeData.length === 0 ? (
                  <p className="px-5 py-10 text-sm text-muted-foreground text-center">No store data available</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="bg-muted/40">
                      <tr>
                        <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Store</th>
                        <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Quotes</th>
                        <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Sold</th>
                        <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Conv %</th>
                        <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Revenue</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {storeData.map(s => {
                        const pct = s.quotes > 0 ? Math.round(s.sold / s.quotes * 100) : 0;
                        return (
                          <tr key={s.name} className="hover:bg-muted/20 transition-colors">
                            <td className="px-5 py-2.5 font-medium">{s.name}</td>
                            <td className="text-right px-4 py-2.5">{s.quotes}</td>
                            <td className="text-right px-4 py-2.5 font-medium text-emerald-600">{s.sold}</td>
                            <td className="text-right px-4 py-2.5">
                              <span className={pct >= 30 ? 'text-emerald-600 font-semibold' : pct >= 15 ? 'text-amber-600' : 'text-red-500'}>{pct}%</span>
                            </td>
                            <td className="text-right px-4 py-2.5 font-semibold">{formatCurrency(s.revenue)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                );
              })()}
            </div>
          </Card>
        </TabsContent>

        {/* Contracts Tab */}
        <TabsContent value="contracts" className="mt-0">
          <Card className="overflow-hidden">
            <div className="px-5 py-3.5 border-b flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSignature className="w-4 h-4 text-emerald-600" />
                <h2 className="font-semibold text-sm">Signed Contracts</h2>
              </div>
              <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={() => navigate('/signed-contracts')}>
                Full Page <ArrowRight className="w-3 h-3" />
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/40">
                  <tr>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Customer</th>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Quote #</th>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Consultant</th>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Region</th>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Signed</th>
                    <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Total</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {quotes.filter(q => q.customer_signature).filter(q => !selectedRep || q.sales_rep_email === selectedRep).filter(q => !selectedRegion || q.region === selectedRegion).filter(q => !selectedDistrict || q.district === selectedDistrict)
                    .sort((a, b) => new Date(b.customer_signature_date || b.updated_date) - new Date(a.customer_signature_date || a.updated_date))
                    .map(q => (
                      <tr key={q.id} className="hover:bg-muted/20 transition-colors">
                        <td className="px-5 py-2.5 font-medium">{q.customer_name}</td>
                        <td className="px-5 py-2.5 text-muted-foreground">{q.quote_number || '—'}</td>
                        <td className="px-5 py-2.5 text-muted-foreground">{q.sales_rep_name || '—'}</td>
                        <td className="px-5 py-2.5 text-muted-foreground">{q.region || '—'}</td>
                        <td className="px-5 py-2.5 text-muted-foreground">{q.customer_signature_date ? new Date(q.customer_signature_date).toLocaleDateString() : '—'}</td>
                        <td className="px-4 py-2.5 text-right font-semibold">{formatCurrency(q.total || 0)}</td>
                        <td className="px-4 py-2.5 text-right">
                          <Button variant="ghost" size="sm" onClick={() => navigate(`/quote/${q.id}`)} className="h-7 text-xs gap-1">Open <ArrowRight className="w-3 h-3" /></Button>
                        </td>
                      </tr>
                    ))}
                  {quotes.filter(q => q.customer_signature).length === 0 && (
                    <tr><td colSpan={7} className="px-5 py-10 text-center text-sm text-muted-foreground">No signed contracts found</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* Unsigned Tab */}
        <TabsContent value="unsigned" className="mt-0">
          {(() => {
            const unsignedQuotes = quotes.filter(q => ['Sold', 'Sold Paid in Full'].includes(q.status))
              .filter(q => !selectedRep || q.sales_rep_email === selectedRep)
              .filter(q => !selectedRegion || q.region === selectedRegion)
              .filter(q => !selectedDistrict || q.district === selectedDistrict)
              .filter(q => !q.customer_signature || !q.rep_signature || !q.signed_contract_url)
              .sort((a, b) => new Date(b.updated_date) - new Date(a.updated_date));

            return (
              <Card className="overflow-hidden">
                <div className="px-5 py-3.5 border-b flex items-center gap-2">
                  <FileClock className="w-4 h-4 text-red-500" />
                  <h2 className="font-semibold text-sm">Sold Jobs — Incomplete Signatures</h2>
                  {unsignedQuotes.length > 0 && <span className="text-xs bg-red-100 text-red-700 font-medium px-2 py-0.5 rounded-full">{unsignedQuotes.length} need attention</span>}
                </div>
                {unsignedQuotes.length === 0 ? (
                  <div className="p-12 text-center">
                    <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
                    <p className="text-sm font-medium text-emerald-700">All sold jobs are fully signed!</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-muted/40">
                        <tr>
                          <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Customer</th>
                          <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Quote #</th>
                          <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Consultant</th>
                          <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Total</th>
                          <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Missing</th>
                          <th className="px-4 py-3" />
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {unsignedQuotes.map(q => {
                          const missing = [];
                          if (!q.rep_signature) missing.push({ label: 'Rep sig', color: 'bg-red-100 text-red-700' });
                          if (!q.customer_signature) missing.push({ label: 'Customer sig', color: 'bg-orange-100 text-orange-700' });
                          if (!q.signed_contract_url) missing.push({ label: 'Signed PDF', color: 'bg-amber-100 text-amber-700' });
                          return (
                            <tr key={q.id} className="hover:bg-red-50/30 transition-colors">
                              <td className="px-5 py-2.5 font-medium">{q.customer_name}</td>
                              <td className="px-5 py-2.5 text-muted-foreground">{q.quote_number || '—'}</td>
                              <td className="px-5 py-2.5 text-muted-foreground">{q.sales_rep_name || '—'}</td>
                              <td className="px-4 py-2.5 text-right font-semibold">{formatCurrency(q.total || 0)}</td>
                              <td className="px-5 py-2.5">
                                <div className="flex flex-wrap gap-1">
                                  {missing.map((m, i) => <span key={i} className={`px-2 py-0.5 rounded-full text-xs font-medium ${m.color}`}>{m.label}</span>)}
                                </div>
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                <Button variant="ghost" size="sm" onClick={() => navigate(`/quote/${q.id}`)} className="h-7 text-xs gap-1">Open <ArrowRight className="w-3 h-3" /></Button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            );
          })()}
        </TabsContent>

        {/* Materials Tab */}
        <TabsContent value="materials" className="space-y-5 mt-0">
          <div className="grid grid-cols-3 gap-3">
            <Card className="p-4 border-l-4 border-l-blue-500 flex items-center gap-3">
              <div className="p-2 rounded-lg bg-blue-50"><Package className="w-5 h-5 text-blue-600" /></div>
              <div><p className="text-xs text-muted-foreground">Total Orders</p><p className="text-xl font-bold">{materialOrders.length}</p></div>
            </Card>
            <Card className="p-4 border-l-4 border-l-amber-500 flex items-center gap-3">
              <div className="p-2 rounded-lg bg-amber-50"><Truck className="w-5 h-5 text-amber-600" /></div>
              <div><p className="text-xs text-muted-foreground">Incomplete</p><p className="text-xl font-bold text-amber-600">{materialOrders.filter(o => o.status === 'Incomplete').length}</p></div>
            </Card>
            <Card className="p-4 border-l-4 border-l-emerald-500 flex items-center gap-3">
              <div className="p-2 rounded-lg bg-emerald-50"><CheckCircle2 className="w-5 h-5 text-emerald-600" /></div>
              <div><p className="text-xs text-muted-foreground">Complete</p><p className="text-xl font-bold text-emerald-600">{materialOrders.filter(o => o.status === 'Complete').length}</p></div>
            </Card>
          </div>

          <Card className="overflow-hidden">
            <div className="px-5 py-3.5 border-b flex items-center justify-between">
              <div className="flex items-center gap-2"><Package className="w-4 h-4 text-primary" /><h2 className="font-semibold text-sm">Material Orders</h2></div>
              <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={() => navigate('/material-orders')}>View All <ArrowRight className="w-3 h-3" /></Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/40">
                  <tr>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Customer</th>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Order #</th>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Store</th>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Delivery</th>
                    <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Status</th>
                    <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Amount</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {materialOrders.length === 0 ? (
                    <tr><td colSpan={7} className="px-5 py-10 text-center text-sm text-muted-foreground">No material orders found</td></tr>
                  ) : (
                    materialOrders
                      .filter(o => !selectedRep || quotes.find(q => q.id === o.quote_id)?.sales_rep_email === selectedRep)
                      .filter(o => !selectedRegion || quotes.find(q => q.id === o.quote_id)?.region === selectedRegion)
                      .sort((a, b) => new Date(b.order_date || 0) - new Date(a.order_date || 0))
                      .map(order => (
                        <tr key={order.id} className="hover:bg-muted/20 transition-colors">
                          <td className="px-5 py-2.5 font-medium">{order.customer_name || '—'}</td>
                          <td className="px-5 py-2.5 text-muted-foreground">{order.order_number || '—'}</td>
                          <td className="px-5 py-2.5">{order.target_store_name || order.target_store_number || '—'}</td>
                          <td className="px-5 py-2.5 text-muted-foreground">{order.delivery_date ? new Date(order.delivery_date).toLocaleDateString() : '—'}</td>
                          <td className="px-5 py-2.5">
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${order.status === 'Complete' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                              {order.status || 'Incomplete'}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right font-medium">{formatCurrency(order.total_amount || 0)}</td>
                          <td className="px-4 py-2.5 text-right">
                            <Button variant="ghost" size="sm" onClick={() => navigate(`/material-order/${order.id}`)} className="h-7 text-xs gap-1">View <ArrowRight className="w-3 h-3" /></Button>
                          </td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* Commissions Tab */}
        <TabsContent value="commissions" className="mt-0">
          <CommissionBreakdown quotes={filteredQuotes} reports={reports} salesReps={salesReps} selectedRep={selectedRep} selectedRegion={selectedRegion} selectedDistrict={selectedDistrict} />
        </TabsContent>
      </Tabs>
    </div>
  );
}