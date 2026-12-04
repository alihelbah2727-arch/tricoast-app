import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { format, differenceInHours, differenceInDays, subDays, startOfDay } from 'date-fns';
import { Clock, Eye, AlertTriangle, TrendingUp, Search, X, ArrowUp, ArrowDown, ChevronsUpDown, Flame, ExternalLink, CheckCircle2, FileSignature } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import fetchAllQuoteViews from '@/lib/fetchAllQuoteViews';
import LeadDetailDialog from '@/components/leads/LeadDetailDialog';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Combobox } from '@/components/ui/combobox';
import { Button } from '@/components/ui/button';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';

const COLD_THRESHOLD_HOURS = 48;
const HOT_LEAD_SECS = 120;
const WARM_LEAD_SECS = 30;

function formatDuration(secs) {
  if (!secs || secs < 1) return '—';
  if (secs < 60) return `${secs}s`;
  if (secs < 3600) {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return s > 0 ? `${m}m ${s}s` : `${m}m`;
  }
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function SortIcon({ column, sortCol, sortDir }) {
  if (sortCol !== column) return <ChevronsUpDown className="w-3 h-3 opacity-30 ml-0.5" />;
  return sortDir === 'asc'
    ? <ArrowUp className="w-3 h-3 text-primary ml-0.5" />
    : <ArrowDown className="w-3 h-3 text-primary ml-0.5" />;
}

export default function QuoteEngagementDashboard() {
  const { user } = useAuth();
  const isSalesRep = user?.role === 'user';
  const canFilterByRep = ['admin', 'sales_manager', 'data_admin'].includes(user?.role);

  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterEngagement, setFilterEngagement] = useState('all');
  const [filterRep, setFilterRep] = useState('all');
  const [sortCol, setSortCol] = useState('lastView');
  const [sortDir, setSortDir] = useState('desc');
  const [viewLead, setViewLead] = useState(null);
  const [leadLoadingId, setLeadLoadingId] = useState(null);

  const handleViewLead = async (quote) => {
    if (!quote.lead_id) return;
    setLeadLoadingId(quote.id);
    try {
      const lead = await base44.entities.Lead.get(quote.lead_id);
      setViewLead(lead);
    } catch (e) {
      // lead not found or inaccessible — ignore
    } finally {
      setLeadLoadingId(null);
    }
  };

  const { data: quotes = [], isLoading: quotesLoading } = useQuery({
    queryKey: ['engagement-quotes', user?.email],
    queryFn: () => isSalesRep
      ? base44.entities.Quote.filter({ sales_rep_email: user.email, is_active: true })
      : base44.entities.Quote.filter({ is_active: true }),
    enabled: !!user,
  });

  const { data: quoteViews = [], isLoading: viewsLoading } = useQuery({
    queryKey: ['engagement-views'],
    queryFn: fetchAllQuoteViews,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const activeQuotes = useMemo(() =>
    quotes.filter(q => !['Cancelled', 'Merged'].includes(q.status)),
    [quotes]
  );

  const quoteStats = useMemo(() => {
    return activeQuotes.map(quote => {
      const views = quoteViews.filter(v => v.quote_id === quote.id);
      const totalSeconds = views.reduce((sum, v) => sum + (v.duration_seconds || 0), 0);
      const viewCount = views.length;
      const contractViewCount = views.filter(v => v.view_type === 'contract').length;
      const quoteViewCount = viewCount - contractViewCount;
      const sortedViews = views
        .filter(v => v.view_start)
        .sort((a, b) => new Date(a.view_start) - new Date(b.view_start));
      const lastView = sortedViews[sortedViews.length - 1];
      const firstView = sortedViews[0];

      // Unique session days (for multi-session detection)
      const uniqueDays = new Set(sortedViews.map(v => startOfDay(new Date(v.view_start)).toDateString())).size;

      const sentDate = quote.status === 'Sent' ? (quote.updated_date || quote.created_date) : null;
      const hoursSinceSent = sentDate ? differenceInHours(new Date(), new Date(sentDate)) : null;
      const daysSinceSent = sentDate ? differenceInDays(new Date(), new Date(sentDate)) : null;
      const isCold = quote.status === 'Sent' && viewCount === 0 && hoursSinceSent !== null && hoursSinceSent >= COLD_THRESHOLD_HOURS;

      // Time to first open (hours from sent to first view)
      const hoursToFirstOpen = sentDate && firstView?.view_start
        ? Math.max(0, differenceInHours(new Date(firstView.view_start), new Date(sentDate)))
        : null;

      let leadTemp = null;
      if (viewCount > 0) {
        if (totalSeconds > HOT_LEAD_SECS) leadTemp = 'hot';
        else if (totalSeconds > WARM_LEAD_SECS) leadTemp = 'warm';
        else leadTemp = 'cold';
      }

      return {
        ...quote,
        viewCount,
        quoteViewCount,
        contractViewCount,
        totalSeconds,
        lastView,
        firstView,
        isCold,
        hoursSinceSent,
        daysSinceSent,
        leadTemp,
        uniqueDays,
        hoursToFirstOpen,
        isMultiSession: uniqueDays >= 2,
      };
    });
  }, [activeQuotes, quoteViews]);

  // KPIs
  const coldCount = quoteStats.filter(q => q.isCold).length;
  const openedCount = quoteStats.filter(q => q.viewCount > 0).length;
  const hotCount = quoteStats.filter(q => q.leadTemp === 'hot').length;
  const warmCount = quoteStats.filter(q => q.leadTemp === 'warm').length;
  const multiSessionCount = quoteStats.filter(q => q.isMultiSession).length;
  const openRate = quoteStats.length > 0 ? Math.round((openedCount / quoteStats.length) * 100) : 0;

  // Avg time to first open (only for quotes with both sent date and first view)
  const firstOpenTimes = quoteStats.filter(q => q.hoursToFirstOpen !== null);
  const avgHoursToOpen = firstOpenTimes.length > 0
    ? Math.round(firstOpenTimes.reduce((s, q) => s + q.hoursToFirstOpen, 0) / firstOpenTimes.length)
    : null;

  // Views trend: last 14 days
  const viewsTrend = useMemo(() => {
    const days = Array.from({ length: 14 }, (_, i) => {
      const d = subDays(new Date(), 13 - i);
      return { date: format(d, 'MMM d'), dateStr: format(d, 'yyyy-MM-dd'), quoteViews: 0, contractViews: 0 };
    });
    quoteViews.forEach(v => {
      if (!v.view_start) return;
      const dayStr = format(new Date(v.view_start), 'yyyy-MM-dd');
      const bucket = days.find(d => d.dateStr === dayStr);
      if (!bucket) return;
      if (v.view_type === 'contract') bucket.contractViews++;
      else bucket.quoteViews++;
    });
    return days;
  }, [quoteViews]);

  // Rep open rate table (admin only)
  const repStats = useMemo(() => {
    if (isSalesRep) return [];
    const map = {};
    quoteStats.forEach(q => {
      const rep = q.sales_rep_name || q.sales_rep_email || 'Unassigned';
      if (!map[rep]) map[rep] = { rep, total: 0, opened: 0 };
      map[rep].total++;
      if (q.viewCount > 0) map[rep].opened++;
    });
    return Object.values(map)
      .filter(r => r.total > 0)
      .sort((a, b) => (b.opened / b.total) - (a.opened / a.total));
  }, [quoteStats, isSalesRep]);

  // Never-opened sent quotes (urgent)
  const neverOpenedSent = quoteStats.filter(q => q.status === 'Sent' && q.viewCount === 0);

  // Sorting
  function handleSort(col) {
    if (sortCol === col) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortCol(col); setSortDir('desc'); }
  }

  const filteredStats = useMemo(() => {
    let result = quoteStats.filter(q => {
      if (search) {
        const s = search.toLowerCase();
        const matches =
          (q.quote_number || '').toLowerCase().includes(s) ||
          (q.customer_name || '').toLowerCase().includes(s) ||
          (q.sales_rep_name || '').toLowerCase().includes(s) ||
          (q.renovation_type || '').toLowerCase().includes(s);
        if (!matches) return false;
      }
      if (filterRep !== 'all' && q.sales_rep_email !== filterRep) return false;
      if (filterStatus !== 'all' && q.status !== filterStatus) return false;
      if (filterEngagement === 'cold' && !q.isCold) return false;
      if (filterEngagement === 'opened' && q.viewCount === 0) return false;
      if (filterEngagement === 'unopened' && q.viewCount > 0) return false;
      if (filterEngagement === 'multi' && !q.isMultiSession) return false;
      if (filterEngagement === 'hot' && q.leadTemp !== 'hot') return false;
      return true;
    });

    result.sort((a, b) => {
      let av, bv;
      if (sortCol === 'lastView') {
        av = a.lastView?.view_start ? new Date(a.lastView.view_start).getTime() : 0;
        bv = b.lastView?.view_start ? new Date(b.lastView.view_start).getTime() : 0;
      } else if (sortCol === 'views') {
        av = a.quoteViewCount; bv = b.quoteViewCount;
      } else if (sortCol === 'contractViews') {
        av = a.contractViewCount; bv = b.contractViewCount;
      } else if (sortCol === 'timeSpent') {
        av = a.totalSeconds; bv = b.totalSeconds;
      } else if (sortCol === 'days') {
        av = a.daysSinceSent ?? -1; bv = b.daysSinceSent ?? -1;
      } else if (sortCol === 'total') {
        av = a.total || 0; bv = b.total || 0;
      } else if (sortCol === 'customer') {
        av = (a.customer_name || '').toLowerCase(); bv = (b.customer_name || '').toLowerCase();
        return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
      } else {
        av = 0; bv = 0;
      }
      return sortDir === 'asc' ? av - bv : bv - av;
    });

    return result;
  }, [quoteStats, search, filterStatus, filterEngagement, filterRep, sortCol, sortDir]);

  const consultantOptions = useMemo(() => {
    const map = new Map();
    quoteStats.forEach(q => {
      const email = q.sales_rep_email;
      if (!email || map.has(email)) return;
      map.set(email, q.sales_rep_name || email);
    });
    return Array.from(map.entries())
      .map(([email, name]) => ({ email, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [quoteStats]);

  const hasFilters = search || filterStatus !== 'all' || filterEngagement !== 'all' || filterRep !== 'all';
  const isLoading = quotesLoading || viewsLoading;

  const thClass = "text-left px-3 py-2 text-xs font-semibold text-muted-foreground cursor-pointer select-none hover:text-foreground";
  const thCenterClass = "text-center px-3 py-2 text-xs font-semibold text-muted-foreground cursor-pointer select-none hover:text-foreground";

  return (
    <div>
      {/* Header */}
      <div className="flex items-center gap-3 mb-8">
        <div className="p-2.5 rounded-xl bg-primary/10">
          <Eye className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">Quote & Contract Engagement</h1>
          <p className="text-sm text-muted-foreground">Customer quote & contract views, signing status & cold lead alerts</p>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4 mb-6">
            <Card className="p-4">
              <p className="text-xs text-muted-foreground mb-1">Active Quotes</p>
              <p className="text-3xl font-bold">{quoteStats.length}</p>
            </Card>
            <Card className="p-4 border-emerald-200 bg-emerald-50">
              <p className="text-xs text-emerald-700 mb-1 font-medium">Open Rate</p>
              <p className="text-3xl font-bold text-emerald-700">{openRate}%</p>
              <p className="text-xs text-emerald-600 mt-0.5">{openedCount} of {quoteStats.length}</p>
            </Card>
            <Card className="p-4 border-blue-200 bg-blue-50">
              <p className="text-xs text-blue-700 mb-1 font-medium">Avg Time to Open</p>
              <p className="text-3xl font-bold text-blue-700">
                {avgHoursToOpen !== null ? `${avgHoursToOpen}h` : '—'}
              </p>
              <p className="text-xs text-blue-600 mt-0.5">after sending</p>
            </Card>
            <Card className="p-4 border-purple-200 bg-purple-50">
              <p className="text-xs text-purple-700 mb-1 font-medium">🔁 Multi-Session</p>
              <p className="text-3xl font-bold text-purple-700">{multiSessionCount}</p>
              <p className="text-xs text-purple-600 mt-0.5">viewed on 2+ days</p>
            </Card>
            <Card className="p-4 border-orange-200 bg-orange-50">
              <p className="text-xs text-orange-700 mb-1 font-medium">🔥 Hot (&gt;2m)</p>
              <p className="text-3xl font-bold text-orange-600">{hotCount}</p>
              <p className="text-xs text-orange-600 mt-0.5">high intent</p>
            </Card>
            <Card className="p-4 border-red-200 bg-red-50">
              <p className="text-xs text-red-600 mb-1 font-medium">⚠️ Never Opened</p>
              <p className="text-3xl font-bold text-red-600">{neverOpenedSent.length}</p>
              <p className="text-xs text-red-500 mt-0.5">sent, not viewed</p>
            </Card>
          </div>

          {/* Cold Lead Alert Banner */}
          {coldCount > 0 && (
            <div className="flex items-start gap-3 bg-red-50 border border-red-200 rounded-xl px-4 py-3 mb-6">
              <AlertTriangle className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-red-700 text-sm">
                  {coldCount} quote{coldCount > 1 ? 's have' : ' has'} not been opened in over 48 hours
                </p>
                <p className="text-xs text-red-600 mt-0.5">Consider following up with these customers directly.</p>
              </div>
            </div>
          )}

          {/* Views Trend + Rep Open Rate */}
          <div className={`grid gap-4 mb-6 ${!isSalesRep && repStats.length > 0 ? 'grid-cols-1 lg:grid-cols-3' : 'grid-cols-1'}`}>
            {/* Views Trend Chart */}
            <Card className={`p-5 ${!isSalesRep && repStats.length > 0 ? 'lg:col-span-2' : ''}`}>
              <p className="text-sm font-semibold mb-4 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-primary" /> Quote & Contract Views — Last 14 Days
              </p>
              <ResponsiveContainer width="100%" height={140}>
                <BarChart data={viewsTrend} barSize={16}>
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} interval={1} />
                  <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} allowDecimals={false} width={20} />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 8 }} />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                  <Bar dataKey="quoteViews" name="Quote" stackId="v" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="contractViews" name="Contract" stackId="v" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </Card>

            {/* Rep Open Rate (admin only) */}
            {!isSalesRep && repStats.length > 0 && (
              <Card className="p-5">
                <p className="text-sm font-semibold mb-4 flex items-center gap-2">
                  <Flame className="w-4 h-4 text-primary" /> Open Rate by Rep
                </p>
                <div className="space-y-3">
                  {repStats.slice(0, 6).map(r => {
                    const rate = Math.round((r.opened / r.total) * 100);
                    return (
                      <div key={r.rep}>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="font-medium truncate max-w-[140px]">{r.rep.split(' ')[0]}</span>
                          <span className="text-muted-foreground">{r.opened}/{r.total} · <span className={`font-semibold ${rate >= 60 ? 'text-emerald-600' : rate >= 30 ? 'text-amber-600' : 'text-red-600'}`}>{rate}%</span></span>
                        </div>
                        <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${rate >= 60 ? 'bg-emerald-500' : rate >= 30 ? 'bg-amber-500' : 'bg-red-400'}`}
                            style={{ width: `${rate}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            )}
          </div>

          {/* Never-opened urgent list */}
          {neverOpenedSent.length > 0 && (
            <Card className="mb-6 overflow-hidden border-red-200">
              <div className="px-5 py-3 bg-red-50 border-b border-red-200 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-500" />
                <p className="text-sm font-semibold text-red-700">Urgent: Sent but Never Opened ({neverOpenedSent.length})</p>
              </div>
              <div className="divide-y">
                {neverOpenedSent.slice(0, 5).map(q => (
                  <div key={q.id} className="px-5 py-3 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <a href={`/quote-preview/${q.id}`} className="font-mono text-xs font-semibold text-primary hover:underline shrink-0">
                        {q.quote_number}
                      </a>
                      <span className="text-sm font-medium truncate">{q.customer_name}</span>
                      {!isSalesRep && q.sales_rep_name && (
                        <span className="text-xs text-muted-foreground shrink-0">{q.sales_rep_name}</span>
                      )}
                    </div>
                    <div className="shrink-0 text-xs text-red-600 font-semibold">
                      {q.hoursSinceSent !== null ? `${q.hoursSinceSent}h ago` : '—'}
                    </div>
                  </div>
                ))}
                {neverOpenedSent.length > 5 && (
                  <div className="px-5 py-2 text-xs text-muted-foreground text-center">
                    +{neverOpenedSent.length - 5} more — use filter "Not Opened" below
                  </div>
                )}
              </div>
            </Card>
          )}

          {/* Main Table */}
          <Card className="overflow-hidden">
            <div className="px-6 py-4 border-b flex flex-col sm:flex-row sm:items-center gap-3">
              <h2 className="text-sm font-semibold flex items-center gap-2 shrink-0">
                <TrendingUp className="w-4 h-4 text-primary" /> Engagement Details
              </h2>
              <div className="flex flex-wrap gap-2 sm:ml-auto items-center">
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                  <Input
                    placeholder="Search quote, customer…"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    className="pl-8 h-8 text-xs w-48"
                  />
                </div>
                <Select value={filterStatus} onValueChange={setFilterStatus}>
                  <SelectTrigger className="h-8 text-xs w-36">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="New">New</SelectItem>
                    <SelectItem value="Pending">Pending</SelectItem>
                    <SelectItem value="Sent">Sent</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={filterEngagement} onValueChange={setFilterEngagement}>
                  <SelectTrigger className="h-8 text-xs w-40">
                    <SelectValue placeholder="Engagement" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Engagement</SelectItem>
                    <SelectItem value="opened">Opened</SelectItem>
                    <SelectItem value="unopened">Not Opened</SelectItem>
                    <SelectItem value="cold">Cold Leads (48h+)</SelectItem>
                    <SelectItem value="hot">🔥 Hot Leads</SelectItem>
                    <SelectItem value="multi">🔁 Multi-Session</SelectItem>
                  </SelectContent>
                </Select>
                {canFilterByRep && (
                  <Combobox
                    value={filterRep}
                    onValueChange={setFilterRep}
                    placeholder="Consultant"
                    searchPlaceholder="Search consultants…"
                    className="h-8 text-xs w-44"
                    options={[
                      { value: 'all', label: 'All Consultants' },
                      ...consultantOptions.map(c => ({ value: c.email, label: c.name })),
                    ]}
                  />
                )}
                {hasFilters && (
                  <Button variant="ghost" size="sm" className="h-8 px-2 text-xs gap-1" onClick={() => { setSearch(''); setFilterStatus('all'); setFilterEngagement('all'); setFilterRep('all'); }}>
                    <X className="w-3 h-3" /> Clear
                  </Button>
                )}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className={thClass} onClick={() => handleSort('customer')}>
                      <span className="inline-flex items-center">Customer <SortIcon column="customer" sortCol={sortCol} sortDir={sortDir} /></span>
                    </th>
                    <th className={thClass}>Quote</th>
                    <th className="text-center px-3 py-2 text-xs font-semibold text-muted-foreground">Status</th>
                    <th className={thCenterClass} onClick={() => handleSort('total')}>
                      <span className="inline-flex items-center justify-center w-full">Total <SortIcon column="total" sortCol={sortCol} sortDir={sortDir} /></span>
                    </th>
                    <th className={thCenterClass} onClick={() => handleSort('views')}>
                      <span className="inline-flex items-center justify-center w-full">Quote Views <SortIcon column="views" sortCol={sortCol} sortDir={sortDir} /></span>
                    </th>
                    <th className={thCenterClass} onClick={() => handleSort('contractViews')}>
                      <span className="inline-flex items-center justify-center w-full">Contract Views <SortIcon column="contractViews" sortCol={sortCol} sortDir={sortDir} /></span>
                    </th>
                    <th className="text-center px-3 py-2 text-xs font-semibold text-muted-foreground">
                      <span className="inline-flex items-center justify-center w-full">Signed</span>
                    </th>
                    <th className={thCenterClass} onClick={() => handleSort('timeSpent')}>
                      <span className="inline-flex items-center justify-center w-full">Time Spent <SortIcon column="timeSpent" sortCol={sortCol} sortDir={sortDir} /></span>
                    </th>
                    <th className={thCenterClass} onClick={() => handleSort('lastView')}>
                      <span className="inline-flex items-center justify-center w-full">Last Viewed <SortIcon column="lastView" sortCol={sortCol} sortDir={sortDir} /></span>
                    </th>
                    <th className={thCenterClass} onClick={() => handleSort('days')}>
                      <span className="inline-flex items-center justify-center w-full">Days Since Sent <SortIcon column="days" sortCol={sortCol} sortDir={sortDir} /></span>
                    </th>
                    <th className="text-center px-3 py-2 text-xs font-semibold text-muted-foreground">Signal</th>
                    <th className="text-center px-3 py-2 text-xs font-semibold text-muted-foreground">Lead</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStats.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="text-center py-10 text-muted-foreground">
                        {hasFilters ? 'No quotes match your filters.' : 'No active quotes found.'}
                      </td>
                    </tr>
                  ) : filteredStats.map(q => (
                    <tr key={q.id} className={`border-b last:border-0 hover:bg-muted/20 transition-colors ${q.isCold ? 'bg-red-50/50' : ''}`}>
                      <td className="px-3 py-3">
                        <p className="font-medium">{q.customer_name}</p>
                        {!isSalesRep && q.sales_rep_name && (
                          <p className="text-xs text-muted-foreground">{q.sales_rep_name}</p>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <a href={`/quote-preview/${q.id}`} className="font-mono text-xs font-semibold text-primary hover:underline">
                          {q.quote_number}
                        </a>
                        <p className="text-xs text-muted-foreground mt-0.5">{q.renovation_type}</p>
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                          {q.status}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-center text-sm font-semibold">
                        {q.total > 0 ? formatCurrency(q.total) : '—'}
                      </td>
                      <td className="px-3 py-3 text-center">
                        {q.quoteViewCount > 0 ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                            <Eye className="w-3 h-3" /> {q.quoteViewCount}
                            {q.isMultiSession && <span className="ml-0.5 text-purple-600" title="Viewed on multiple days">🔁</span>}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center">
                        {q.contractViewCount > 0 ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full">
                            <FileSignature className="w-3 h-3" /> {q.contractViewCount}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center">
                        {q.customer_signature ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full" title={q.customer_signature_date ? `Signed ${format(new Date(q.customer_signature_date), 'MMM d, yyyy')}` : 'Signed'}>
                            <CheckCircle2 className="w-3 h-3" /> Signed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground" title="Customer has not yet signed the contract">
                            <FileSignature className="w-3 h-3 opacity-50" /> —
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center">
                        {q.totalSeconds > 0 ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary bg-primary/10 px-2 py-0.5 rounded-full">
                            <Clock className="w-3 h-3" /> {formatDuration(q.totalSeconds)}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center text-xs text-muted-foreground">
                        {q.lastView?.view_start
                          ? format(new Date(q.lastView.view_start), 'MMM d, h:mm a')
                          : '—'}
                      </td>
                      <td className="px-3 py-3 text-center">
                        {q.daysSinceSent !== null ? (
                          <span className={`inline-flex items-center text-xs font-semibold px-2 py-0.5 rounded-full ${
                            q.daysSinceSent >= 7 ? 'bg-red-100 text-red-700' :
                            q.daysSinceSent >= 3 ? 'bg-amber-100 text-amber-700' :
                            'bg-emerald-50 text-emerald-700'
                          }`}>
                            {q.daysSinceSent}d
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center">
                        {q.isCold && q.viewCount === 0 ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 bg-red-100 px-2 py-0.5 rounded-full">
                            <AlertTriangle className="w-3 h-3" /> Unread
                          </span>
                        ) : q.leadTemp === 'hot' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-orange-700 bg-orange-100 px-2 py-0.5 rounded-full">
                            🔥 Hot
                          </span>
                        ) : q.leadTemp === 'warm' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                            🌡 Warm
                          </span>
                        ) : q.leadTemp === 'cold' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full">
                            🥶 Cold
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">Not opened</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center">
                        {q.lead_id ? (
                          <button
                            onClick={() => handleViewLead(q)}
                            disabled={leadLoadingId === q.id}
                            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline disabled:opacity-50"
                          >
                            {leadLoadingId === q.id
                              ? <span className="w-3 h-3 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                              : <ExternalLink className="w-3 h-3" />}
                            View Lead
                          </button>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      <LeadDetailDialog
        lead={viewLead}
        open={!!viewLead}
        onClose={() => setViewLead(null)}
        currentUser={user}
        onLeadUpdate={async () => {
          if (viewLead) {
            try {
              const updated = await base44.entities.Lead.get(viewLead.id);
              setViewLead(updated);
            } catch { /* ignore */ }
          }
        }}
        allLeads={[]}
      />
    </div>
  );
}