import React, { useMemo } from 'react';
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

export default function LeadsAnalytics({ leads, salesReps, isAdmin }) {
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

  // Rep performance
  const repData = useMemo(() => {
    if (!isAdmin) return [];
    const repMap = {};
    leads.forEach(l => {
      if (!l.assigned_to_name) return;
      if (!repMap[l.assigned_to_name]) repMap[l.assigned_to_name] = { name: l.assigned_to_name, total: 0, sold: 0, lost: 0 };
      repMap[l.assigned_to_name].total++;
      if (l.status === 'Sold') repMap[l.assigned_to_name].sold++;
      if (l.status === 'Lost') repMap[l.assigned_to_name].lost++;
    });
    return Object.values(repMap)
      .map(r => ({ ...r, rate: r.total > 0 ? ((r.sold / r.total) * 100).toFixed(0) : 0 }))
      .sort((a, b) => b.sold - a.sold);
  }, [leads, isAdmin]);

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

      {/* Rep Performance (admin only) */}
      {isAdmin && repData.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Rep Performance</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={Math.max(200, repData.length * 48)}>
              <BarChart data={repData} layout="vertical" margin={{ left: 8, right: 40 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis type="number" tick={{ fontSize: 11 }} allowDecimals={false} />
                <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 11 }} />
                <Tooltip formatter={(value, name) => [value, name === 'total' ? 'Total' : name === 'sold' ? 'Sold' : 'Lost']} />
                <Legend formatter={name => name === 'total' ? 'Total' : name === 'sold' ? 'Sold' : 'Lost'} />
                <Bar dataKey="total" fill="#1e3a5f" radius={[0, 4, 4, 0]} />
                <Bar dataKey="sold" fill="#10b981" radius={[0, 4, 4, 0]} />
                <Bar dataKey="lost" fill="#ef4444" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
            {/* Conversion rate summary */}
            <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-2">
              {repData.map((rep, i) => (
                <div key={i} className="flex items-center justify-between px-3 py-2 bg-muted/40 rounded-lg text-xs">
                  <span className="font-medium truncate mr-2">{rep.name.split(' ')[0]}</span>
                  <span className={`px-2 py-0.5 rounded-full font-bold whitespace-nowrap ${
                    Number(rep.rate) >= 30 ? 'bg-emerald-50 text-emerald-700' :
                    Number(rep.rate) >= 15 ? 'bg-amber-50 text-amber-700' :
                    'bg-red-50 text-red-600'
                  }`}>{rep.rate}% conv.</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}