import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { Users, TrendingUp, MapPin } from 'lucide-react';
import { getDisplayRegion } from '@/lib/regionUtils';
import useManagerRegions from '@/lib/useManagerRegions';

const STATUS_COLORS = {
  New: 'bg-blue-50 text-blue-700',
  'In Progress': 'bg-amber-50 text-amber-700',
  'On Hold': 'bg-slate-100 text-slate-700',
  Pending: 'bg-purple-50 text-purple-700',
  Lost: 'bg-red-50 text-red-700',
  Sold: 'bg-emerald-50 text-emerald-700',
  'No Opportunity': 'bg-slate-100 text-slate-600',
};

const LEAD_STATUSES = ['New', 'In Progress', 'On Hold', 'Pending', 'Lost', 'Sold', 'No Opportunity'];

const BAR_COLORS = ['#ea580c', '#1e3a5f', '#0d9488', '#7c3aed', '#db2777', '#ca8a04', '#16a34a'];

export default function LeadPerformance() {
  const [regionFilter, setRegionFilter] = useState('All');
  const managerRegions = useManagerRegions();

  const { data: leads = [], isLoading: leadsLoading } = useQuery({
    queryKey: ['leads-performance'],
    queryFn: () => base44.entities.Lead.list('-created_date', 1000),
  });

  const { data: users = [], isLoading: usersLoading } = useQuery({
    queryKey: ['users-performance'],
    queryFn: () => base44.entities.User.list('-created_date', 100),
  });

  const salesReps = useMemo(() => users.filter(u => ['user', 'sales_manager'].includes(u.role)), [users]);

  const scopedLeads = useMemo(() => managerRegions.length ? leads.filter(l => managerRegions.includes(l.region)) : leads, [leads, managerRegions]);

  const regions = useMemo(() => {
    const r = [...new Set(scopedLeads.map(l => getDisplayRegion(l.region)).filter(Boolean))].sort();
    return r;
  }, [scopedLeads]);

  const filteredLeads = useMemo(() => {
    if (regionFilter === 'All') return scopedLeads;
    return scopedLeads.filter(l => l.region === regionFilter);
  }, [scopedLeads, regionFilter]);

  // Build per-rep stats
  const repStats = useMemo(() => {
    return salesReps.map(rep => {
      const repLeads = filteredLeads.filter(l => l.assigned_to_email === rep.email);
      const byStatus = {};
      LEAD_STATUSES.forEach(s => { byStatus[s] = repLeads.filter(l => l.status === s).length; });
      const byRegion = {};
      regions.forEach(r => { byRegion[r] = repLeads.filter(l => l.region === r).length; });
      return {
        ...rep,
        total: repLeads.length,
        byStatus,
        byRegion,
        conversionRate: (() => {
          const validLeads = repLeads.length - (byStatus['No Opportunity'] || 0);
          return validLeads > 0 ? Math.round((byStatus['Sold'] / validLeads) * 100) : 0;
        })(),
      };
    }).sort((a, b) => b.total - a.total);
  }, [salesReps, filteredLeads, regions]);

  // Chart data
  const chartData = useMemo(() => {
    return repStats.map(r => ({
      name: r.full_name?.split(' ')[0] || r.email?.split('@')[0] || '?',
      fullName: r.full_name || r.email,
      total: r.total,
      Sold: r.byStatus['Sold'],
      'In Progress': r.byStatus['In Progress'],
      Lost: r.byStatus['Lost'],
    }));
  }, [repStats]);

  // Region breakdown table
  const regionStats = useMemo(() => {
    return regions.map(region => {
      const regionLeads = scopedLeads.filter(l => getDisplayRegion(l.region) === region);
      const reps = salesReps
        .map(rep => ({
          name: rep.full_name || rep.email,
          count: regionLeads.filter(l => l.assigned_to_email === rep.email).length,
        }))
        .filter(r => r.count > 0)
        .sort((a, b) => b.count - a.count);
      return { region, total: regionLeads.length, reps };
    }).sort((a, b) => b.total - a.total);
  }, [scopedLeads, salesReps, regions]);

  const totalLeads = filteredLeads.length;
  const totalSold = filteredLeads.filter(l => l.status === 'Sold').length;
  const noOpportunityCount = filteredLeads.filter(l => l.status === 'No Opportunity').length;
  const validLeads = totalLeads - noOpportunityCount;
  const unassigned = filteredLeads.filter(l => !l.assigned_to_email).length;

  const isLoading = leadsLoading || usersLoading;

  return (
    <div>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-primary/10">
            <TrendingUp className="w-5 h-5 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Lead Performance</h1>
            <p className="text-sm text-muted-foreground">Leads assigned per sales rep by region</p>
          </div>
        </div>
        <Select value={regionFilter} onValueChange={setRegionFilter}>
          <SelectTrigger className="w-48">
            <MapPin className="w-4 h-4 mr-2 text-muted-foreground" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Regions</SelectItem>
            {regions.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
          </SelectContent>
        </Select>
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
              <p className="text-xs text-muted-foreground mb-1">Total Leads</p>
              <p className="text-3xl font-bold">{totalLeads}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-muted-foreground mb-1">Sold</p>
              <p className="text-3xl font-bold text-emerald-600">{totalSold}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-muted-foreground mb-1">Conversion Rate</p>
              <p className="text-3xl font-bold">{validLeads > 0 ? Math.round((totalSold / validLeads) * 100) : 0}%</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-muted-foreground mb-1">Unassigned</p>
              <p className="text-3xl font-bold text-amber-600">{unassigned}</p>
            </Card>
          </div>

          {/* Bar Chart */}
          {chartData.length > 0 && (
            <Card className="p-6 mb-8">
              <h2 className="text-sm font-semibold mb-4">Leads per Sales Rep</h2>
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={chartData} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const d = payload[0]?.payload;
                      return (
                        <div className="bg-card border rounded-lg shadow-lg p-3 text-sm">
                          <p className="font-semibold mb-1">{d.fullName}</p>
                          <p>Total: <span className="font-medium">{d.total}</span></p>
                          <p className="text-emerald-600">Sold: {d.Sold}</p>
                          <p className="text-amber-600">In Progress: {d['In Progress']}</p>
                          <p className="text-red-500">Lost: {d.Lost}</p>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="total" radius={[4, 4, 0, 0]}>
                    {chartData.map((_, i) => (
                      <Cell key={i} fill={BAR_COLORS[i % BAR_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </Card>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Rep Detail Table */}
            <Card className="overflow-hidden">
              <div className="px-6 py-4 border-b">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <Users className="w-4 h-4 text-primary" /> Rep Breakdown
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="text-left px-4 py-2 text-xs font-semibold text-muted-foreground">Rep</th>
                      <th className="text-center px-3 py-2 text-xs font-semibold text-muted-foreground">Total</th>
                      <th className="text-center px-3 py-2 text-xs font-semibold text-muted-foreground">Sold</th>
                      <th className="text-center px-3 py-2 text-xs font-semibold text-muted-foreground">In Progress</th>
                      <th className="text-center px-3 py-2 text-xs font-semibold text-muted-foreground">Conv %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {repStats.length === 0 ? (
                      <tr><td colSpan={5} className="text-center py-8 text-muted-foreground">No data</td></tr>
                    ) : repStats.map(rep => (
                      <tr key={rep.id} className="border-b last:border-0 hover:bg-muted/20">
                        <td className="px-4 py-2.5">
                          <p className="font-medium">{rep.full_name || rep.email}</p>
                          <p className="text-xs text-muted-foreground">{rep.region || '—'}</p>
                        </td>
                        <td className="px-3 py-2.5 text-center font-semibold">{rep.total}</td>
                        <td className="px-3 py-2.5 text-center text-emerald-600 font-medium">{rep.byStatus['Sold']}</td>
                        <td className="px-3 py-2.5 text-center text-amber-600">{rep.byStatus['In Progress']}</td>
                        <td className="px-3 py-2.5 text-center">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${rep.conversionRate >= 20 ? 'bg-emerald-50 text-emerald-700' : rep.conversionRate >= 10 ? 'bg-amber-50 text-amber-700' : 'bg-muted text-muted-foreground'}`}>
                            {rep.conversionRate}%
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            {/* Region Breakdown */}
            <Card className="overflow-hidden">
              <div className="px-6 py-4 border-b">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-primary" /> Region Breakdown
                </h2>
              </div>
              <div className="divide-y">
                {regionStats.length === 0 ? (
                  <p className="text-center py-8 text-muted-foreground text-sm">No data</p>
                ) : regionStats.map(({ region, total, reps }) => (
                  <div key={region} className="px-6 py-4">
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-semibold text-sm">{region}</span>
                      <span className="text-xs font-medium text-muted-foreground">{total} leads</span>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {reps.map(rep => (
                        <div key={rep.name} className="flex items-center gap-2">
                          <div className="flex-1 bg-muted rounded-full h-2 overflow-hidden">
                            <div
                              className="h-2 bg-primary rounded-full"
                              style={{ width: `${total > 0 ? (rep.count / total) * 100 : 0}%` }}
                            />
                          </div>
                          <span className="text-xs text-muted-foreground w-32 truncate text-right">{rep.name}</span>
                          <span className="text-xs font-semibold w-6 text-right">{rep.count}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Status breakdown per rep */}
          <Card className="mt-6 overflow-hidden">
            <div className="px-6 py-4 border-b">
              <h2 className="text-sm font-semibold">Full Status Breakdown by Rep</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="text-left px-4 py-2 text-xs font-semibold text-muted-foreground">Rep</th>
                    {LEAD_STATUSES.map(s => (
                      <th key={s} className="text-center px-3 py-2 text-xs font-semibold text-muted-foreground whitespace-nowrap">{s}</th>
                    ))}
                    <th className="text-center px-3 py-2 text-xs font-semibold text-muted-foreground">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {repStats.filter(r => r.total > 0).map(rep => (
                    <tr key={rep.id} className="border-b last:border-0 hover:bg-muted/20">
                      <td className="px-4 py-2.5 font-medium whitespace-nowrap">{rep.full_name || rep.email}</td>
                      {LEAD_STATUSES.map(s => (
                        <td key={s} className="px-3 py-2.5 text-center">
                          {rep.byStatus[s] > 0 ? (
                            <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${STATUS_COLORS[s]}`}>
                              {rep.byStatus[s]}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                      ))}
                      <td className="px-3 py-2.5 text-center font-bold">{rep.total}</td>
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