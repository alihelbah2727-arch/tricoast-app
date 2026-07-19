import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line, CartesianGrid, Legend } from 'recharts';
import { TrendingUp, Users, Target, AlertCircle } from 'lucide-react';
import { format, subMonths, startOfMonth, endOfMonth, isWithinInterval, parseISO } from 'date-fns';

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

export default function LeadsAnalytics({ leads, salesReps, isAdmin, showRepPerformance = true }) {
  // Fetch ALL sold quotes directly to avoid pagination gaps in the parent's allQuotes list
  const { data: soldQuotes = [] } = useQuery({
    queryKey: ['sold-quotes-analytics'],
    queryFn: async () => {
      const page1 = await base44.entities.Quote.filter({ status: 'Sold' }, '-created_date', 1000);
      const page2 = await base44.entities.Quote.filter({ status: 'Sold' }, '-created_date', 1000, 1000);
      return [...page1, ...page2];
    },
    enabled: isAdmin,
  });

  const stats = useMemo(() => {
    const total = leads.length;
    const sold = leads.filter(l => l.status === 'Sold').length;
    const lost = leads.filter(l => l.status === 'Lost').length;
    const active = leads.filter(l => ['New', 'In Progress', 'Pending', 'On Hold'].includes(l.status)).length;
    const conversionRate = total > 0 ? ((sold / total) * 100).toFixed(1) : 0;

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
      };
    });
    leads.forEach(l => {
      if (!l.created_date) return;
      const date = parseISO(l.created_date);
      months.forEach(m => {
        if (isWithinInterval(date, { start: m.start, end: m.end })) {
          m.total++;
          if (l.status === 'Sold') m.sold++;
        }
      });
    });
    return months.map(m => ({ name: m.label, Leads: m.total, Sold: m.sold }));
  }, [leads]);

  // Rep performance — keyed by email to avoid name inconsistencies (display names vs usernames)
  const repData = useMemo(() => {
    if (!isAdmin) return [];
    const repMap = {};
    leads.forEach(l => {
      const email = (l.assigned_to_email || '').toLowerCase();
      if (!email) return;
      if (!repMap[email]) repMap[email] = { name: l.assigned_to_name || email, email, total: 0, sold: 0, lost: 0 };
      repMap[email].total++;
      if (l.status === 'Lost') repMap[email].lost++;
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
      .map(r => ({ ...r, rate: r.total > 0 ? ((r.sold / r.total) * 100).toFixed(0) : 0 }))
      .sort((a, b) => b.sold - a.sold);
  }, [leads, soldQuotes, isAdmin]);

  // Region breakdown
  const regionData = useMemo(() => {
    const counts = {};
    leads.forEach(l => {
      if (l.region) counts[l.region] = (counts[l.region] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [leads]);

  return (
    <div className="space-y-6">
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

      {/* Monthly Trend */}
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
            </LineChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Status Breakdown */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Leads by Status</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie data={statusData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={75} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`} labelLine={false}>
                  {statusData.map((entry, i) => (
                    <Cell key={i} fill={STATUS_COLORS[entry.name] || COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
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
  );
}