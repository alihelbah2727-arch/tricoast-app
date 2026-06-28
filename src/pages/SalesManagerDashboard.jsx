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
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, Cell, PieChart, Pie, ScatterChart, Scatter
} from 'recharts';
import { formatCurrency } from '@/lib/quoteUtils';
import { TrendingUp, Users, DollarSign, Target, Calendar, Filter, ArrowRight, AlertTriangle, Clock, FileSignature, FileClock, Package, Truck, CheckCircle2 } from 'lucide-react';
import RepTargetTracker from '@/components/sales/RepTargetTracker';
import CommissionBreakdown from '@/components/sales/CommissionBreakdown';
import DashboardDailyBriefing from '@/components/dashboard/DashboardDailyBriefing';

const BAR_COLORS = ['#ea580c', '#1e3a5f', '#0d9488', '#7c3aed', '#db2777', '#ca8a04', '#16a34a'];

export default function SalesManagerDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = ['admin', 'sales_manager', 'finance'].includes(user?.role);

  // State for filters
  const [selectedRep, setSelectedRep] = useState(null);
  const [selectedRegion, setSelectedRegion] = useState('');
  const [selectedDistrict, setSelectedDistrict] = useState('');
  const [dateRange, setDateRange] = useState('all'); // all, month, quarter, year
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [targetMonth, setTargetMonth] = useState(new Date().toISOString().slice(0, 7));

  // Data fetching
  const { data: leads = [] } = useQuery({
    queryKey: ['sales-mgr-leads'],
    queryFn: () => base44.entities.Lead.list('-created_date', 500),
    enabled: isAdmin,
  });

  const { data: quotes = [] } = useQuery({
    queryKey: ['sales-mgr-quotes'],
    queryFn: () => base44.entities.Quote.list('-updated_date', 500),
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

  // Sales reps list
  const salesReps = useMemo(() => {
    return allUsers.filter(u => ['user', 'sales_manager'].includes(u.role));
  }, [allUsers]);

  // Derive unique regions and districts from leads + quotes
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

  // Date filter logic
  const getDateRange = () => {
    const now = new Date();
    let start = new Date(now.getFullYear(), 0, 1); // Default: Jan 1 this year

    if (dateRange === 'month') {
      start = new Date(now.getFullYear(), now.getMonth(), 1);
    } else if (dateRange === 'quarter') {
      const quarter = Math.floor(now.getMonth() / 3);
      start = new Date(now.getFullYear(), quarter * 3, 1);
    } else if (dateRange === 'year') {
      start = new Date(now.getFullYear(), 0, 1);
    } else if (dateRange === 'custom' && startDate) {
      start = new Date(startDate);
    }

    const end = endDate ? new Date(endDate) : now;
    return { start, end };
  };

  const { start: filterStart, end: filterEnd } = getDateRange();

  // Filter data
  const filteredLeads = useMemo(() => {
    return leads.filter(l => {
      const leadDate = new Date(l.created_date || 0);
      const inDateRange = leadDate >= filterStart && leadDate <= filterEnd;
      const inRep = !selectedRep || l.assigned_to_email === selectedRep;
      const inRegion = !selectedRegion || l.region === selectedRegion;
      const inDistrict = !selectedDistrict || l.district === selectedDistrict;
      return inDateRange && inRep && inRegion && inDistrict;
    });
  }, [leads, filterStart, filterEnd, selectedRep, selectedRegion, selectedDistrict]);

  const filteredQuotes = useMemo(() => {
    return quotes.filter(q => {
      const quoteDate = new Date(q.created_date || 0);
      const inDateRange = quoteDate >= filterStart && quoteDate <= filterEnd;
      const inRep = !selectedRep || q.sales_rep_email === selectedRep;
      const inRegion = !selectedRegion || q.region === selectedRegion;
      const inDistrict = !selectedDistrict || q.district === selectedDistrict;
      return inDateRange && inRep && inRegion && inDistrict;
    });
  }, [quotes, filterStart, filterEnd, selectedRep, selectedRegion, selectedDistrict]);

  // Calculate KPIs
  const totalLeads = filteredLeads.length;
  const totalQuotes = filteredQuotes.length;
  const soldQuotesArr = filteredQuotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');
  const soldQuotes = soldQuotesArr.length;
  const totalRevenue = soldQuotesArr.reduce((sum, q) => sum + (q.total || 0), 0);
  const avgDealSize = soldQuotes > 0 ? totalRevenue / soldQuotes : 0;
  const conversionRate = totalLeads > 0 ? Math.round((soldQuotes / totalLeads) * 100) : 0;
  const activeQuoteValue = filteredQuotes
    .filter(q => !['Sold', 'Sold Paid in Full', 'Merged'].includes(q.status))
    .reduce((sum, q) => sum + (q.total || 0), 0);
  const pipelineCoverage = totalRevenue > 0 ? (activeQuoteValue / totalRevenue).toFixed(1) : '—';

  // Rep performance data
  const repPerformanceData = useMemo(() => {
    return salesReps.map(rep => {
      const repLeads = filteredLeads.filter(l => l.assigned_to_email === rep.email);
      const repQuotes = filteredQuotes.filter(q => q.sales_rep_email === rep.email);
      const repSoldQuotes = repQuotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full');
      const repRevenue = repSoldQuotes.reduce((sum, q) => sum + (q.total || 0), 0);
      // Leads linked via quote's lead_id (auto-created from quote) + manually assigned leads
      const linkedLeadsFromQuotes = repQuotes.filter(q => q.lead_id).length;
      const totalLeadsCount = repLeads.length;
      const repConversion = totalLeadsCount > 0 ? Math.round((repSoldQuotes.length / totalLeadsCount) * 100) : 0;

      // Calculate total commission paid for this rep
      const repCommissionTotal = repQuotes.reduce((sum, q) => {
        const report = reports.find(r => r.quote_id === q.id);
        if (!report) return sum;
        return sum + (report.commission_paid_1 || 0) + (report.commission_paid_2 || 0) + (report.commission_paid_3 || 0);
      }, 0);

      return {
        name: rep.full_name?.split(' ')[0] || rep.email?.split('@')[0] || '?',
        fullName: rep.full_name || rep.email,
        email: rep.email,
        leads: totalLeadsCount,
        linkedLeadsFromQuotes,
        quotes: repQuotes.length,
        sold: repSoldQuotes.length,
        revenue: repRevenue,
        conversion: repConversion,
        commissionTotal: repCommissionTotal,
      };
    }).filter(r => r.leads > 0 || r.quotes > 0).sort((a, b) => b.revenue - a.revenue);
  }, [salesReps, filteredLeads, filteredQuotes, reports]);

  // Lead pipeline data
  const leadPipelineData = useMemo(() => {
    const statuses = {};
    filteredLeads.forEach(l => {
      statuses[l.status] = (statuses[l.status] || 0) + 1;
    });
    return Object.entries(statuses).map(([status, count]) => ({
      name: status,
      value: count,
      color: status === 'Sold' ? '#10b981' : status === 'In Progress' ? '#f59e0b' : '#6b7280',
    }));
  }, [filteredLeads]);

  // Aging quotes: pending (non-terminal) quotes not updated in > 14 days
  const agingQuotes = useMemo(() => {
    const now = new Date();
    const cutoff = 14 * 24 * 60 * 60 * 1000;
    const terminalStatuses = ['Sold', 'Sold Paid in Full', 'Merged'];
    return filteredQuotes.filter(q => {
      if (terminalStatuses.includes(q.status)) return false;
      const lastUpdated = new Date(q.updated_date || q.created_date || 0);
      return (now - lastUpdated) > cutoff;
    }).sort((a, b) => new Date(a.updated_date || a.created_date) - new Date(b.updated_date || b.created_date));
  }, [filteredQuotes]);

  const [showAgingDetail, setShowAgingDetail] = useState(false);
  const [showUnsignedDetail, setShowUnsignedDetail] = useState(false);

  const unsignedContractQuotes = useMemo(() => {
    const soldStatuses = ['Sold', 'Sold Paid in Full'];
    return quotes
      .filter(q => soldStatuses.includes(q.status))
      .filter(q => !q.customer_signature || !q.rep_signature || !q.signed_contract_url)
      .sort((a, b) => new Date(b.updated_date) - new Date(a.updated_date));
  }, [quotes]);

  // Pipeline funnel
  const pipelineStats = useMemo(() => {
    return {
      new: filteredLeads.filter(l => l.status === 'New').length,
      inProgress: filteredLeads.filter(l => l.status === 'In Progress').length,
      sold: filteredLeads.filter(l => l.status === 'Sold').length,
      lost: filteredLeads.filter(l => l.status === 'Lost').length,
    };
  }, [filteredLeads]);

  if (!isAdmin) {
    return (
      <div className="p-6 text-center text-muted-foreground">
        <p>Access restricted to Sales Managers and Admins only.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold">Sales Manager Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-1">Team performance, pipeline analytics, and revenue tracking</p>
      </div>

      <DashboardDailyBriefing />

      {/* Filters */}
      <Card className="p-4 space-y-4">
        <div className="flex items-center gap-2 mb-3">
          <Filter className="w-4 h-4 text-muted-foreground" />
          <h3 className="font-semibold text-sm">Filters</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Sales Rep Filter */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Consultant</label>
            <select
              value={selectedRep || ''}
              onChange={(e) => setSelectedRep(e.target.value || null)}
              className="w-full border rounded-md px-3 py-2 text-sm bg-background"
            >
              <option value="">All Consultants</option>
              {salesReps.map(rep => (
                <option key={rep.email} value={rep.email}>{rep.full_name || rep.email}</option>
              ))}
            </select>
          </div>

          {/* Region Filter */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Region</label>
            <select
              value={selectedRegion}
              onChange={(e) => { setSelectedRegion(e.target.value); setSelectedDistrict(''); }}
              className="w-full border rounded-md px-3 py-2 text-sm bg-background"
            >
              <option value="">All Regions</option>
              {regions.map(r => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>

          {/* District Filter */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">District</label>
            <select
              value={selectedDistrict}
              onChange={(e) => setSelectedDistrict(e.target.value)}
              className="w-full border rounded-md px-3 py-2 text-sm bg-background"
            >
              <option value="">All Districts</option>
              {districts.map(d => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>

          {/* Date Range Filter */}
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">Date Range</label>
            <select
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value)}
              className="w-full border rounded-md px-3 py-2 text-sm bg-background"
            >
              <option value="all">All Time</option>
              <option value="month">This Month</option>
              <option value="quarter">This Quarter</option>
              <option value="year">This Year</option>
              <option value="custom">Custom Range</option>
            </select>
          </div>

          {/* Custom Date Range (if selected) */}
          {dateRange === 'custom' && (
            <>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">Start Date</label>
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground mb-1 block">End Date</label>
                <Input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="text-sm"
                />
              </div>
            </>
          )}
        </div>
      </Card>

      {/* Unsigned Contracts Alert Panel */}
      {unsignedContractQuotes.length > 0 && (
        <Card className="border-l-4 border-l-red-500 overflow-hidden">
          <button
            className="w-full px-5 py-4 flex items-center justify-between hover:bg-muted/20 transition-colors"
            onClick={() => setShowUnsignedDetail(v => !v)}
          >
            <div className="flex items-center gap-3">
              <div className="p-1.5 rounded-lg bg-red-100">
                <FileClock className="w-4 h-4 text-red-600" />
              </div>
              <div className="text-left">
                <p className="font-semibold text-sm text-red-700">
                  {unsignedContractQuotes.length} Sold Job{unsignedContractQuotes.length !== 1 ? 's' : ''} — Incomplete Contract Signatures
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  These sold jobs are missing rep signature, customer signature, or signed contract PDF. Click to review.
                </p>
              </div>
            </div>
            <span className="text-xs text-red-600 font-medium shrink-0 ml-4">
              {showUnsignedDetail ? 'Hide ▲' : 'Show ▼'}
            </span>
          </button>

          {showUnsignedDetail && (
            <div className="border-t overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-red-50">
                  <tr>
                    <th className="text-left px-5 py-2.5 font-medium text-xs text-red-800">Customer</th>
                    <th className="text-left px-5 py-2.5 font-medium text-xs text-red-800">Quote #</th>
                    <th className="text-left px-5 py-2.5 font-medium text-xs text-red-800">Consultant</th>
                    <th className="text-right px-5 py-2.5 font-medium text-xs text-red-800">Total</th>
                    <th className="text-left px-5 py-2.5 font-medium text-xs text-red-800">What's Missing</th>
                    <th className="text-center px-5 py-2.5 font-medium text-xs text-red-800">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {unsignedContractQuotes.map(q => {
                    const missing = [];
                    if (!q.rep_signature) missing.push('Rep signature');
                    if (!q.customer_signature) missing.push('Customer signature');
                    if (!q.signed_contract_url) missing.push('Signed PDF');
                    return (
                      <tr key={q.id} className="hover:bg-red-50/50">
                        <td className="px-5 py-3 font-medium">{q.customer_name}</td>
                        <td className="px-5 py-3 text-muted-foreground">{q.quote_number || '—'}</td>
                        <td className="px-5 py-3 text-muted-foreground">{q.sales_rep_name || '—'}</td>
                        <td className="px-5 py-3 text-right font-medium">{formatCurrency(q.total || 0)}</td>
                        <td className="px-5 py-3">
                          <div className="flex flex-wrap gap-1">
                            {missing.map((m, i) => (
                              <span key={i} className="px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700">{m}</span>
                            ))}
                          </div>
                        </td>
                        <td className="px-5 py-3 text-center">
                          <Button variant="ghost" size="sm" onClick={() => navigate(`/quote/${q.id}`)} className="gap-1.5 text-xs">
                            Open <ArrowRight className="w-3 h-3" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Aging Quotes Alert Panel */}
      {agingQuotes.length > 0 && (
        <Card className="border-l-4 border-l-orange-500 overflow-hidden">
          <button
            className="w-full px-5 py-4 flex items-center justify-between hover:bg-muted/20 transition-colors"
            onClick={() => setShowAgingDetail(v => !v)}
          >
            <div className="flex items-center gap-3">
              <div className="p-1.5 rounded-lg bg-orange-100">
                <AlertTriangle className="w-4 h-4 text-orange-600" />
              </div>
              <div className="text-left">
                <p className="font-semibold text-sm text-orange-700">
                  {agingQuotes.length} Aging Quote{agingQuotes.length !== 1 ? 's' : ''} — No Activity in 14+ Days
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  These quotes are pending and haven't been updated recently. Click to review.
                </p>
              </div>
            </div>
            <span className="text-xs text-orange-600 font-medium shrink-0 ml-4">
              {showAgingDetail ? 'Hide ▲' : 'Show ▼'}
            </span>
          </button>

          {showAgingDetail && (
            <div className="border-t overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-orange-50">
                  <tr>
                    <th className="text-left px-5 py-2.5 font-medium text-xs text-orange-800">Customer</th>
                    <th className="text-left px-5 py-2.5 font-medium text-xs text-orange-800">Quote #</th>
                    <th className="text-left px-5 py-2.5 font-medium text-xs text-orange-800">Consultant</th>
                    <th className="text-left px-5 py-2.5 font-medium text-xs text-orange-800">Status</th>
                    <th className="text-right px-5 py-2.5 font-medium text-xs text-orange-800">Value</th>
                    <th className="text-right px-5 py-2.5 font-medium text-xs text-orange-800">Last Updated</th>
                    <th className="text-right px-5 py-2.5 font-medium text-xs text-orange-800">Days Idle</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {agingQuotes.map(q => {
                    const lastUpdated = new Date(q.updated_date || q.created_date);
                    const daysIdle = Math.floor((new Date() - lastUpdated) / (1000 * 60 * 60 * 24));
                    return (
                      <tr key={q.id} className="hover:bg-orange-50/50">
                        <td className="px-5 py-3 font-medium">{q.customer_name}</td>
                        <td className="px-5 py-3 text-muted-foreground">{q.quote_number || '—'}</td>
                        <td className="px-5 py-3 text-muted-foreground">{q.sales_rep_name || '—'}</td>
                        <td className="px-5 py-3">
                          <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-muted text-muted-foreground">{q.status}</span>
                        </td>
                        <td className="px-5 py-3 text-right font-medium">{formatCurrency(q.total || 0)}</td>
                        <td className="px-5 py-3 text-right text-muted-foreground">{lastUpdated.toLocaleDateString()}</td>
                        <td className="px-5 py-3 text-right">
                          <span className={`font-bold ${daysIdle >= 30 ? 'text-red-600' : 'text-orange-600'}`}>
                            {daysIdle}d
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Total Leads</p>
          <p className="text-3xl font-bold">{totalLeads}</p>
          <p className="text-xs text-muted-foreground mt-1">{pipelineStats.sold} sold</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Total Quotes</p>
          <p className="text-3xl font-bold">{totalQuotes}</p>
          <p className="text-xs text-emerald-600 mt-1">{soldQuotes} closed</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Total Revenue</p>
          <p className="text-2xl font-bold text-emerald-600">{formatCurrency(totalRevenue)}</p>
          <p className="text-xs text-muted-foreground mt-1">from sold quotes</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Conversion Rate</p>
          <p className="text-3xl font-bold text-blue-600">{conversionRate}%</p>
          <p className="text-xs text-muted-foreground mt-1">lead to sold</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Avg Deal Size</p>
          <p className="text-2xl font-bold text-purple-600">{formatCurrency(avgDealSize)}</p>
          <p className="text-xs text-muted-foreground mt-1">per sold quote</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Pipeline Coverage</p>
          <p className="text-3xl font-bold text-amber-600">{pipelineCoverage}x</p>
          <p className="text-xs text-muted-foreground mt-1">open vs. closed value</p>
        </Card>
        <Card
          className={`p-4 cursor-pointer transition-colors hover:bg-muted/30 ${agingQuotes.length > 0 ? 'border-orange-300' : ''}`}
          onClick={() => agingQuotes.length > 0 && setShowAgingDetail(v => !v)}
        >
          <div className="flex items-center gap-1.5 mb-1">
            <Clock className="w-3 h-3 text-orange-500" />
            <p className="text-xs text-muted-foreground">Aging Quotes</p>
          </div>
          <p className={`text-3xl font-bold ${agingQuotes.length > 0 ? 'text-orange-600' : 'text-foreground'}`}>
            {agingQuotes.length}
          </p>
          <p className="text-xs text-muted-foreground mt-1">pending 14+ days</p>
        </Card>
      </div>

      {/* Main Tabs */}
      <Tabs defaultValue="reps">
        <TabsList className="grid w-full sm:w-auto sm:inline-flex grid-cols-3 sm:grid-cols-4 lg:grid-cols-7 flex-wrap gap-1">
          <TabsTrigger value="reps">Consultants</TabsTrigger>
          <TabsTrigger value="pipeline">Lead Pipeline</TabsTrigger>
          <TabsTrigger value="analytics">Analytics</TabsTrigger>
          <TabsTrigger value="contracts" className="flex items-center gap-1.5">
            <FileSignature className="w-3.5 h-3.5" /> Contracts
            {quotes.filter(q => q.customer_signature).length > 0 && (
              <span className="ml-1 bg-emerald-600 text-white text-xs rounded-full px-1.5 py-0.5 leading-none">
                {quotes.filter(q => q.customer_signature).length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="unsigned" className="flex items-center gap-1.5">
            <FileClock className="w-3.5 h-3.5" /> Unsigned
            {(() => {
              const soldStatuses = ['Sold', 'Sold Paid in Full'];
              const count = quotes.filter(q => soldStatuses.includes(q.status) && (!q.customer_signature || !q.rep_signature || !q.signed_contract_url)).length;
              return count > 0 ? (
                <span className="ml-1 bg-red-600 text-white text-xs rounded-full px-1.5 py-0.5 leading-none">{count}</span>
              ) : null;
            })()}
          </TabsTrigger>
          <TabsTrigger value="materials" className="flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5" /> Material Status
            {materialOrders.filter(o => o.status !== 'Delivered').length > 0 && (
              <span className="ml-1 bg-amber-600 text-white text-xs rounded-full px-1.5 py-0.5 leading-none">
                {materialOrders.filter(o => o.status !== 'Delivered').length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="commissions" className="flex items-center gap-1.5">
            <DollarSign className="w-3.5 h-3.5" /> Commissions
          </TabsTrigger>
        </TabsList>

        {/* Sales Reps Performance Tab */}
        <TabsContent value="reps" className="space-y-6 mt-4">
          {/* Monthly Target Tracker */}
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-muted-foreground">Target month:</span>
            <Input
              type="month"
              value={targetMonth}
              onChange={e => setTargetMonth(e.target.value)}
              className="w-44 text-sm h-8"
            />
          </div>
          <RepTargetTracker repPerformanceData={repPerformanceData} selectedMonth={targetMonth} canEdit={user?.role === 'admin' || user?.role === 'sales_manager'} />

          {/* Rep Revenue Chart */}
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-emerald-600" />
              <h2 className="font-semibold text-sm">Revenue by Consultant</h2>
            </div>
            <div className="p-5">
              {repPerformanceData.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-10">No data available</p>
              ) : (
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={repPerformanceData} barCategoryGap="20%">
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} />
                    <Tooltip
                      formatter={(value) => formatCurrency(value)}
                      labelFormatter={(label) => `Revenue: ${label}`}
                    />
                    <Bar dataKey="revenue" radius={[4, 4, 0, 0]}>
                      {repPerformanceData.map((_, i) => (
                        <Cell key={i} fill={BAR_COLORS[i % BAR_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </Card>

          {/* Rep Details Table */}
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b flex items-center gap-2">
              <Users className="w-4 h-4 text-primary" />
              <h2 className="font-semibold text-sm">Consultant Details</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/30">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium text-xs">Consultant Name</th>
                    <th className="text-right px-5 py-3 font-medium text-xs">Leads</th>
                    <th className="text-right px-5 py-3 font-medium text-xs">Quotes w/ Lead</th>
                    <th className="text-right px-5 py-3 font-medium text-xs">Total Quotes</th>
                    <th className="text-right px-5 py-3 font-medium text-xs">Sold</th>
                    <th className="text-right px-5 py-3 font-medium text-xs">Conversion</th>
                    <th className="text-right px-5 py-3 font-medium text-xs">Revenue</th>
                    <th className="text-right px-5 py-3 font-medium text-xs">Commission Paid</th>
                    <th className="text-center px-5 py-3 font-medium text-xs">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {repPerformanceData.map(rep => (
                    <tr key={rep.email} className="hover:bg-muted/20">
                      <td className="px-5 py-3">
                        <button
                          onClick={() => setSelectedRep(rep.email)}
                          className="text-sm font-medium hover:text-primary underline"
                        >
                          {rep.fullName}
                        </button>
                      </td>
                      <td className="text-right px-5 py-3 text-sm">{rep.leads}</td>
                      <td className="text-right px-5 py-3 text-sm">
                        <span className={`font-medium ${rep.linkedLeadsFromQuotes === rep.quotes ? 'text-emerald-600' : rep.linkedLeadsFromQuotes > 0 ? 'text-amber-600' : 'text-muted-foreground'}`}>
                          {rep.linkedLeadsFromQuotes}
                        </span>
                        <span className="text-xs text-muted-foreground ml-1">/ {rep.quotes}</span>
                      </td>
                      <td className="text-right px-5 py-3 text-sm">{rep.quotes}</td>
                      <td className="text-right px-5 py-3 text-sm font-medium text-emerald-600">{rep.sold}</td>
                      <td className="text-right px-5 py-3 text-sm">
                        <span className={`font-medium ${
                          rep.conversion >= 40 ? 'text-emerald-600' : rep.conversion >= 20 ? 'text-amber-600' : 'text-red-600'
                        }`}>
                          {rep.conversion}%
                        </span>
                      </td>
                      <td className="text-right px-5 py-3 text-sm font-medium">{formatCurrency(rep.revenue)}</td>
                      <td className="text-right px-5 py-3 text-sm font-medium text-emerald-600">{formatCurrency(rep.commissionTotal)}</td>
                      <td className="text-center px-5 py-3">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => navigate('/sales-rep/' + rep.email)}
                          className="gap-1.5"
                        >
                          View <ArrowRight className="w-3 h-3" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Conversion Rate by Rep */}
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-blue-600" />
              <h2 className="font-semibold text-sm">Conversion Rate by Consultant</h2>
            </div>
            <div className="p-5">
              {repPerformanceData.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-10">No data available</p>
              ) : (
                <ResponsiveContainer width="100%" height={Math.max(250, repPerformanceData.length * 40)}>
                  <BarChart data={repPerformanceData} layout="vertical" barCategoryGap="15%">
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis type="number" domain={[0, 100]} tickFormatter={v => `${v}%`} tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={60} />
                    <Tooltip formatter={(value) => `${value}%`} />
                    <Bar dataKey="conversion" radius={[0, 4, 4, 0]}>
                      {repPerformanceData.map((entry, i) => (
                        <Cell
                          key={i}
                          fill={entry.conversion >= 40 ? '#10b981' : entry.conversion >= 20 ? '#f59e0b' : '#ef4444'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </Card>
        </TabsContent>

        {/* Lead Pipeline Tab */}
        <TabsContent value="pipeline" className="space-y-6 mt-4">
          {/* Pipeline Funnel */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-4 border-l-4 border-l-blue-500">
              <p className="text-xs text-muted-foreground mb-1">New Leads</p>
              <p className="text-3xl font-bold text-blue-600">{pipelineStats.new}</p>
              <p className="text-xs text-muted-foreground mt-1">{totalLeads > 0 ? Math.round((pipelineStats.new / totalLeads) * 100) : 0}% of pipeline</p>
            </Card>
            <Card className="p-4 border-l-4 border-l-amber-500">
              <p className="text-xs text-muted-foreground mb-1">In Progress</p>
              <p className="text-3xl font-bold text-amber-600">{pipelineStats.inProgress}</p>
              <p className="text-xs text-muted-foreground mt-1">{totalLeads > 0 ? Math.round((pipelineStats.inProgress / totalLeads) * 100) : 0}% of pipeline</p>
            </Card>
            <Card className="p-4 border-l-4 border-l-emerald-500">
              <p className="text-xs text-muted-foreground mb-1">Sold</p>
              <p className="text-3xl font-bold text-emerald-600">{pipelineStats.sold}</p>
              <p className="text-xs text-muted-foreground mt-1">{totalLeads > 0 ? Math.round((pipelineStats.sold / totalLeads) * 100) : 0}% conversion</p>
            </Card>
            <Card className="p-4 border-l-4 border-l-red-500">
              <p className="text-xs text-muted-foreground mb-1">Lost</p>
              <p className="text-3xl font-bold text-red-600">{pipelineStats.lost}</p>
              <p className="text-xs text-muted-foreground mt-1">{totalLeads > 0 ? Math.round((pipelineStats.lost / totalLeads) * 100) : 0}% lost rate</p>
            </Card>
          </div>

          {/* Pipeline Pie Chart */}
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b flex items-center gap-2">
              <Target className="w-4 h-4 text-purple-600" />
              <h2 className="font-semibold text-sm">Lead Status Distribution</h2>
            </div>
            <div className="p-5">
              {leadPipelineData.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-10">No data available</p>
              ) : (
                <ResponsiveContainer width="100%" height={300}>
                  <PieChart>
                    <Pie
                      data={leadPipelineData}
                      cx="50%" cy="50%"
                      outerRadius={100}
                      dataKey="value"
                      label={({ name, value, percent }) => `${name}: ${value} (${(percent * 100).toFixed(0)}%)`}
                      labelLine={false}
                    >
                      {leadPipelineData.map((entry, i) => (
                        <Cell key={i} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
          </Card>

          {/* Recent Leads */}
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-blue-600" />
                <h2 className="font-semibold text-sm">Recent Leads</h2>
              </div>
              <Button variant="ghost" size="sm" className="gap-1.5 text-xs" onClick={() => navigate('/leads')}>
                View All <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/30">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium text-xs">Customer</th>
                    <th className="text-left px-5 py-3 font-medium text-xs">Assigned To</th>
                    <th className="text-left px-5 py-3 font-medium text-xs">Type</th>
                    <th className="text-left px-5 py-3 font-medium text-xs">Status</th>
                    <th className="text-left px-5 py-3 font-medium text-xs">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredLeads.slice(0, 8).map(lead => (
                    <tr key={lead.id} className="hover:bg-muted/20">
                      <td className="px-5 py-3">
                        <button onClick={() => navigate('/leads')} className="text-sm font-medium hover:text-primary underline">
                          {lead.customer_name}
                        </button>
                      </td>
                      <td className="px-5 py-3 text-sm text-muted-foreground">{lead.assigned_to_name || '—'}</td>
                      <td className="px-5 py-3 text-sm">{lead.renovation_type || '—'}</td>
                      <td className="px-5 py-3 text-sm">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                          lead.status === 'Sold' ? 'bg-emerald-50 text-emerald-700' :
                          lead.status === 'In Progress' ? 'bg-amber-50 text-amber-700' :
                          lead.status === 'New' ? 'bg-blue-50 text-blue-700' :
                          'bg-muted text-muted-foreground'
                        }`}>
                          {lead.status}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-sm text-muted-foreground">{new Date(lead.created_date).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* Advanced Analytics Tab */}
        <TabsContent value="analytics" className="space-y-6 mt-4">
          {/* Margin % per Sales Rep */}
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-purple-600" />
              <h2 className="font-semibold text-sm">Margin % by Consultant & Quote</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/30">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium text-xs">Consultant</th>
                    <th className="text-left px-5 py-3 font-medium text-xs">Quote #</th>
                    <th className="text-left px-5 py-3 font-medium text-xs">Customer</th>
                    <th className="text-right px-5 py-3 font-medium text-xs">Total</th>
                    <th className="text-right px-5 py-3 font-medium text-xs">Cost</th>
                    <th className="text-right px-5 py-3 font-medium text-xs">Margin $</th>
                    <th className="text-right px-5 py-3 font-medium text-xs">Margin %</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredQuotes
                    .filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full')
                    .map(q => {
                      const report = reports.find(r => r.quote_id === q.id);
                      const totalCost = (report?.labour_cost || 0) + (report?.plumbing_cost || 0) + (report?.electrical_cost || 0) + (report?.hvac_cost || 0);
                      const margin = (q.total || 0) - totalCost;
                      const marginPct = (q.total || 0) > 0 ? ((margin / (q.total || 0)) * 100).toFixed(1) : 0;
                      return (
                        <tr key={q.id} className="hover:bg-muted/20">
                          <td className="px-5 py-3 text-sm font-medium">{q.sales_rep_name || '—'}</td>
                          <td className="px-5 py-3 text-sm text-muted-foreground">{q.quote_number || '—'}</td>
                          <td className="px-5 py-3 text-sm">{q.customer_name}</td>
                          <td className="text-right px-5 py-3 text-sm font-medium">{formatCurrency(q.total || 0)}</td>
                          <td className="text-right px-5 py-3 text-sm">{formatCurrency(totalCost)}</td>
                          <td className="text-right px-5 py-3 text-sm font-medium text-emerald-600">{formatCurrency(margin)}</td>
                          <td className="text-right px-5 py-3 text-sm font-bold">
                            <span className={marginPct >= 30 ? 'text-emerald-600' : marginPct >= 15 ? 'text-amber-600' : 'text-red-600'}>
                              {marginPct}%
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* POS Sold vs ERP Sold */}
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-blue-600" />
              <h2 className="font-semibold text-sm">POS Sold vs ERP Sold Status</h2>
            </div>
            <div className="p-5">
              {(() => {
                const posData = {
                  'Sold': filteredQuotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full').length,
                  'Not Sold': filteredQuotes.filter(q => !['Sold', 'Sold Paid in Full'].includes(q.status)).length,
                };
                const erpData = {
                  'Payment Received': filteredQuotes.filter(q => q.status === 'Sold Paid in Full').length,
                  'Payment Pending': filteredQuotes.filter(q => q.status === 'Sold' && q.status !== 'Sold Paid in Full').length,
                  'Not Yet Sold': filteredQuotes.filter(q => !['Sold', 'Sold Paid in Full'].includes(q.status)).length,
                };
                return (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                      <div>
                        <h3 className="font-medium text-sm mb-4">POS Sales Status</h3>
                        <div className="space-y-2">
                          {Object.entries(posData).map(([status, count]) => (
                            <div key={status} className="flex items-center justify-between">
                              <span className="text-sm text-muted-foreground">{status}</span>
                              <div className="flex items-center gap-3">
                                <div className="w-32 h-2 bg-muted rounded-full overflow-hidden">
                                  <div
                                    className={`h-full ${status === 'Sold' ? 'bg-emerald-500' : 'bg-red-500'}`}
                                    style={{ width: `${((count / (posData.Sold + posData['Not Sold'])) || 0) * 100}%` }}
                                  />
                                </div>
                                <span className="text-sm font-semibold w-16 text-right">{count} ({filteredQuotes.length > 0 ? Math.round((count / filteredQuotes.length) * 100) : 0}%)</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div>
                        <h3 className="font-medium text-sm mb-4">ERP Payment Status</h3>
                        <div className="space-y-2">
                          {Object.entries(erpData).map(([status, count]) => (
                            <div key={status} className="flex items-center justify-between">
                              <span className="text-sm text-muted-foreground">{status}</span>
                              <div className="flex items-center gap-3">
                                <div className="w-32 h-2 bg-muted rounded-full overflow-hidden">
                                  <div
                                    className={`h-full ${status === 'Payment Received' ? 'bg-emerald-500' : status === 'Payment Pending' ? 'bg-amber-500' : 'bg-slate-400'}`}
                                    style={{ width: `${((count / filteredQuotes.length) || 0) * 100}%` }}
                                  />
                                </div>
                                <span className="text-sm font-semibold w-16 text-right">{count} ({filteredQuotes.length > 0 ? Math.round((count / filteredQuotes.length) * 100) : 0}%)</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </Card>

          {/* Monthly Store Performance */}
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b flex items-center gap-2">
              <Users className="w-4 h-4 text-primary" />
              <h2 className="font-semibold text-sm">Monthly Store Performance</h2>
            </div>
            <div className="p-5">
              {(() => {
                const storeStats = {};
                filteredQuotes.forEach(q => {
                  const store = q.store_number || 'Unknown';
                  if (!storeStats[store]) {
                    storeStats[store] = { name: q.store_name || store, quotes: 0, sold: 0, revenue: 0 };
                  }
                  storeStats[store].quotes += 1;
                  if (q.status === 'Sold' || q.status === 'Sold Paid in Full') {
                    storeStats[store].sold += 1;
                    storeStats[store].revenue += q.total || 0;
                  }
                });
                const storeData = Object.values(storeStats).sort((a, b) => b.revenue - a.revenue);
                return storeData.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-10">No store data available</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="border-b bg-muted/30">
                        <tr>
                          <th className="text-left px-5 py-3 font-medium text-xs">Store</th>
                          <th className="text-right px-5 py-3 font-medium text-xs">Total Quotes</th>
                          <th className="text-right px-5 py-3 font-medium text-xs">Sold</th>
                          <th className="text-right px-5 py-3 font-medium text-xs">Conversion %</th>
                          <th className="text-right px-5 py-3 font-medium text-xs">Revenue</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {storeData.map(store => (
                          <tr key={store.name} className="hover:bg-muted/20">
                            <td className="px-5 py-3 text-sm font-medium">{store.name}</td>
                            <td className="text-right px-5 py-3 text-sm">{store.quotes}</td>
                            <td className="text-right px-5 py-3 text-sm font-medium text-emerald-600">{store.sold}</td>
                            <td className="text-right px-5 py-3 text-sm">
                              <span className={store.quotes > 0 && ((store.sold / store.quotes) * 100) >= 30 ? 'text-emerald-600 font-semibold' : store.quotes > 0 && ((store.sold / store.quotes) * 100) >= 15 ? 'text-amber-600' : 'text-red-600'}>
                                {store.quotes > 0 ? Math.round((store.sold / store.quotes) * 100) : 0}%
                              </span>
                            </td>
                            <td className="text-right px-5 py-3 text-sm font-semibold">{formatCurrency(store.revenue)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>
          </Card>
        </TabsContent>

        {/* Material Status Tab */}
        <TabsContent value="materials" className="space-y-6 mt-4">
          {/* Material Status Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="p-4 border-l-4 border-l-blue-500">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-blue-100">
                  <Package className="w-5 h-5 text-blue-600" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Total Orders</p>
                  <p className="text-2xl font-bold">{materialOrders.length}</p>
                </div>
              </div>
            </Card>
            <Card className="p-4 border-l-4 border-l-amber-500">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-amber-100">
                  <Truck className="w-5 h-5 text-amber-600" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">In Transit</p>
                  <p className="text-2xl font-bold text-amber-600">{materialOrders.filter(o => o.status === 'Ordered' || o.status === 'Shipped').length}</p>
                </div>
              </div>
            </Card>
            <Card className="p-4 border-l-4 border-l-emerald-500">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-emerald-100">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Delivered</p>
                  <p className="text-2xl font-bold text-emerald-600">{materialOrders.filter(o => o.status === 'Delivered').length}</p>
                </div>
              </div>
            </Card>
          </div>

          {/* Material Orders Table */}
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-primary" />
                <h2 className="font-semibold text-sm">Material Orders by Job</h2>
              </div>
              <Button variant="ghost" size="sm" className="gap-1.5 text-xs" onClick={() => navigate('/material-orders')}>
                View All <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/30">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium text-xs">Customer</th>
                    <th className="text-left px-5 py-3 font-medium text-xs">Order #</th>
                    <th className="text-left px-5 py-3 font-medium text-xs">Store</th>
                    <th className="text-left px-5 py-3 font-medium text-xs">Order Date</th>
                    <th className="text-left px-5 py-3 font-medium text-xs">Delivery Date</th>
                    <th className="text-left px-5 py-3 font-medium text-xs">Status</th>
                    <th className="text-right px-5 py-3 font-medium text-xs">Total Amount</th>
                    <th className="text-center px-5 py-3 font-medium text-xs">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {materialOrders.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-5 py-10 text-center text-muted-foreground">
                        <Package className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
                        <p>No material orders found</p>
                      </td>
                    </tr>
                  ) : (
                    materialOrders
                      .filter(o => {
                        if (!selectedRep) return true;
                        const quote = quotes.find(q => q.id === o.quote_id);
                        return quote?.sales_rep_email === selectedRep;
                      })
                      .filter(o => {
                        if (!selectedRegion) return true;
                        const quote = quotes.find(q => q.id === o.quote_id);
                        return quote?.region === selectedRegion;
                      })
                      .sort((a, b) => new Date(b.order_date || 0) - new Date(a.order_date || 0))
                      .map(order => {
                       const quote = quotes.find(q => q.id === order.quote_id);
                       const orderStatus = order.status || 'Incomplete';
                       const statusColors = {
                         Incomplete: 'bg-amber-100 text-amber-700',
                         Complete: 'bg-emerald-100 text-emerald-700',
                       };
                       return (
                         <tr key={order.id} className="hover:bg-muted/20">
                           <td className="px-5 py-3 font-medium">{order.customer_name || '—'}</td>
                           <td className="px-5 py-3 text-muted-foreground">{order.order_number || '—'}</td>
                           <td className="px-5 py-3 text-sm">{order.target_store_name || order.target_store_number || '—'}</td>
                           <td className="px-5 py-3 text-muted-foreground">
                             {order.order_date ? new Date(order.order_date).toLocaleDateString() : '—'}
                           </td>
                           <td className="px-5 py-3 text-muted-foreground">
                             {order.delivery_date ? new Date(order.delivery_date).toLocaleDateString() : '—'}
                           </td>
                           <td className="px-5 py-3">
                             <span className={`px-2 py-1 rounded-full text-xs font-medium ${statusColors[orderStatus] || 'bg-muted text-muted-foreground'}`}>
                               {orderStatus}
                             </span>
                           </td>
                            <td className="px-5 py-3 text-right font-medium">
                              {formatCurrency(order.total_amount || order.total_value || 0)}
                            </td>
                            <td className="px-5 py-3 text-center">
                              <Button variant="ghost" size="sm" onClick={() => navigate(`/material-order/${order.id}`)} className="gap-1.5 text-xs">
                                View <ArrowRight className="w-3 h-3" />
                              </Button>
                            </td>
                          </tr>
                        );
                      })
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </TabsContent>

        {/* Commissions Tab */}
        <TabsContent value="commissions" className="space-y-6 mt-4">
          <CommissionBreakdown 
            quotes={filteredQuotes}
            reports={reports}
            salesReps={salesReps}
            selectedRep={selectedRep}
            selectedRegion={selectedRegion}
            selectedDistrict={selectedDistrict}
          />
        </TabsContent>

        {/* Unsigned Contracts Tab */}
        <TabsContent value="unsigned" className="space-y-4 mt-4">
          {(() => {
            const soldStatuses = ['Sold', 'Sold Paid in Full'];
            const unsignedQuotes = quotes
              .filter(q => soldStatuses.includes(q.status))
              .filter(q => !selectedRep || q.sales_rep_email === selectedRep)
              .filter(q => !selectedRegion || q.region === selectedRegion)
              .filter(q => !selectedDistrict || q.district === selectedDistrict)
              .filter(q => !q.customer_signature || !q.rep_signature || !q.signed_contract_url)
              .sort((a, b) => new Date(b.updated_date) - new Date(a.updated_date));

            const getMissingReasons = (q) => {
              const reasons = [];
              if (!q.rep_signature) reasons.push({ label: 'Rep signature missing', color: 'bg-red-100 text-red-700' });
              if (!q.customer_signature) reasons.push({ label: 'Customer signature missing', color: 'bg-orange-100 text-orange-700' });
              if (!q.signed_contract_url) reasons.push({ label: 'Signed contract PDF not uploaded', color: 'bg-amber-100 text-amber-700' });
              return reasons;
            };

            return (
              <Card className="overflow-hidden">
                <div className="px-5 py-4 border-b flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FileClock className="w-4 h-4 text-red-600" />
                    <h2 className="font-semibold text-sm">Sold Jobs — Incomplete Signatures</h2>
                    <span className="text-xs text-muted-foreground">({unsignedQuotes.length} requiring attention)</span>
                  </div>
                </div>
                {unsignedQuotes.length === 0 ? (
                  <div className="p-10 text-center">
                    <FileSignature className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
                    <p className="text-sm font-medium text-emerald-700">All sold jobs are fully signed!</p>
                    <p className="text-xs text-muted-foreground mt-1">No missing signatures or contract documents.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="border-b bg-muted/30">
                        <tr>
                          <th className="text-left px-5 py-3 font-medium text-xs">Customer</th>
                          <th className="text-left px-5 py-3 font-medium text-xs">Quote #</th>
                          <th className="text-left px-5 py-3 font-medium text-xs">Consultant</th>
                          <th className="text-left px-5 py-3 font-medium text-xs">Region</th>
                          <th className="text-right px-5 py-3 font-medium text-xs">Total</th>
                          <th className="text-left px-5 py-3 font-medium text-xs">Missing / Reason</th>
                          <th className="text-center px-5 py-3 font-medium text-xs">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {unsignedQuotes.map(q => {
                          const reasons = getMissingReasons(q);
                          return (
                            <tr key={q.id} className="hover:bg-red-50/30">
                              <td className="px-5 py-3 font-medium">{q.customer_name}</td>
                              <td className="px-5 py-3 text-muted-foreground">{q.quote_number || '—'}</td>
                              <td className="px-5 py-3 text-muted-foreground">{q.sales_rep_name || '—'}</td>
                              <td className="px-5 py-3 text-muted-foreground">{q.region || '—'}</td>
                              <td className="px-5 py-3 text-right font-semibold">{formatCurrency(q.total || 0)}</td>
                              <td className="px-5 py-3">
                                <div className="flex flex-wrap gap-1">
                                  {reasons.map((r, i) => (
                                    <span key={i} className={`px-2 py-0.5 rounded-full text-xs font-medium ${r.color}`}>{r.label}</span>
                                  ))}
                                </div>
                              </td>
                              <td className="px-5 py-3 text-center">
                                <Button variant="ghost" size="sm" onClick={() => navigate(`/quote/${q.id}`)} className="gap-1.5 text-xs">
                                  Open <ArrowRight className="w-3 h-3" />
                                </Button>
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

        {/* Signed Contracts Tab */}
        <TabsContent value="contracts" className="space-y-4 mt-4">
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSignature className="w-4 h-4 text-emerald-600" />
                <h2 className="font-semibold text-sm">Signed Contracts</h2>
                <span className="text-xs text-muted-foreground">
                  ({quotes.filter(q => q.customer_signature && (!selectedRep || q.sales_rep_email === selectedRep) && (!selectedRegion || q.region === selectedRegion)).length} total)
                </span>
              </div>
              <Button variant="ghost" size="sm" className="gap-1.5 text-xs" onClick={() => navigate('/signed-contracts')}>
                View Full Page <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/30">
                  <tr>
                    <th className="text-left px-5 py-3 font-medium text-xs">Customer</th>
                    <th className="text-left px-5 py-3 font-medium text-xs">Quote #</th>
                    <th className="text-left px-5 py-3 font-medium text-xs">Consultant</th>
                    <th className="text-left px-5 py-3 font-medium text-xs">Region</th>
                    <th className="text-left px-5 py-3 font-medium text-xs">Signed Date</th>
                    <th className="text-right px-5 py-3 font-medium text-xs">Total</th>
                    <th className="text-center px-5 py-3 font-medium text-xs">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {quotes
                    .filter(q => q.customer_signature)
                    .filter(q => !selectedRep || q.sales_rep_email === selectedRep)
                    .filter(q => !selectedRegion || q.region === selectedRegion)
                    .filter(q => !selectedDistrict || q.district === selectedDistrict)
                    .sort((a, b) => new Date(b.customer_signature_date || b.updated_date) - new Date(a.customer_signature_date || a.updated_date))
                    .map(q => (
                      <tr key={q.id} className="hover:bg-muted/20">
                        <td className="px-5 py-3 font-medium">{q.customer_name}</td>
                        <td className="px-5 py-3 text-muted-foreground">{q.quote_number || '—'}</td>
                        <td className="px-5 py-3 text-muted-foreground">{q.sales_rep_name || '—'}</td>
                        <td className="px-5 py-3 text-muted-foreground">{q.region || '—'}</td>
                        <td className="px-5 py-3 text-muted-foreground">
                          {q.customer_signature_date ? new Date(q.customer_signature_date).toLocaleDateString() : '—'}
                        </td>
                        <td className="px-5 py-3 text-right font-semibold">{formatCurrency(q.total || 0)}</td>
                        <td className="px-5 py-3 text-center">
                          <Button variant="ghost" size="sm" onClick={() => navigate(`/quote/${q.id}`)} className="gap-1.5 text-xs">
                            Open <ArrowRight className="w-3 h-3" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
              {quotes.filter(q => q.customer_signature).length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-10">No signed contracts found</p>
              )}
            </div>
          </Card>
        </TabsContent>
        </Tabs>
        </div>
        );
        }