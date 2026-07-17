import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Link, useNavigate } from 'react-router-dom';
import {
  UserCheck, CalendarClock, PackageSearch, DollarSign, Users,
  FileText, TrendingUp, AlertTriangle, CheckCircle2, Clock,
  BarChart2, Wrench, ShieldCheck, Activity, ArrowRight, X, Eye, Percent
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import SoldJobsProgress from '@/components/dashboard/SoldJobsProgress';
import { formatCurrency } from '@/lib/quoteUtils';
import { format, subDays } from 'date-fns';
import DateRangeFilter, { getDateBounds } from '@/components/shared/DateRangeFilter';

function StatCard({ label, value, sub, icon: Icon, color, to, onClick }) {
  const strVal = String(value);
  const valueSizeClass = strVal.length > 12 ? 'text-xs' : strVal.length > 10 ? 'text-sm' : strVal.length > 7 ? 'text-base' : 'text-2xl';
  const content = (
    <Card className={`p-4 flex items-center gap-3 hover:shadow-md transition-shadow ${to || onClick ? 'cursor-pointer' : ''}`}>
      <div className={`p-2 rounded-lg ${color} shrink-0`}>
        <Icon className="w-4 h-4" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide truncate">{label}</p>
        <p className={`${valueSizeClass} font-bold mt-0.5 leading-tight truncate`}>{value}</p>
        {sub && <p className="text-xs text-muted-foreground mt-0.5 truncate">{sub}</p>}
      </div>
      {(to || onClick) && <ArrowRight className="w-4 h-4 text-muted-foreground self-center shrink-0" />}
    </Card>
  );
  if (to) return <Link to={to}>{content}</Link>;
  if (onClick) return <div onClick={onClick}>{content}</div>;
  return content;
}

function QuickLinkCard({ label, description, icon: Icon, to, color }) {
  return (
    <Link to={to}>
      <Card className="p-4 flex items-center gap-3 hover:shadow-md transition-shadow cursor-pointer h-full">
        <div className={`p-2 rounded-lg ${color} shrink-0`}>
          <Icon className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold">{label}</p>
          {description && <p className="text-xs text-muted-foreground mt-0.5 truncate">{description}</p>}
        </div>
        <ArrowRight className="w-3.5 h-3.5 text-muted-foreground ml-auto shrink-0" />
      </Card>
    </Link>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [soldDrilldownOpen, setSoldDrilldownOpen] = useState(false);
  const [approvalsDrilldownOpen, setApprovalsDrilldownOpen] = useState(false);
  const [dateRange, setDateRange] = useState('mtd');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const isAdmin = user?.role === 'admin';
  const isFinance = user?.role === 'finance';
  const isSalesManager = user?.role === 'sales_manager';
  const isEstimator = user?.role === 'scheduling';
  const isDataAdmin = user?.role === 'data_admin';
  const thirtyDaysAgo = format(subDays(new Date(), 30), 'yyyy-MM-dd');

  const { start: filterStart, end: filterEnd } = getDateBounds(dateRange, startDate, endDate);

  // Targeted filtered queries — no more loading 2000 quotes for counts
  const { data: soldQuotes = [] } = useQuery({
    queryKey: ['kpi-sold-quotes'],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full'] }, is_active: true }, '-quote_date', 500),
    enabled: !!user && (isAdmin || isSalesManager || isFinance || isDataAdmin),
    staleTime: 120000,
  });

  const { data: recentSold = [] } = useQuery({
    queryKey: ['kpi-recent-sold', thirtyDaysAgo],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full'] }, is_active: true, quote_date: { $gte: thirtyDaysAgo } }, '-quote_date', 200),
    enabled: !!user && (isAdmin || isSalesManager || isFinance || isDataAdmin),
    staleTime: 120000,
  });

  const { data: pendingQuotes = [] } = useQuery({
    queryKey: ['kpi-pending-quotes'],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: ['New', 'Pending', 'Sent'] }, is_active: true }, '-created_date', 200),
    enabled: !!user && (isAdmin || isSalesManager || isFinance || isDataAdmin),
    staleTime: 120000,
  });

  const { data: activeLeads = [] } = useQuery({
    queryKey: ['kpi-active-leads'],
    queryFn: () => base44.entities.Lead.filter({ status: { $nin: ['Lost', 'No Opportunity', 'Sold'] } }, '-created_date', 200),
    enabled: !!user && (isAdmin || isSalesManager || isDataAdmin),
    staleTime: 120000,
  });

  const { data: newLeads = [] } = useQuery({
    queryKey: ['kpi-new-leads'],
    queryFn: () => base44.entities.Lead.filter({ status: 'New' }, '-created_date', 100),
    enabled: !!user && (isAdmin || isSalesManager || isDataAdmin),
    staleTime: 120000,
  });

  const { data: materialOrders = [] } = useQuery({
    queryKey: ['material-orders-home-kpi'],
    queryFn: () => base44.entities.MaterialOrder.filter({ status: 'Incomplete' }, '-created_date', 200),
    enabled: !!user && (isAdmin || isFinance || isDataAdmin),
    staleTime: 120000,
  });

  const { data: approvals = [] } = useQuery({
    queryKey: ['approvals-home-kpi'],
    queryFn: () => base44.entities.Quote.filter({ approval_status: 'pending_approval' }, '-created_date', 100),
    enabled: !!user && isAdmin,
    staleTime: 60000,
  });

  // Sales manager region — fetch their Employee record
  const { data: managerEmployee } = useQuery({
    queryKey: ['manager-employee', user?.email],
    queryFn: () => base44.entities.Employee.filter({ email: user.email }),
    enabled: !!user && isSalesManager,
    staleTime: 300000,
    select: data => data?.[0] || null,
  });
  const managerRegion = managerEmployee?.region || null;

  const { data: quoteReports = [] } = useQuery({
    queryKey: ['kpi-quote-reports'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 1000),
    enabled: !!user && (isAdmin || isSalesManager || isEstimator || isFinance || isDataAdmin),
    staleTime: 120000,
  });

  const { data: onlineMaterialItems = [] } = useQuery({
    queryKey: ['kpi-online-material-items'],
    queryFn: () => base44.entities.MaterialLineItem.filter({ source: 'Online', po_sent_date: { $exists: true } }, '-po_sent_date', 2000),
    enabled: !!user && (isAdmin || isSalesManager || isEstimator || isFinance || isDataAdmin),
    staleTime: 120000,
  });

  // Map quote_id → earliest po_sent_date for online items
  const onlineOrderDateByQuote = useMemo(() => {
    const map = {};
    onlineMaterialItems.forEach(item => {
      if (!item.quote_id || !item.po_sent_date) return;
      if (!map[item.quote_id] || item.po_sent_date < map[item.quote_id]) {
        map[item.quote_id] = item.po_sent_date;
      }
    });
    return map;
  }, [onlineMaterialItems]);

  // Apply region filter for sales manager
  const regionFilter = (items, regionField = 'region') =>
    isSalesManager && managerRegion
      ? items.filter(i => i[regionField] === managerRegion)
      : items;

  // Apply time filter to sold quotes for KPIs
  const filteredSold = useMemo(() =>
    regionFilter(soldQuotes).filter(q => {
      const d = new Date(q.quote_date || q.created_date || 0);
      return d >= filterStart && d <= filterEnd;
    }),
  [soldQuotes, filterStart, filterEnd, managerRegion, isSalesManager]);

  const filteredLeadsDate = useMemo(() =>
    regionFilter(activeLeads).filter(l => {
      const d = new Date(l.date_lead_captured || l.created_date || 0);
      return d >= filterStart && d <= filterEnd;
    }),
  [activeLeads, filterStart, filterEnd, managerRegion, isSalesManager]);

  const revenue30d = useMemo(() => recentSold.reduce((s, q) => s + (q.total || 0), 0), [recentSold]);
  const totalRevenue = useMemo(() => filteredSold.reduce((s, q) => s + (q.total || 0), 0), [filteredSold]);

  // Executive KPIs
  const conversionRate = useMemo(() => {
    const totalLeads = activeLeads.length + filteredSold.length;
    if (totalLeads === 0) return 0;
    return Math.round((filteredSold.length / totalLeads) * 100);
  }, [activeLeads, filteredSold]);

  const avgMargin = useMemo(() => {
    const withMargin = filteredSold.filter(q => q.total > 0 && q.service_total > 0);
    if (withMargin.length === 0) return 0;
    const totalMargin = withMargin.reduce((s, q) => {
      const cost = (q.service_total || 0) + (q.material_total || 0);
      return s + ((q.total - cost) / q.total) * 100;
    }, 0);
    return Math.round(totalMargin / withMargin.length);
  }, [filteredSold]);

  const pipelineValue = useMemo(() =>
    regionFilter(pendingQuotes).reduce((s, q) => s + (q.total || 0), 0),
  [pendingQuotes, managerRegion, isSalesManager]);

  const kpis = useMemo(() => ({
    soldQuotes: filteredSold,
    recentSold: regionFilter(recentSold),
    activeLeads: filteredLeadsDate,
    newLeads: regionFilter(newLeads),
    pendingQuotes: regionFilter(pendingQuotes),
    revenue30d: totalRevenue,
    incompleteOrders: materialOrders,
  }), [filteredSold, recentSold, filteredLeadsDate, newLeads, pendingQuotes, totalRevenue, materialOrders, managerRegion, isSalesManager]);

  const greeting = () => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{greeting()}, {user?.full_name?.split(' ')[0] || 'there'} 👋</h1>
          <p className="text-sm text-muted-foreground mt-1">{format(new Date(), 'EEEE, MMMM d, yyyy')}</p>
          {isSalesManager && managerRegion && (
            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 mt-1 inline-block">Region: {managerRegion}</span>
          )}
        </div>
        {(isAdmin || isSalesManager || isFinance || isDataAdmin) && (
          <div className="bg-muted/40 border rounded-xl px-3 py-2">
            <DateRangeFilter
              dateRange={dateRange}
              setDateRange={setDateRange}
              startDate={startDate}
              setStartDate={setStartDate}
              endDate={endDate}
              setEndDate={setEndDate}
            />
          </div>
        )}
      </div>

      {/* KPI Cards — Admin / Sales Manager / Data Admin */}
      {(isAdmin || isSalesManager || isDataAdmin) && (
        <section>
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">At a Glance</h2>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {!isDataAdmin && (
              <StatCard
                label="Revenue"
                value={formatCurrency(totalRevenue)}
                sub={`${kpis.soldQuotes.length} sold jobs`}
                icon={DollarSign}
                color="bg-emerald-100 text-emerald-700"
                to="/sales"
              />
            )}
            <StatCard
              label="Leads"
              value={kpis.activeLeads.length}
              sub={`${kpis.newLeads.length} new`}
              icon={TrendingUp}
              color="bg-blue-100 text-blue-700"
              to="/leads"
            />
            <StatCard
              label="Sold Quotes"
              value={kpis.soldQuotes.length}
              sub={`${formatCurrency(totalRevenue)} total`}
              icon={CheckCircle2}
              color="bg-amber-100 text-amber-700"
              onClick={() => setSoldDrilldownOpen(true)}
            />
            {isAdmin && (
              <StatCard
                label="Pending Approvals"
                value={approvals.length}
                sub={approvals.length > 0 ? 'Needs attention' : 'All clear'}
                icon={ShieldCheck}
                color={approvals.length > 0 ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'}
                onClick={() => setApprovalsDrilldownOpen(true)}
              />
            )}
            {isSalesManager && !isAdmin && (
              <StatCard
                label="Incomplete POs"
                value={kpis.incompleteOrders.length}
                sub="Material orders pending"
                icon={PackageSearch}
                color="bg-purple-100 text-purple-700"
                to="/purchasing"
              />
            )}
          </div>
        </section>
      )}

      {/* Executive KPIs */}
      {(isAdmin || isSalesManager) && (
        <section>
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">Executive Insights</h2>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            <StatCard
              label="Conversion Rate"
              value={`${conversionRate}%`}
              sub="Leads → Sold"
              icon={TrendingUp}
              color="bg-emerald-100 text-emerald-700"
              to="/leads"
            />
            <StatCard
              label="Avg. Margin"
              value={`${avgMargin}%`}
              sub="Across sold jobs"
              icon={BarChart2}
              color="bg-indigo-100 text-indigo-700"
              to="/reporting"
            />
            <StatCard
              label="Pipeline Value"
              value={formatCurrency(pipelineValue)}
              sub={`${regionFilter(pendingQuotes).length} open quotes`}
              icon={Activity}
              color="bg-amber-100 text-amber-700"
              to="/quotes"
            />
          </div>
        </section>
      )}

      {/* Finance KPIs */}
      {isFinance && !isAdmin && (
        <section>
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">At a Glance</h2>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            <StatCard
              label="Revenue (30d)"
              value={formatCurrency(kpis.revenue30d)}
              sub={`${kpis.recentSold.length} sold`}
              icon={DollarSign}
              color="bg-emerald-100 text-emerald-700"
              to="/finance"
            />
            <StatCard
              label="Incomplete POs"
              value={kpis.incompleteOrders.length}
              icon={PackageSearch}
              color="bg-amber-100 text-amber-700"
              to="/purchasing"
            />
            <StatCard
              label="Open Quotes"
              value={kpis.pendingQuotes.length}
              icon={FileText}
              color="bg-blue-100 text-blue-700"
              to="/sales"
            />
          </div>
        </section>
      )}

      {/* Quick Links */}
      <section>
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">Quick Access</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {(isAdmin || isSalesManager || isFinance || isEstimator || isDataAdmin) && (
            <QuickLinkCard label="All Quotes" description="Full quotes table & search" icon={FileText} to="/quotes" color="bg-blue-100 text-blue-700" />
          )}
          {(isAdmin || isSalesManager || isDataAdmin) && (
            <QuickLinkCard label="Sales Dashboard" description="Quotes, pipeline, targets" icon={UserCheck} to="/sales" color="bg-blue-100 text-blue-700" />
          )}
          {(isAdmin || isSalesManager || isDataAdmin) && (
            <QuickLinkCard label="Leads" description="Manage incoming leads" icon={TrendingUp} to="/leads" color="bg-emerald-100 text-emerald-700" />
          )}
          {(isAdmin || isEstimator) && (
            <QuickLinkCard label="Scheduling Hub" description="Scheduling & job management" icon={CalendarClock} to="/scheduling" color="bg-amber-100 text-amber-700" />
          )}
          {(isAdmin || isFinance) && (
            <QuickLinkCard label="Finance Hub" description="Payments, commissions, reporting" icon={DollarSign} to="/finance" color="bg-purple-100 text-purple-700" />
          )}
          {isAdmin && (
            <QuickLinkCard label="Approvals" description="Quotes pending approval" icon={ShieldCheck} to="/approvals" color="bg-red-100 text-red-700" />
          )}
          {isAdmin && (
            <QuickLinkCard label="Purchasing Hub" description="Material orders & POs" icon={PackageSearch} to="/purchasing" color="bg-teal-100 text-teal-600" />
          )}
          {(isAdmin || isFinance) && (
            <QuickLinkCard label="Reporting" description="Performance analytics" icon={BarChart2} to="/reporting" color="bg-slate-100 text-slate-600" />
          )}
          {isAdmin && (
            <QuickLinkCard label="HR Portal" description="Staff & subcontractors" icon={Users} to="/hr" color="bg-indigo-100 text-indigo-700" />
          )}
          {isAdmin && (
            <QuickLinkCard label="Operations Dashboard" description="Projects overview" icon={Wrench} to="/operations" color="bg-orange-100 text-orange-700" />
          )}
          {(isAdmin || isSalesManager || isDataAdmin) && (
            <QuickLinkCard label="Quote Engagement" description="Track customer quote views" icon={Eye} to="/quote-engagement" color="bg-sky-100 text-sky-700" />
          )}
          {isSalesManager && (
            <QuickLinkCard label="Manager Analytics" description="Sales trends, margins & store KPIs" icon={BarChart2} to="/sales-manager" color="bg-purple-100 text-purple-700" />
          )}
        </div>
      </section>

      {/* Sold Jobs Progress */}
      {(isAdmin || isSalesManager || isEstimator || isFinance || isDataAdmin) && soldQuotes.length > 0 && (
        <SoldJobsProgress soldQuotes={regionFilter(soldQuotes)} quoteReports={quoteReports} onlineOrderDateByQuote={onlineOrderDateByQuote} />
      )}

      {/* Pending Approvals Drilldown */}
      <Sheet open={approvalsDrilldownOpen} onOpenChange={setApprovalsDrilldownOpen}>
        <SheetContent side="right" className="w-full sm:max-w-2xl overflow-y-auto">
          <SheetHeader className="mb-4">
            <SheetTitle>Pending Approvals ({approvals.length})</SheetTitle>
          </SheetHeader>
          <div className="space-y-2">
            {approvals.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-8">No pending approvals.</p>
            )}
            {approvals.map(q => (
              <div
                key={q.id}
                className="flex items-center justify-between p-3 rounded-lg border hover:bg-muted/40 cursor-pointer transition-colors"
                onClick={() => { navigate(`/quote/${q.id}`); setApprovalsDrilldownOpen(false); }}
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{q.customer_name}</p>
                  <p className="text-xs text-muted-foreground">{q.quote_number} · {q.renovation_type}</p>
                  {q.sales_rep_name && <p className="text-xs text-muted-foreground">Rep: {q.sales_rep_name}</p>}
                </div>
                <div className="flex items-center gap-3 shrink-0 ml-3">
                  <div className="text-right">
                    <p className="text-sm font-bold">{formatCurrency(q.total || 0)}</p>
                    <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-100 text-red-700">Needs Approval</span>
                  </div>
                  <ArrowRight className="w-4 h-4 text-muted-foreground" />
                </div>
              </div>
            ))}
          </div>
        </SheetContent>
      </Sheet>

      {/* Sold Quotes Drilldown */}
      <Sheet open={soldDrilldownOpen} onOpenChange={setSoldDrilldownOpen}>
        <SheetContent side="right" className="w-full sm:max-w-2xl overflow-y-auto">
          <SheetHeader className="mb-4">
            <SheetTitle>Sold Quotes ({kpis.soldQuotes.length})</SheetTitle>
          </SheetHeader>
          <div className="space-y-2">
            {kpis.soldQuotes.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-8">No sold quotes found.</p>
            )}
            {kpis.soldQuotes.map(q => (
              <div
                key={q.id}
                className="flex items-center justify-between p-3 rounded-lg border hover:bg-muted/40 cursor-pointer transition-colors"
                onClick={() => { navigate(`/quote/${q.id}`); setSoldDrilldownOpen(false); }}
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{q.customer_name}</p>
                  <p className="text-xs text-muted-foreground">{q.quote_number} · {q.renovation_type}</p>
                  {q.quote_date && <p className="text-xs text-muted-foreground">{format(new Date(q.quote_date), 'MMM d, yyyy')}</p>}
                </div>
                <div className="flex items-center gap-3 shrink-0 ml-3">
                  <div className="text-right">
                    <p className="text-sm font-bold">{formatCurrency(q.total || 0)}</p>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${q.status === 'Sold Paid in Full' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{q.status}</span>
                  </div>
                  <ArrowRight className="w-4 h-4 text-muted-foreground" />
                </div>
              </div>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}