import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { format, differenceInHours, differenceInDays } from 'date-fns';
import { Clock, Eye, AlertTriangle, CheckCircle, TrendingUp, Search, X } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';

const COLD_THRESHOLD_HOURS = 48;
const HOT_LEAD_SECS = 120;   // > 2 minutes
const WARM_LEAD_SECS = 30;   // 30s – 2min
// < 30 seconds = Cold lead (by time spent)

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

export default function QuoteEngagementDashboard() {
  const { user } = useAuth();
  const isSalesRep = user?.role === 'user';

  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterEngagement, setFilterEngagement] = useState('opened'); // all | opened | unopened | cold

  const { data: quotes = [], isLoading: quotesLoading } = useQuery({
    queryKey: ['engagement-quotes', user?.email],
    queryFn: () => isSalesRep
      ? base44.entities.Quote.filter({ sales_rep_email: user.email, is_active: true })
      : base44.entities.Quote.filter({ is_active: true }),
    enabled: !!user,
  });

  const { data: quoteViews = [], isLoading: viewsLoading } = useQuery({
    queryKey: ['engagement-views'],
    queryFn: () => base44.entities.QuoteView.list('-created_date', 1000),
  });

  const activeQuotes = useMemo(() =>
    quotes.filter(q => !['Sold', 'Sold Paid in Full', 'Merged'].includes(q.status)),
    [quotes]
  );

  // Per-quote engagement stats
  const quoteStats = useMemo(() => {
    return activeQuotes.map(quote => {
      const views = quoteViews.filter(v => v.quote_id === quote.id);
      const totalSeconds = views.reduce((sum, v) => sum + (v.duration_seconds || 0), 0);
      const viewCount = views.length;
      const lastView = views
        .filter(v => v.view_start)
        .sort((a, b) => new Date(b.view_start) - new Date(a.view_start))[0];

      const sentDate = quote.status === 'Sent' ? (quote.updated_date || quote.created_date) : null;
      const hoursSinceSent = sentDate ? differenceInHours(new Date(), new Date(sentDate)) : null;
      const daysSinceSent = sentDate ? differenceInDays(new Date(), new Date(sentDate)) : null;
      const isCold = quote.status === 'Sent' && viewCount === 0 && hoursSinceSent !== null && hoursSinceSent >= COLD_THRESHOLD_HOURS;

      let leadTemp = null;
      if (viewCount > 0) {
        if (totalSeconds > HOT_LEAD_SECS) leadTemp = 'hot';
        else if (totalSeconds > WARM_LEAD_SECS) leadTemp = 'warm';
        else leadTemp = 'cold';
      }

      return {
        ...quote,
        viewCount,
        totalSeconds,
        lastView,
        isCold,
        hoursSinceSent,
        daysSinceSent,
        leadTemp,
      };
    }).sort((a, b) => {
      // Most recently viewed first; never-viewed go to the bottom
      const aTime = a.lastView?.view_start ? new Date(a.lastView.view_start).getTime() : 0;
      const bTime = b.lastView?.view_start ? new Date(b.lastView.view_start).getTime() : 0;
      return bTime - aTime;
    });
  }, [activeQuotes, quoteViews]);

  const coldCount = quoteStats.filter(q => q.isCold).length;
  const openedCount = quoteStats.filter(q => q.viewCount > 0).length;
  const totalViewTime = quoteStats.reduce((sum, q) => sum + q.totalSeconds, 0);
  const hotCount = quoteStats.filter(q => q.leadTemp === 'hot').length;
  const warmCount = quoteStats.filter(q => q.leadTemp === 'warm').length;

  const filteredStats = useMemo(() => {
    return quoteStats.filter(q => {
      if (search) {
        const s = search.toLowerCase();
        const matches =
          (q.quote_number || '').toLowerCase().includes(s) ||
          (q.customer_name || '').toLowerCase().includes(s) ||
          (q.sales_rep_name || '').toLowerCase().includes(s) ||
          (q.renovation_type || '').toLowerCase().includes(s);
        if (!matches) return false;
      }
      if (filterStatus !== 'all' && q.status !== filterStatus) return false;
      if (filterEngagement === 'cold' && !q.isCold) return false;
      if (filterEngagement === 'opened' && q.viewCount === 0) return false;
      if (filterEngagement === 'unopened' && q.viewCount > 0) return false;
      return true;
    });
  }, [quoteStats, search, filterStatus, filterEngagement]);

  const hasFilters = search || filterStatus !== 'all' || filterEngagement !== 'all';

  const isLoading = quotesLoading || viewsLoading;



  return (
    <div>
      {/* Header */}
      <div className="flex items-center gap-3 mb-8">
        <div className="p-2.5 rounded-xl bg-primary/10">
          <Eye className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">Quote Engagement</h1>
          <p className="text-sm text-muted-foreground">Customer portal views & cold lead alerts</p>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
            <Card className="p-4">
              <p className="text-xs text-muted-foreground mb-1">Active Quotes</p>
              <p className="text-3xl font-bold">{quoteStats.length}</p>
            </Card>
            <Card className="p-4 border-red-200 bg-red-50">
              <p className="text-xs text-red-600 mb-1 font-medium">🥶 Cold (&lt;30s)</p>
              <p className="text-3xl font-bold text-red-600">{quoteStats.filter(q => q.leadTemp === 'cold').length}</p>
            </Card>
            <Card className="p-4 border-amber-200 bg-amber-50">
              <p className="text-xs text-amber-700 mb-1 font-medium">🌡 Warm (30s–2m)</p>
              <p className="text-3xl font-bold text-amber-600">{warmCount}</p>
            </Card>
            <Card className="p-4 border-orange-200 bg-orange-50">
              <p className="text-xs text-orange-700 mb-1 font-medium">🔥 Hot (&gt;2m)</p>
              <p className="text-3xl font-bold text-orange-600">{hotCount}</p>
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

          {/* Quote Table */}
          <Card className="overflow-hidden">
            <div className="px-6 py-4 border-b flex flex-col sm:flex-row sm:items-center gap-3">
              <h2 className="text-sm font-semibold flex items-center gap-2 shrink-0">
                <TrendingUp className="w-4 h-4 text-primary" /> Quote Engagement Details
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
                  <SelectTrigger className="h-8 text-xs w-36">
                    <SelectValue placeholder="Engagement" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Engagement</SelectItem>
                    <SelectItem value="opened">Opened</SelectItem>
                    <SelectItem value="unopened">Not Opened</SelectItem>
                    <SelectItem value="cold">Cold Leads</SelectItem>
                  </SelectContent>
                </Select>
                {hasFilters && (
                  <Button variant="ghost" size="sm" className="h-8 px-2 text-xs gap-1" onClick={() => { setSearch(''); setFilterStatus('all'); setFilterEngagement('all'); }}>
                    <X className="w-3 h-3" /> Clear
                  </Button>
                )}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="text-left px-4 py-2 text-xs font-semibold text-muted-foreground">Quote</th>
                    <th className="text-left px-4 py-2 text-xs font-semibold text-muted-foreground">Customer</th>
                    <th className="text-center px-3 py-2 text-xs font-semibold text-muted-foreground">Status</th>
                    <th className="text-center px-3 py-2 text-xs font-semibold text-muted-foreground">Total</th>
                    <th className="text-center px-3 py-2 text-xs font-semibold text-muted-foreground">Views</th>
                    <th className="text-center px-3 py-2 text-xs font-semibold text-muted-foreground">Time Spent</th>
                    <th className="text-center px-3 py-2 text-xs font-semibold text-muted-foreground">Last Viewed</th>
                    <th className="text-center px-3 py-2 text-xs font-semibold text-muted-foreground">Days Since Sent</th>
                    <th className="text-center px-3 py-2 text-xs font-semibold text-muted-foreground">Alert</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStats.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="text-center py-10 text-muted-foreground">
                        {hasFilters ? 'No quotes match your filters.' : 'No active quotes found.'}
                      </td>
                    </tr>
                  ) : filteredStats.map(q => (
                    <tr key={q.id} className={`border-b last:border-0 hover:bg-muted/20 transition-colors ${q.isCold ? 'bg-red-50/50' : ''}`}>
                      <td className="px-4 py-3">
                        <a href={`/quote-preview/${q.id}`} className="font-mono text-xs font-semibold text-primary hover:underline">
                          {q.quote_number}
                        </a>
                        <p className="text-xs text-muted-foreground mt-0.5">{q.renovation_type}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium">{q.customer_name}</p>
                        {!isSalesRep && q.sales_rep_name && (
                          <p className="text-xs text-muted-foreground">{q.sales_rep_name}</p>
                        )}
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
                        {q.viewCount > 0 ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                            <Eye className="w-3 h-3" /> {q.viewCount}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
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
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 bg-red-100 px-2 py-0.5 rounded-full">
                            🥶 Cold
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">Not opened</span>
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
    </div>
  );
}