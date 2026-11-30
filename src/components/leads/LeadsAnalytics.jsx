import React, { useMemo, useState, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { exportDomToPdf } from '@/lib/exportDomToPdf';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line, CartesianGrid, Legend } from 'recharts';
import { TrendingUp, Users, Target, AlertCircle, Clock, Filter, FileDown } from 'lucide-react';
import { format, subMonths, startOfMonth, endOfMonth, isWithinInterval, parseISO, differenceInCalendarDays } from 'date-fns';
import { getDisplayRegion } from '@/lib/regionUtils';
import { formatPersonName } from '@/lib/displayName';

const COLORS = ['#ea6c2e', '#1e3a5f', '#10b981', '#8b5cf6', '#f59e0b', '#ef4444', '#06b6d4', '#84cc16'];

const STATUS_COLORS = {
  New: '#3b82f6',
  'In Progress': '#f59e0b',
  'On Hold': '#94a3b8',
  Pending: '#8b5cf6',
  Lost: '#ef4444',
  Sold: '#10b981',
  'No Opportunity': '#64748b',
};

export default function LeadsAnalytics({ leads, salesReps, isAdmin, showRepPerformance = true, soldQuotes: propSoldQuotes }) {
  // Fetch ALL sold quotes directly to avoid pagination gaps in the parent's allQuotes list.
  // When the parent passes pre-filtered sold quotes (e.g. Manager Overview), skip the fetch
  // and use those so the rep table respects the dashboard's rep/region/date filters.
  const { data: fetchedSoldQuotes = [] } = useQuery({
    queryKey: ['sold-quotes-analytics'],
    queryFn: async () => {
      const page1 = await base44.entities.Quote.filter({ status: 'Sold' }, '-created_date', 1000);
      const page2 = await base44.entities.Quote.filter({ status: 'Sold' }, '-created_date', 1000, 1000);
      return [...page1, ...page2];
    },
    enabled: isAdmin && !propSoldQuotes,
  });

  const soldQuotes = propSoldQuotes || fetchedSoldQuotes;

  const [exporting, setExporting] = useState(false);
  const analyticsRef = useRef(null);
  const handleExportPdf = async () => {
    if (!analyticsRef.current || exporting) return;
    setExporting(true);
    try {
      await exportDomToPdf(analyticsRef.current, `leads-analytics-${format(new Date(), 'yyyy-MM-dd')}.pdf`);
    } catch (err) {
      console.error('Analytics PDF export failed:', err);
    } finally {
      setExporting(false);
    }
  };

  const stats = useMemo(() => {
    const total = leads.length;
    const sold = leads.filter(l => l.status === 'Sold').length;
    const lost = leads.filter(l => l.status === 'Lost').length;
    const noOpportunity = leads.filter(l => l.status === 'No Opportunity').length;
    const active = leads.filter(l => ['New', 'In Progress', 'Pending', 'On Hold'].includes(l.status)).length;
    const validLeads = total - noOpportunity;
    const conversionRate = validLeads > 0 ? ((sold / validLeads) * 100).toFixed(1) : 0;

    return { total, sold, lost, active, conversionRate };
  }, [leads]);

  // Status breakdown
  const statusData = useMemo(() => {
    const counts = {};
    leads.forEach(l => {
      counts[l.status] = (counts[l.status] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [leads]);

  // Renovation type breakdown
  const renoData = useMemo(() => {
    const counts = {};
    leads.forEach(l => {
      if (l.renovation_type) counts[l.renovation_type] = (counts[l.renovation_type] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [leads]);

  // Monthly lead volume (last 6 months)
  const monthlyData = useMemo(() => {
    const months = Array.from({ length: 6 }, (_, i) => {
      const d = subMonths(new Date(), 5 - i);
      return {
        label: format(d, 'MMM yy'),
        start: startOfMonth(d),
        end: endOfMonth(d),
        total: 0,
        sold: 0,
        lost: 0,
      };
    });
    leads.forEach(l => {
      if (!l.created_date) return;
      const date = parseISO(l.created_date);
      months.forEach(m => {
        if (isWithinInterval(date, { start: m.start, end: m.end })) {
          m.total++;
          if (l.status === 'Sold') m.sold++;
          if (l.status === 'Lost') m.lost++;
        }
      });
    });
    return months.map(m => ({ name: m.label, Leads: m.total, Sold: m.sold, Lost: m.lost }));
  }, [leads]);

  // Rep performance — keyed by email to avoid name inconsistencies (display names vs usernames)
  const repData = useMemo(() => {
    if (!isAdmin) return [];
    const repMap = {};
    leads.forEach(l => {
      const email = (l.assigned_to_email || '').toLowerCase();
      if (!email) return;
      if (!repMap[email]) repMap[email] = { name: formatPersonName(l.assigned_to_name) || email, email, total: 0, sold: 0, lost: 0, noOpportunity: 0 };
      repMap[email].total++;
      if (l.status === 'Lost') repMap[email].lost++;
      if (l.status === 'No Opportunity') repMap[email].noOpportunity++;
    });
    // Count sold from ALL sold quotes, keyed by email for accuracy
    soldQuotes.forEach(q => {
      const email = (q.sales_rep_email || '').toLowerCase();
      if (!email) return;
      if (!repMap[email]) repMap[email] = { name: q.sales_rep_name || email, email, total: 0, sold: 0, lost: 0 };
      else if (q.sales_rep_name && !repMap[email].name.includes(' ')) {
        repMap[email].name = q.sales_rep_name;
      }
      repMap[email].sold++;
    });
    return Object.values(repMap)
      .map(r => {
        const valid = r.total - (r.noOpportunity || 0);
        return { ...r, rate: valid > 0 ? ((r.sold / valid) * 100).toFixed(0) : 0 };
      })
      .sort((a, b) => b.sold - a.sold);
  }, [leads, soldQuotes, isAdmin]);

  // Conversion funnel: Total → Site Visit Scheduled → Quote Created → Sold
  const funnelData = useMemo(() => {
    const totalLeads = leads.length;
    const siteVisit = leads.filter(l => !!l.site_visit_date).length;
    const quoteCreated = leads.filter(l => l.quote_created_from_site_visit === true).length;
    const sold = leads.filter(l => l.status === 'Sold').length;

    const steps = [
      { name: 'Total Leads', value: totalLeads, fill: '#1e3a5f' },
      { name: 'Site Visit Scheduled', value: siteVisit, fill: '#f59e0b' },
      { name: 'Quote Created', value: quoteCreated, fill: '#8b5cf6' },
      { name: 'Sold', value: sold, fill: '#10b981' },
    ];

    // Drop-off metrics between consecutive steps
    return steps.map((step, i) => {
      const prev = i === 0 ? null : steps[i - 1];
      const convFromPrev = prev && prev.value > 0 ? ((step.value / prev.value) * 100).toFixed(0) : null;
      const convFromTotal = totalLeads > 0 ? ((step.value / totalLeads) * 100).toFixed(0) : '0';
      return { ...step, convFromPrev, convFromTotal };
    });
  }, [leads]);

  // Lead velocity: avg time in each status + stale detection.
  // We use created_date as the entry time (best available signal — status-change
  // timestamps aren't logged) and map sold quotes back to leads for true close time.
  const velocityData = useMemo(() => {
    // Map lead_id -> sold_date from sold quotes (for real close-time calc)
    const soldDateByLeadId = {};
    soldQuotes.forEach(q => {
      if (q.lead_id && q.sold_date) soldDateByLeadId[q.lead_id] = parseISO(q.sold_date);
    });

    const allStatuses = ['New', 'In Progress', 'On Hold', 'Pending', 'Lost', 'Sold'];
    const now = new Date();

    const byStatus = {};
    allStatuses.forEach(s => { byStatus[s] = { count: 0, totalDays: 0 }; });

    // Precise close time for sold leads that have a matching sold quote
    const closeDaysList = [];

    leads.forEach(l => {
      if (!l.created_date) return;
      const created = parseISO(l.created_date);
      if (!byStatus[l.status]) return;
      byStatus[l.status].count++;
      if (l.status === 'Sold') {
        const soldDate = soldDateByLeadId[l.id];
        if (soldDate) {
          const d = differenceInCalendarDays(soldDate, created);
          if (d >= 0) { byStatus[l.status].totalDays += d; closeDaysList.push(d); return; }
        }
        // Fallback: age from creation if no sold date available
        byStatus[l.status].totalDays += Math.max(0, differenceInCalendarDays(now, created));
      } else {
        byStatus[l.status].totalDays += Math.max(0, differenceInCalendarDays(now, created));
      }
    });

    const avgByStatus = allStatuses
      .map(s => ({
        name: s,
        count: byStatus[s].count,
        avgDays: byStatus[s].count > 0 ? (byStatus[s].totalDays / byStatus[s].count).toFixed(1) : 0,
      }))
      .filter(s => s.count > 0);

    // Average closing time (used as the "stale" threshold)
    const avgCloseDays =
      closeDaysList.length > 0
        ? closeDaysList.reduce((a, b) => a + b, 0) / closeDaysList.length
        : null;

    // Stale leads: open "Pending" or "In Progress" older than the average close time
    // (fallback to 14 days if we couldn't compute an average close time)
    const threshold = avgCloseDays !== null ? Math.round(avgCloseDays) : 14;
    const staleLeads = leads
      .filter(l => (l.status === 'Pending' || l.status === 'In Progress') && l.created_date)
      .map(l => ({
        ...l,
        ageDays: differenceInCalendarDays(now, parseISO(l.created_date)),
      }))
      .filter(l => l.ageDays > threshold)
      .sort((a, b) => b.ageDays - a.ageDays);

    return { avgByStatus, avgCloseDays, threshold, staleLeads };
  }, [leads, soldQuotes]);

  // Region breakdown — consolidate sub-regions (Calgary, Edmonton → Alberta, etc.)
  const regionData = useMemo(() => {
    const counts = {};
    leads.forEach(l => {
      const region = getDisplayRegion(l.region);
      if (region) counts[region] = (counts[region] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [leads]);

  return (
    <div>
      <div className="flex justify-end mb-3">
        <Button variant="outline" size="sm" onClick={handleExportPdf} disabled={exporting} className="gap-2">
          <FileDown className="w-4 h-4" /> {exporting ? 'Preparing…' : 'Export PDF'}
        </Button>
      </div>
      <div ref={analyticsRef} className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-blue-50 rounded-lg"><Users className="w-4 h-4 text-blue-600" /></div>
              <div>
                <p className="text-xs text-muted-foreground">Total Leads</p>
                <p className="text-2xl font-bold">{stats.total}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-emerald-50 rounded-lg"><Target className="w-4 h-4 text-emerald-600" /></div>
              <div>
                <p className="text-xs text-muted-foreground">Converted</p>
                <p className="text-2xl font-bold">{stats.sold}</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-primary/10 rounded-lg"><TrendingUp className="w-4 h-4 text-primary" /></div>
              <div>
                <p className="text-xs text-muted-foreground">Conversion Rate</p>
                <p className="text-2xl font-bold">{stats.conversionRate}%</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-amber-50 rounded-lg"><AlertCircle className="w-4 h-4 text-amber-600" /></div>
              <div>
                <p className="text-xs text-muted-foreground">Active Pipeline</p>
                <p className="text-2xl font-bold">{stats.active}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Monthly Trend + Conversion Funnel (side-by-side) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">Monthly Lead Volume (Last 6 Months)</CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={monthlyData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
              <XAxis dataKey="name" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="Leads" stroke="#1e3a5f" strokeWidth={2} dot={{ r: 4 }} />
              <Line type="monotone" dataKey="Sold" stroke="#10b981" strokeWidth={2} dot={{ r: 4 }} />
              <Line type="monotone" dataKey="Lost" stroke="#ef4444" strokeWidth={2} dot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Conversion Funnel */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <Filter className="w-4 h-4 text-primary" />
            Conversion Funnel
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-end gap-2 min-h-[200px]">
            {funnelData.map((step, i) => {
              const widthPct = stats.total > 0 ? Math.max(6, (step.value / stats.total) * 100) : (step.value > 0 ? 6 : 0);
              return (
                <div key={i} className="flex-1 flex flex-col items-center">
                  <div className="flex flex-col items-center justify-end w-full h-[200px]">
                    <div
                      className="w-full rounded-t-md transition-all flex items-center justify-center text-white font-semibold text-sm"
                      style={{ height: `${(200 * (step.value / Math.max(1, stats.total || 1))) || (step.value > 0 ? 8 : 0)}px`, minHeight: step.value > 0 ? 28 : 0, backgroundColor: step.fill }}
                      title={`${step.name}: ${step.value}`}
                    >
                      {step.value}
                    </div>
                  </div>
                  <div className="text-center mt-2 w-full px-1">
                    <p className="text-xs font-semibold leading-tight">{step.name}</p>
                    <p className="text-xs text-muted-foreground">{step.convFromTotal}% of total{step.convFromPrev !== null && (<span className="text-primary font-medium"> · {step.convFromPrev}% from prev</span>)}</p>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-3 pt-3 border-t text-xs text-muted-foreground">
            Shows where leads drop off across the pipeline: Total Leads → Site Visit Scheduled → Quote Created → Sold.
          </div>
        </CardContent>
      </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Lead Velocity Tracking */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Clock className="w-4 h-4 text-primary" />
              Lead Velocity (Avg Days in Status)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={velocityData.avgByStatus} margin={{ left: 0, right: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} angle={-20} textAnchor="end" height={50} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v) => `${v} days`} />
                <Bar dataKey="avgDays" radius={[4, 4, 0, 0]}>
                  {velocityData.avgByStatus.map((entry, i) => (
                    <Cell key={i} fill={STATUS_COLORS[entry.name] || COLORS[i % COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <div className="mt-2 text-xs text-muted-foreground">
              Avg closing time: <span className="font-semibold text-foreground">
                {velocityData.avgCloseDays !== null ? `${velocityData.avgCloseDays.toFixed(1)} days` : 'Not enough sold data'}
              </span>
              {velocityData.avgCloseDays !== null && (
                <> · Stale threshold: <span className="font-semibold text-foreground">{velocityData.threshold} days</span></>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Stale Leads */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600" />
              Stale Leads ({velocityData.staleLeads.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-xs text-muted-foreground mb-3">
              Pending / In Progress leads sitting longer than the average closing time ({velocityData.threshold} days).
            </div>
            {velocityData.staleLeads.length === 0 ? (
              <div className="text-sm text-muted-foreground py-8 text-center bg-emerald-50 rounded-md text-emerald-700 font-medium">
                No stale leads — your pipeline is moving well 🎯
              </div>
            ) : (
              <div className="overflow-y-auto max-h-[200px] space-y-1.5 pr-1">
                {velocityData.staleLeads.slice(0, 25).map((l) => (
                  <div key={l.id} className="flex items-center justify-between text-sm p-2 rounded-md border bg-amber-50/50">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{l.customer_name || 'Unknown'}</div>
                      <div className="text-xs text-muted-foreground truncate">
                        {formatPersonName(l.assigned_to_name) || 'Unassigned'} · {l.renovation_type || '—'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 font-semibold">
                        {l.ageDays}d
                      </span>
                    </div>
                  </div>
                ))}
                {velocityData.staleLeads.length > 25 && (
                  <div className="text-xs text-muted-foreground text-center pt-1">
                    +{velocityData.staleLeads.length - 25} more
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Status Breakdown */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Leads by Status</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie
                  data={statusData}
                  dataKey="value"
                  nameKey="name"
                  cx="40%"
                  cy="50%"
                  outerRadius={75}
                  innerRadius={40}
                  label={false}
                >
                  {statusData.map((entry, i) => (
                    <Cell key={i} fill={STATUS_COLORS[entry.name] || COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Legend
                  layout="vertical"
                  align="right"
                  verticalAlign="middle"
                  iconType="circle"
                  wrapperStyle={{ fontSize: 12, lineHeight: '18px' }}
                />
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Renovation Type Breakdown */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Leads by Renovation Type</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={renoData} layout="vertical" margin={{ left: 8, right: 16 }}>
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={130} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                  {renoData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Region + Rep Performance (side-by-side) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Region Breakdown */}
      {regionData.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Leads by Region</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={regionData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="value" fill="#ea6c2e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* Rep Performance Table (admin only, not shown to data_admin) */}
      {isAdmin && showRepPerformance && repData.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Rep Performance</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="text-left py-2 font-medium">Rep</th>
                    <th className="text-right py-2 font-medium">Total</th>
                    <th className="text-right py-2 font-medium">Sold</th>
                    <th className="text-right py-2 font-medium">Lost</th>
                    <th className="text-right py-2 font-medium">Conv. Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {repData.map((rep, i) => (
                    <tr key={i} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="py-2 font-medium">{rep.name}</td>
                      <td className="py-2 text-right">{rep.total}</td>
                      <td className="py-2 text-right text-emerald-600 font-medium">{rep.sold}</td>
                      <td className="py-2 text-right text-red-500">{rep.lost}</td>
                      <td className="py-2 text-right">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                          Number(rep.rate) >= 30 ? 'bg-emerald-50 text-emerald-700' :
                          Number(rep.rate) >= 15 ? 'bg-amber-50 text-amber-700' :
                          'bg-red-50 text-red-600'
                        }`}>{rep.rate}%</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
      </div>
    </div>
    </div>
  );
}