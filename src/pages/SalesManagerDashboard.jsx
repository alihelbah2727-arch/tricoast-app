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
import DateRangeFilter, { getDateBounds } from '@/components/shared/DateRangeFilter';
import { formatCurrency } from '@/lib/quoteUtils';
import {
  TrendingUp, Users, DollarSign, Target, Calendar, Filter,
  ArrowRight, Clock, FileSignature, FileClock, Package, Truck,
  CheckCircle2, ChevronDown, X, BarChart2, Percent, Send, GitCompare
} from 'lucide-react';
import RepTargetTracker from '@/components/sales/RepTargetTracker';
import CommissionBreakdown from '@/components/sales/CommissionBreakdown';
import MonthlySalesTrendChart from '@/components/sales/MonthlySalesTrendChart';
import QuotesDashboard from '@/pages/QuotesDashboard';
import MaterialsStatus from '@/pages/MaterialsStatus';
import ComparisonView from '@/components/sales/ComparisonView';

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
      <p className={`text-base font-bold leading-tight truncate ${color}`} title={value}>{value}</p>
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
  const [selectedStore, setSelectedStore] = useState('');
  const [dateRange, setDateRange] = useState('ytd');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [targetMonth, setTargetMonth] = useState(new Date().toISOString().slice(0, 7));
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [storeSearch, setStoreSearch] = useState('');
  const [storeDropdownOpen, setStoreDropdownOpen] = useState(false);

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

  const isSalesManagerWithRegions = user?.role === 'sales_manager' && user?.managed_regions?.length > 0;

  const salesReps = useMemo(() => {
    return allUsers.filter(u => {
      if (!['user', 'sales_manager'].includes(u.role)) return false;
      if (isSalesManagerWithRegions && !user.managed_regions.includes(u.region)) return false;
      return true;
    });
  }, [allUsers, user, isSalesManagerWithRegions]);

  const regions = useMemo(() => {
    const set = new Set();
    leads.forEach(l => l.region && (!isSalesManagerWithRegions || user.managed_regions.includes(l.region)) && set.add(l.region));
    quotes.forEach(q => q.region && (!isSalesManagerWithRegions || user.managed_regions.includes(q.region)) && set.add(q.region));
    return [...set].sort();
  }, [leads, quotes, isSalesManagerWithRegions, user]);

  const districts = useMemo(() => {
    const set = new Set();
    leads.forEach(l => (!selectedRegion || l.region === selectedRegion) && l.district && set.add(l.district));
    quotes.forEach(q => (!selectedRegion || q.region === selectedRegion) && q.district && set.add(q.district));
    return [...set].sort();
  }, [leads, quotes, selectedRegion]);

  const stores = useMemo(() => {
    const map = new Map();
    leads.forEach(l => l.store_number && map.set(l.store_number, l.store_name || l.store_number));
    quotes.forEach(q => q.store_number && map.set(q.store_number, q.store_name || q.store_number));
    return [...map.entries()].map(([number, name]) => ({ number, name })).sort((a, b) => a.number.localeCompare(b.number));
  }, [leads, quotes]);

  const { start: filterStart, end: filterEnd } = getDateBounds(dateRange, startDate, endDate);

  const inManagerRegion = (region) => !isSalesManagerWithRegions || user.managed_regions.includes(region);

  const filteredLeads = useMemo(() => leads.filter(l => {
    const d = new Date(l.created_date || 0);
    return d >= filterStart && d <= filterEnd
      && (!selectedRep || l.assigned_to_email === selectedRep)
      && (selectedRegion ? l.region === selectedRegion : inManagerRegion(l.region))
      && (!selectedDistrict || l.district === selectedDistrict)
      && (!selectedStore || l.store_number === selectedStore);
  }), [leads, filterStart, filterEnd, selectedRep, selectedRegion, selectedDistrict, selectedStore, isSalesManagerWithRegions, user]);

  const filteredQuotes = useMemo(() => quotes.filter(q => {
    const d = new Date(q.created_date || 0);
    return d >= filterStart && d <= filterEnd
      && (!selectedRep || q.sales_rep_email === selectedRep)
      && (selectedRegion ? q.region === selectedRegion : inManagerRegion(q.region))
      && (!selectedDistrict || q.district === selectedDistrict)
      && (!selectedStore || q.store_number === selectedStore);
  }), [quotes, filterStart, filterEnd, selectedRep, selectedRegion, selectedDistrict, selectedStore, isSalesManagerWithRegions, user]);

  // All sold quotes filtered by rep/region/district/store AND date
  // Use customer_signature_date > sold_date > updated_date for most accurate "when it was sold"
  const filteredAllSold = useMemo(() => allSoldQuotes.filter(q => {
    const d = new Date(q.customer_signature_date || q.sold_date || q.updated_date || 0);
    return d >= filterStart && d <= filterEnd
      && (!selectedRep || q.sales_rep_email === selectedRep)
      && (selectedRegion ? q.region === selectedRegion : inManagerRegion(q.region))
      && (!selectedDistrict || q.district === selectedDistrict)
      && (!selectedStore || q.store_number === selectedStore);
  }), [allSoldQuotes, filterStart, filterEnd, selectedRep, selectedRegion, selectedDistrict, selectedStore, isSalesManagerWithRegions, user]);

  const totalLeads = filteredLeads.length;
  const totalQuotes = filteredQuotes.length;
  const soldQuotes = filteredAllSold.length;
  const totalRevenue = filteredAllSold.reduce((s, q) => s + (q.total || 0), 0);
  const avgDealSize = soldQuotes > 0 ? totalRevenue / soldQuotes : 0;
  const soldLeadIds = useMemo(() => new Set(filteredAllSold.map(q => q.lead_id).filter(Boolean)), [filteredAllSold]);
  const convertedLeads = filteredLeads.filter(l => soldLeadIds.has(l.id)).length;
  const conversionRate = totalLeads > 0 ? Math.round((convertedLeads / totalLeads) * 100) : 0;
  const activeQuoteValue = filteredQuotes.filter(q => !['Sold', 'Sold Paid in Full', 'Merged'].includes(q.status)).reduce((s, q) => s + (q.total || 0), 0);
  const pipelineCoverage = totalRevenue > 0 ? (activeQuoteValue / totalRevenue).toFixed(1) : '—';

  // Overall avg cycle time (site visit → signed) across all filtered sold quotes
  const avgCycleTimeDays = useMemo(() => {
    const valid = filteredAllSold.filter(q => q.site_visit_date && q.customer_signature_date);
    if (!valid.length) return null;
    const avg = valid.reduce((s, q) => s + Math.max(0, (new Date(q.customer_signature_date) - new Date(q.site_visit_date)) / (1000 * 60 * 60 * 24)), 0) / valid.length;
    return Math.round(avg);
  }, [filteredAllSold]);

  const agingQuotes = useMemo(() => {
    const now = new Date();
    return filteredQuotes.filter(q => {
      if (['Sold', 'Sold Paid in Full', 'Merged'].includes(q.status)) return false;
      return (now - new Date(q.updated_date || q.created_date || 0)) > 14 * 24 * 60 * 60 * 1000;
    }).sort((a, b) => new Date(a.updated_date || a.created_date) - new Date(b.updated_date || b.created_date));
  }, [filteredQuotes]);

  const repPerformanceData = useMemo(() => {
    return salesReps.map(rep => {
      // Leads assigned to this rep in the date range — match by email, then fall back
      // to created_by_id / assigned_to_name so leads without an assigned email still count.
      const repLeads = filteredLeads.filter(l =>
        l.assigned_to_email === rep.email ||
        (rep.id && l.created_by_id === rep.id) ||
        (rep.full_name && l.assigned_to_name === rep.full_name)
      );
      // All quotes created for this rep in the date range (excluding Merged/Cancelled).
      // Match fallbacks (created_by_id / sales_rep_name) to keep sold ÷ quotes consistent.
      const repQuotes = filteredQuotes.filter(q =>
        !['Merged', 'Cancelled'].includes(q.status) &&
        (q.sales_rep_email === rep.email ||
          (rep.id && q.created_by_id === rep.id) ||
          (rep.full_name && q.sales_rep_name === rep.full_name))
      );
      // Sold quotes in the date range for this rep — match by email, then fall back to
      // created_by_id / sales_rep_name so quotes that didn't persist sales_rep_email
      // still get attributed (mirrors the Quotes attribution patterns elsewhere).
      const repSold = filteredAllSold.filter(q =>
        q.sales_rep_email === rep.email ||
        (rep.id && q.created_by_id === rep.id) ||
        (rep.full_name && q.sales_rep_name === rep.full_name)
      );
      const repRevenue = repSold.reduce((s, q) => s + (q.total || 0), 0);
      const avgDeal = repSold.length > 0 ? repRevenue / repSold.length : 0;

      // Conversion = sold / active quotes (quote-to-close rate — most reliable metric)
      const repConversion = repQuotes.length > 0
        ? Math.round((repSold.length / repQuotes.length) * 100)
        : 0;

      // Lead conversion = leads that have a linked sold quote
      const repSoldLeadIds = new Set(repSold.map(q => q.lead_id).filter(Boolean));
      const repConvertedLeads = repLeads.filter(l => repSoldLeadIds.has(l.id)).length;
      const leadConversion = repLeads.length > 0
        ? Math.round((repConvertedLeads / repLeads.length) * 100)
        : 0;

      const repCommissionTotal = repSold.reduce((s, q) => {
        const r = reports.find(r => r.quote_id === q.id);
        return s + (r ? (r.commission_paid_1 || 0) + (r.commission_paid_2 || 0) + (r.commission_paid_3 || 0) : 0);
      }, 0);

      // Avg cycle time (site visit → signed) across this rep's sold quotes
      const cycValid = repSold.filter(q => q.site_visit_date && q.customer_signature_date);
      const repAvgCycle = cycValid.length > 0
        ? Math.round(cycValid.reduce((s, q) => s + Math.max(0, (new Date(q.customer_signature_date) - new Date(q.site_visit_date)) / (1000 * 60 * 60 * 24)), 0) / cycValid.length)
        : null;

      return {
        name: rep.full_name?.split(' ')[0] || rep.email?.split('@')[0] || '?',
        fullName: rep.full_name || rep.email,
        email: rep.email,
        leads: repLeads.length,
        quotes: repQuotes.length,
        sold: repSold.length,
        revenue: repRevenue,
        avgDeal,
        conversion: repConversion,       // quote-to-close %
        leadConversion,                   // lead-to-sold %
        commissionTotal: repCommissionTotal,
        avgCycleTime: repAvgCycle,        // site visit → signed (days)
        cycCount: cycValid.length,
      };
    }).filter(r => r.quotes > 0 || r.sold > 0).sort((a, b) => b.revenue - a.revenue);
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

  // Lead funnel buckets (lead-level) — surfaces unquoted / quoted-not-sold / lost
  const leadFunnel = useMemo(() => {
    const quotesByLead = {};
    filteredQuotes.forEach(q => { if (q.lead_id) (quotesByLead[q.lead_id] ||= []).push(q); });
    let open = 0, quotedNotSold = 0, lost = 0;
    filteredLeads.forEach(l => {
      const ls = l.status;
      if (ls === 'Lost' || ls === 'No Opportunity') { lost++; return; }
      if (ls === 'Sold') return;
      const lqs = quotesByLead[l.id] || [];
      if (lqs.length === 0) { open++; return; }
      if (!lqs.some(q => q.status === 'Sold' || q.status === 'Sold Paid in Full')) quotedNotSold++;
    });
    const total = open + quotedNotSold + lost
      + filteredLeads.filter(l => l.status === 'Sold').length;
    return { open, quotedNotSold, lost, total };
  }, [filteredLeads, filteredQuotes]);

  const unsignedContractQuotes = useMemo(() => quotes
    .filter(q => ['Sold', 'Sold Paid in Full'].includes(q.status))
    .filter(q => inManagerRegion(q.region))
    .filter(q => !q.customer_signature || !q.rep_signature)
    .sort((a, b) => new Date(b.updated_date) - new Date(a.updated_date)), [quotes, isSalesManagerWithRegions, user]);

  // Contracts sent = rep has signed but customer hasn't yet (awaiting customer signature)
  const sentContractQuotes = useMemo(() => quotes
    .filter(q => ['Sold', 'Sold Paid in Full'].includes(q.status))
    .filter(q => inManagerRegion(q.region))
    .filter(q => q.rep_signature && !q.customer_signature && !q.signed_contract_url)
    .sort((a, b) => new Date(b.updated_date) - new Date(a.updated_date)), [quotes, isSalesManagerWithRegions, user]);

  const activeFiltersCount = [selectedRep, selectedRegion, selectedDistrict, dateRange !== 'month' ? dateRange : null].filter(Boolean).length;

  const dateRangeLabel = { '7d': 'Last 7 Days', mtd: 'MTD', qtd: 'QTD', ytd: 'YTD', month: 'This Month', quarter: 'This Quarter', year: 'This Year', all: 'All Time', custom: 'Custom' }[dateRange] || dateRange;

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

          {/* Date Range */}
          <DateRangeFilter
            dateRange={dateRange}
            setDateRange={setDateRange}
            startDate={startDate}
            setStartDate={setStartDate}
            endDate={endDate}
            setEndDate={setEndDate}
          />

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

          {/* Store combobox */}
          <div className="relative">
            <input
              type="text"
              placeholder={selectedStore ? (stores.find(s => s.number === selectedStore) ? `${stores.find(s => s.number === selectedStore).number} — ${stores.find(s => s.number === selectedStore).name}` : selectedStore) : 'All Stores'}
              value={storeSearch}
              onChange={e => { setStoreSearch(e.target.value); setStoreDropdownOpen(true); }}
              onFocus={() => setStoreDropdownOpen(true)}
              onBlur={() => setTimeout(() => setStoreDropdownOpen(false), 150)}
              className="text-xs border rounded-lg px-2.5 py-1.5 bg-background h-7 w-40 outline-none focus:ring-1 focus:ring-ring"
            />
            {storeDropdownOpen && (
              <div className="absolute z-50 top-full mt-1 left-0 bg-background border rounded-lg shadow-lg max-h-52 overflow-y-auto min-w-[180px]">
                <div
                  className="px-3 py-1.5 text-xs cursor-pointer hover:bg-muted"
                  onMouseDown={() => { setSelectedStore(''); setStoreSearch(''); setStoreDropdownOpen(false); }}
                >
                  All Stores
                </div>
                {stores
                  .filter(s => !storeSearch || s.number.includes(storeSearch) || s.name.toLowerCase().includes(storeSearch.toLowerCase()))
                  .map(s => (
                    <div
                      key={s.number}
                      className={`px-3 py-1.5 text-xs cursor-pointer hover:bg-muted ${selectedStore === s.number ? 'bg-primary/10 font-semibold' : ''}`}
                      onMouseDown={() => { setSelectedStore(s.number); setStoreSearch(''); setStoreDropdownOpen(false); }}
                    >
                      {s.number} — {s.name}
                    </div>
                  ))}
                {stores.filter(s => !storeSearch || s.number.includes(storeSearch) || s.name.toLowerCase().includes(storeSearch.toLowerCase())).length === 0 && (
                  <div className="px-3 py-2 text-xs text-muted-foreground">No stores found</div>
                )}
              </div>
            )}
          </div>

          {/* Clear filters */}
          {(selectedRep || selectedRegion || selectedDistrict || selectedStore) && (
            <button
              onClick={() => { setSelectedRep(null); setSelectedRegion(''); setSelectedDistrict(''); setSelectedStore(''); }}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors ml-1"
            >
              <X className="w-3 h-3" /> Clear
            </button>
          )}


        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-8 gap-3">
        <KPICard icon={Users} label="Total Leads" value={totalLeads} sub={`${pipelineStats.sold} sold`} color="text-blue-600" bgColor="bg-blue-50" />
        <KPICard icon={FileSignature} label="Total Quotes" value={totalQuotes} sub={`${soldQuotes} closed`} color="text-indigo-600" bgColor="bg-indigo-50" />
        <KPICard icon={DollarSign} label="Revenue" value={formatCurrency(totalRevenue)} sub="from sold quotes" color="text-emerald-600" bgColor="bg-emerald-50" />
        <KPICard icon={Percent} label="Conversion" value={`${conversionRate}%`} sub={`${convertedLeads} of ${totalLeads} leads`} color="text-blue-600" bgColor="bg-blue-50" />
        <KPICard icon={TrendingUp} label="Avg Deal" value={formatCurrency(avgDealSize)} sub="per sold quote" color="text-purple-600" bgColor="bg-purple-50" />
        <KPICard icon={BarChart2} label="Pipeline" value={`${pipelineCoverage}x`} sub="open vs closed" color="text-amber-600" bgColor="bg-amber-50" />
        <KPICard
          icon={Clock}
          label="Avg Cycle Time"
          value={avgCycleTimeDays !== null ? `${avgCycleTimeDays}d` : 'N/A'}
          sub="site visit → signed"
          color={avgCycleTimeDays !== null && avgCycleTimeDays > 14 ? 'text-orange-600' : 'text-indigo-600'}
          bgColor={avgCycleTimeDays !== null && avgCycleTimeDays > 14 ? 'bg-orange-50' : 'bg-indigo-50'}
        />
        <KPICard
          icon={Calendar}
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
              { value: 'contracts', label: 'Contracts', icon: FileSignature, badge: quotes.filter(q => q.customer_signature && inManagerRegion(q.region)).length, badgeColor: 'bg-emerald-500' },
              { value: 'sent', label: 'Sent', icon: Send, badge: sentContractQuotes.length, badgeColor: 'bg-blue-500' },
              { value: 'unsigned', label: 'Unsigned', icon: FileClock, badge: unsignedContractQuotes.length, badgeColor: 'bg-red-500' },
              { value: 'materials', label: 'Materials', icon: Package, badge: materialOrders.filter(o => o.status !== 'Complete').length, badgeColor: 'bg-amber-500' },
              { value: 'commissions', label: 'Commissions', icon: DollarSign },
              { value: 'compare', label: 'Compare Periods', icon: GitCompare },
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
        <TabsContent value="quotes" className="mt-0">
          <QuotesDashboard />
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
                    <th className="text-right px-4 py-3 font-medium text-xs text-muted-foreground" title="Sold ÷ Quotes (quote-to-close rate)">Close Rate</th>
                    <th className="text-right px-4 py-3 font-medium text-xs text-muted-foreground">Avg Deal</th>
                    <th className="text-right px-4 py-3 font-medium text-xs text-muted-foreground" title="Site visit → signed (days)">Avg Cycle</th>
                    <th className="text-right px-4 py-3 font-medium text-xs text-muted-foreground">Revenue</th>
                    <th className="text-right px-4 py-3 font-medium text-xs text-muted-foreground">Commission</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {repPerformanceData.length === 0 && (
                    <tr><td colSpan={10} className="px-5 py-10 text-center text-sm text-muted-foreground">No data for selected period</td></tr>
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
                      <td className="text-right px-4 py-3" title={`${rep.sold} sold of ${rep.quotes} quotes`}>
                        <span className={`text-sm font-semibold ${rep.conversion >= 40 ? 'text-emerald-600' : rep.conversion >= 20 ? 'text-amber-600' : 'text-red-500'}`}>
                          {rep.conversion}%
                        </span>
                      </td>
                      <td className="text-right px-4 py-3 text-sm text-muted-foreground">{formatCurrency(rep.avgDeal)}</td>
                      <td className="text-right px-4 py-3 text-sm" title={rep.cycCount > 0 ? `${rep.cycCount} sold with both dates` : ''}>
                        {rep.avgCycleTime !== null ? (
                          <span className={rep.avgCycleTime > 14 ? 'text-amber-600 font-semibold' : 'text-slate-700'}>{rep.avgCycleTime}d</span>
                        ) : '—'}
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
          {/* Sales Trend */}
          <MonthlySalesTrendChart filteredSoldQuotes={filteredAllSold} />

          {/* HD vs Organic Leads */}
          {(() => {
            const hdLeads = filteredLeads.filter(l => l.store_number && l.store_number.trim() !== '');
            const organicLeads = filteredLeads.filter(l => !l.store_number || l.store_number.trim() === '');
            const total = filteredLeads.length;
            const hdSold = hdLeads.filter(l => l.status === 'Sold').length;
            const organicSold = organicLeads.filter(l => l.status === 'Sold').length;
            const hdConv = hdLeads.length > 0 ? Math.round(hdSold / hdLeads.length * 100) : 0;
            const organicConv = organicLeads.length > 0 ? Math.round(organicSold / organicLeads.length * 100) : 0;
            return (
              <Card className="p-5">
                <h3 className="font-semibold text-sm mb-4 flex items-center gap-2">
                  <Users className="w-4 h-4 text-primary" /> Lead Source: Home Depot vs Organic
                  <span className="ml-auto text-xs text-muted-foreground font-normal">{total} total leads</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  {/* Home Depot */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-orange-600">🏠 Home Depot</span>
                      <span className="text-xs text-muted-foreground">{hdLeads.length} leads ({total > 0 ? Math.round(hdLeads.length / total * 100) : 0}%)</span>
                    </div>
                    <div className="h-3 bg-muted rounded-full overflow-hidden">
                      <div className="h-full rounded-full bg-orange-400" style={{ width: `${total > 0 ? (hdLeads.length / total) * 100 : 0}%` }} />
                    </div>
                    <div className="flex gap-4 text-xs text-muted-foreground">
                      <span>Sold: <span className="font-semibold text-foreground">{hdSold}</span></span>
                      <span>Conv: <span className={`font-semibold ${hdConv >= 30 ? 'text-emerald-600' : hdConv >= 15 ? 'text-amber-600' : 'text-red-500'}`}>{hdConv}%</span></span>
                    </div>
                  </div>
                  {/* Organic */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-blue-600">🌱 Organic</span>
                      <span className="text-xs text-muted-foreground">{organicLeads.length} leads ({total > 0 ? Math.round(organicLeads.length / total * 100) : 0}%)</span>
                    </div>
                    <div className="h-3 bg-muted rounded-full overflow-hidden">
                      <div className="h-full rounded-full bg-blue-400" style={{ width: `${total > 0 ? (organicLeads.length / total) * 100 : 0}%` }} />
                    </div>
                    <div className="flex gap-4 text-xs text-muted-foreground">
                      <span>Sold: <span className="font-semibold text-foreground">{organicSold}</span></span>
                      <span>Conv: <span className={`font-semibold ${organicConv >= 30 ? 'text-emerald-600' : organicConv >= 15 ? 'text-amber-600' : 'text-red-500'}`}>{organicConv}%</span></span>
                    </div>
                  </div>
                </div>
                {/* Combined bar */}
                {total > 0 && (
                  <div className="mt-4">
                    <div className="h-4 rounded-full overflow-hidden flex">
                      <div className="h-full bg-orange-400 transition-all" style={{ width: `${(hdLeads.length / total) * 100}%` }} title={`HD: ${hdLeads.length}`} />
                      <div className="h-full bg-blue-400 transition-all flex-1" title={`Organic: ${organicLeads.length}`} />
                    </div>
                    <div className="flex justify-between text-xs text-muted-foreground mt-1">
                      <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-orange-400 inline-block" /> HD ({Math.round(hdLeads.length / total * 100)}%)</span>
                      <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-blue-400 inline-block" /> Organic ({Math.round(organicLeads.length / total * 100)}%)</span>
                    </div>
                  </div>
                )}
              </Card>
            );
          })()}

          {/* POS vs ERP vs Lead Funnel */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {(() => {
              const sold = filteredQuotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full').length;
              const notSold = filteredQuotes.length - sold;
              const paidFull = filteredQuotes.filter(q => q.status === 'Sold Paid in Full').length;
              const pending = sold - paidFull;
              const qPct = (count) => filteredQuotes.length > 0 ? Math.round(count / filteredQuotes.length * 100) : 0;
              const lPct = (count) => leadFunnel.total > 0 ? Math.round(count / leadFunnel.total * 100) : 0;
              return (
                <>
                  <Card className="p-5">
                    <h3 className="font-semibold text-sm mb-1 flex items-center gap-2"><TrendingUp className="w-4 h-4 text-blue-600" /> POS Sales Status</h3>
                    <p className="text-xs text-muted-foreground mb-3">Quote-based: did the sale happen?</p>
                    <div className="space-y-3">
                      {[['Sold', sold, 'bg-emerald-500'], ['Not Sold', notSold, 'bg-slate-300']].map(([label, count, bar]) => (
                        <div key={label}>
                          <div className="flex justify-between text-xs mb-1"><span className="text-muted-foreground">{label}</span><span className="font-semibold">{count} ({qPct(count)}%)</span></div>
                          <div className="h-2 bg-muted rounded-full overflow-hidden"><div className={`h-full rounded-full ${bar}`} style={{ width: `${qPct(count)}%` }} /></div>
                        </div>
                      ))}
                    </div>
                  </Card>
                  <Card className="p-5">
                    <h3 className="font-semibold text-sm mb-1 flex items-center gap-2"><DollarSign className="w-4 h-4 text-emerald-600" /> ERP Payment Status</h3>
                    <p className="text-xs text-muted-foreground mb-3">Quote-based: has it been collected?</p>
                    <div className="space-y-3">
                      {[['Paid in Full', paidFull, 'bg-emerald-500'], ['Payment Pending', pending, 'bg-amber-400'], ['Not Sold', notSold, 'bg-slate-300']].map(([label, count, bar]) => (
                        <div key={label}>
                          <div className="flex justify-between text-xs mb-1"><span className="text-muted-foreground">{label}</span><span className="font-semibold">{count} ({qPct(count)}%)</span></div>
                          <div className="h-2 bg-muted rounded-full overflow-hidden"><div className={`h-full rounded-full ${bar}`} style={{ width: `${qPct(count)}%` }} /></div>
                        </div>
                      ))}
                    </div>
                  </Card>
                  <Card className="p-5">
                    <h3 className="font-semibold text-sm mb-1 flex items-center gap-2"><Filter className="w-4 h-4 text-primary" /> Lead Pipeline Funnel</h3>
                    <p className="text-xs text-muted-foreground mb-3">Lead-based: where are the unconverted leads?</p>
                    <div className="space-y-3">
                      {[
                        ['Open Leads (unquoted)', leadFunnel.open, 'bg-blue-500', 'open'],
                        ['Quoted, Not Sold', leadFunnel.quotedNotSold, 'bg-amber-400', 'quoted_not_sold'],
                        ['Lost', leadFunnel.lost, 'bg-slate-400', 'lost'],
                      ].map(([label, count, bar, param]) => (
                        <button key={label} type="button" onClick={() => navigate(`/leads?funnel=${param}`)} className="w-full text-left group focus:outline-none">
                          <div className="flex justify-between text-xs mb-1">
                            <span className="text-muted-foreground group-hover:text-foreground transition-colors">{label}</span>
                            <span className="font-semibold">{count} ({lPct(count)}%)</span>
                          </div>
                          <div className="h-2 bg-muted rounded-full overflow-hidden">
                            <div className={`h-full rounded-full ${bar} group-hover:opacity-80 transition-opacity`} style={{ width: `${lPct(count)}%` }} />
                          </div>
                        </button>
                      ))}
                    </div>
                  </Card>
                </>
              );
            })()}
          </div>

          {/* Margin + Store tables side-by-side (capped scroll heights) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="overflow-hidden">
            <div className="px-4 py-3 border-b flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-purple-600" />
              <h2 className="font-semibold text-sm">Margin by Consultant & Quote</h2>
            </div>
            <div className="overflow-auto max-h-[340px]">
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
                  {filteredQuotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full').map(q => {
                    const report = reports.find(r => r.quote_id === q.id);
                    const tradeCosts = (report?.labour_cost || 0) + (report?.plumbing_cost || 0) + (report?.electrical_cost || 0) + (report?.hvac_cost || 0);
                    const hdFee = ((report?.hd_fee_pct ?? 12.5) / 100) * (q.total || 0);
                    const disposalFee = report?.disposal_fee ?? 350;
                    const materialCost = q.material_total || 0;
                    const cost = tradeCosts + hdFee + disposalFee + materialCost;
                    const margin = (q.subtotal || q.total || 0) - materialCost - hdFee - disposalFee - tradeCosts;
                    const pct = (q.subtotal || q.total || 0) > 0 ? ((margin / (q.subtotal || q.total)) * 100).toFixed(1) : 0;
                    return (
                      <tr key={q.id} className="hover:bg-muted/20 transition-colors">
                        <td className="px-5 py-2.5 font-medium">{q.sales_rep_name || '—'}</td>
                        <td className="px-5 py-2.5 text-muted-foreground">{q.quote_number || '—'}</td>
                        <td className="px-5 py-2.5">{q.customer_name}</td>
                        <td className="text-right px-4 py-2.5 font-medium">{formatCurrency(q.total || 0)}</td>
                        <td className="text-right px-4 py-2.5 text-muted-foreground" title={`Materials: ${formatCurrency(materialCost)} + HD Fee: ${formatCurrency(hdFee)} + Disposal: ${formatCurrency(disposalFee)} + Trade: ${formatCurrency(tradeCosts)}`}>{formatCurrency(cost)}</td>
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

          <Card className="overflow-hidden">
            <div className="px-4 py-3 border-b flex items-center gap-2">
              <Users className="w-4 h-4 text-primary" />
              <h2 className="font-semibold text-sm">Store Performance</h2>
            </div>
            <div className="overflow-auto max-h-[340px]">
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
          </div>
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
                  {quotes.filter(q => q.customer_signature && inManagerRegion(q.region)).filter(q => !selectedRep || q.sales_rep_email === selectedRep).filter(q => selectedRegion ? q.region === selectedRegion : true).filter(q => !selectedDistrict || q.district === selectedDistrict)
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

        {/* Sent Contracts Tab */}
        <TabsContent value="sent" className="mt-0">
          {(() => {
            const filtered = sentContractQuotes
              .filter(q => !selectedRep || q.sales_rep_email === selectedRep)
              .filter(q => selectedRegion ? q.region === selectedRegion : true)
              .filter(q => !selectedDistrict || q.district === selectedDistrict);
            return (
              <Card className="overflow-hidden">
                <div className="px-5 py-3.5 border-b flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Send className="w-4 h-4 text-blue-600" />
                    <h2 className="font-semibold text-sm">Contracts Sent — Awaiting Customer Signature</h2>
                    {filtered.length > 0 && (
                      <span className="text-xs bg-blue-100 text-blue-700 font-medium px-2 py-0.5 rounded-full">{filtered.length} pending</span>
                    )}
                  </div>
                </div>
                {filtered.length === 0 ? (
                  <div className="p-12 text-center">
                    <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-3" />
                    <p className="text-sm font-medium text-emerald-700">No contracts awaiting customer signature.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-muted/40">
                        <tr>
                          <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Customer</th>
                          <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Quote #</th>
                          <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Consultant</th>
                          <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Region</th>
                          <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Rep Signed</th>
                          <th className="text-right px-4 py-3 text-xs font-medium text-muted-foreground">Total</th>
                          <th className="text-left px-5 py-3 text-xs font-medium text-muted-foreground">Days Waiting</th>
                          <th className="px-4 py-3" />
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {filtered.map(q => {
                          const repSignedDate = q.rep_signature_date ? new Date(q.rep_signature_date) : null;
                          const daysWaiting = repSignedDate
                            ? Math.floor((new Date() - repSignedDate) / (1000 * 60 * 60 * 24))
                            : null;
                          return (
                            <tr key={q.id} className="hover:bg-muted/20 transition-colors">
                              <td className="px-5 py-2.5 font-medium">{q.customer_name}</td>
                              <td className="px-5 py-2.5 text-muted-foreground">{q.quote_number || '—'}</td>
                              <td className="px-5 py-2.5 text-muted-foreground">{q.sales_rep_name || '—'}</td>
                              <td className="px-5 py-2.5 text-muted-foreground">{q.region || '—'}</td>
                              <td className="px-5 py-2.5 text-xs text-emerald-600 font-medium">
                                {q.rep_signature_date ? new Date(q.rep_signature_date).toLocaleDateString() : '✓ Signed'}
                              </td>
                              <td className="px-4 py-2.5 text-right font-semibold">{formatCurrency(q.total || 0)}</td>
                              <td className="px-5 py-2.5">
                                {daysWaiting !== null ? (
                                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${
                                    daysWaiting >= 7 ? 'bg-red-100 text-red-700' :
                                    daysWaiting >= 3 ? 'bg-amber-100 text-amber-700' :
                                    'bg-blue-100 text-blue-700'
                                  }`}>
                                    <Clock className="w-3 h-3" /> {daysWaiting}d
                                  </span>
                                ) : '—'}
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                <Button variant="ghost" size="sm" onClick={() => navigate(`/quote/${q.id}`)} className="h-7 text-xs gap-1">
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

        {/* Unsigned Tab */}
        <TabsContent value="unsigned" className="mt-0">
          {(() => {
            const unsignedQuotes = quotes.filter(q => ['Sold', 'Sold Paid in Full'].includes(q.status))
              .filter(q => inManagerRegion(q.region))
              .filter(q => !selectedRep || q.sales_rep_email === selectedRep)
              .filter(q => selectedRegion ? q.region === selectedRegion : true)
              .filter(q => !selectedDistrict || q.district === selectedDistrict)
              .filter(q => !q.customer_signature || !q.rep_signature)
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
                          if (!q.rep_signature && !q.customer_signature && !q.signed_contract_url) missing.push({ label: 'Signed PDF', color: 'bg-amber-100 text-amber-700' });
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
        <TabsContent value="materials" className="mt-0">
          <MaterialsStatus />
        </TabsContent>

        {/* Commissions Tab */}
        <TabsContent value="commissions" className="mt-0">
          <CommissionBreakdown quotes={filteredQuotes} reports={reports} salesReps={salesReps} selectedRep={selectedRep} selectedRegion={selectedRegion} selectedDistrict={selectedDistrict} />
        </TabsContent>

        {/* Compare Periods Tab */}
        <TabsContent value="compare" className="mt-0">
          <ComparisonView />
        </TabsContent>
      </Tabs>
    </div>
  );
}