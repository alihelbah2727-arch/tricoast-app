import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { PieChart, Pie, Cell, Tooltip, Legend, BarChart, Bar, XAxis, YAxis, CartesianGrid, ResponsiveContainer } from 'recharts';
import { exportToExcel } from '@/lib/exportExcel';
import ExcelExportButton from './ExcelExportButton';

const HD_SOURCES = ['home depot', 'hd', 'walk-in', 'walkin', 'store'];
const isHDLead = (lead) => {
  const src = (lead.source || '').toLowerCase();
  return HD_SOURCES.some(s => src.includes(s)) || !!lead.store_number || lead.source === '' || !lead.source;
};

const COLORS = ['#F26522', '#1B2A4A', '#10b981', '#8b5cf6', '#f59e0b', '#3b82f6', '#ef4444', '#6b7280'];

export default function LeadsReportingPanel({ filterRegion = 'all', filterDateFrom = '', filterDateTo = '', filterLeadType = 'all', filterStore = 'all', allowedRegions = null }) {
  // allowedRegions limits the query to the regions this viewer may report on
  // (a sales manager's managed regions). null = no restriction.
  const allowedKey = (allowedRegions || []).join('|');
  const { data: allLeads = [], isLoading } = useQuery({
    queryKey: ['leads-reporting', filterRegion, allowedKey],
    queryFn: () => {
      const q = {};
      if (filterRegion !== 'all') q.region = filterRegion;
      else if (allowedRegions?.length) q.region = { $in: allowedRegions };
      return base44.entities.Lead.filter(q, '-created_date', 1000);
    },
  });

  // created_date is a full ISO datetime; the previous server-side filter passed
  // date-only strings, so the $lte end-of-range excluded every lead created on
  // the "to" day and the comparison was unreliable. Filter inclusively here.
  const leads = useMemo(() => {
    const from = filterDateFrom ? new Date(filterDateFrom + 'T00:00:00') : null;
    const to = filterDateTo ? new Date(filterDateTo + 'T23:59:59') : null;
    return allLeads.filter(l => {
      const d = l.created_date ? new Date(l.created_date) : null;
      if (!d) return false;
      if (from && d < from) return false;
      if (to && d > to) return false;
      if (filterLeadType !== 'all' && l.lead_type !== filterLeadType) return false;
      if (filterStore !== 'all' && String(l.store_number || '') !== filterStore) return false;
      return true;
    });
  }, [allLeads, filterDateFrom, filterDateTo, filterLeadType, filterStore]);

  const { hdLeads, organicLeads, bySource, closingRatios } = useMemo(() => {
    const hdLeads = leads.filter(isHDLead);
    const organicLeads = leads.filter(l => !isHDLead(l));

    // Group by source
    const sourceMap = {};
    leads.forEach(l => {
      const src = l.source?.trim() || (l.store_number ? 'Home Depot' : 'Unknown');
      if (!sourceMap[src]) sourceMap[src] = { source: src, total: 0, sold: 0 };
      sourceMap[src].total += 1;
      if (l.status === 'Sold') sourceMap[src].sold += 1;
    });
    const bySource = Object.values(sourceMap).sort((a, b) => b.total - a.total);

    // Closing ratios: HD vs Organic
    const hdSold = hdLeads.filter(l => l.status === 'Sold').length;
    const organicSold = organicLeads.filter(l => l.status === 'Sold').length;
    const closingRatios = [
      {
        name: 'Home Depot / Store',
        total: hdLeads.length,
        sold: hdSold,
        rate: hdLeads.length > 0 ? Math.round((hdSold / hdLeads.length) * 100) : 0,
      },
      {
        name: 'Organic / Self-Generated',
        total: organicLeads.length,
        sold: organicSold,
        rate: organicLeads.length > 0 ? Math.round((organicSold / organicLeads.length) * 100) : 0,
      },
    ];

    return { hdLeads, organicLeads, bySource, closingRatios };
  }, [leads]);

  const pieData = [
    { name: 'Home Depot / Store', value: hdLeads.length, color: '#F26522' },
    { name: 'Organic / Self-Generated', value: organicLeads.length, color: '#1B2A4A' },
  ];

  if (isLoading) {
    return (
      <div className="flex justify-center py-16">
        <div className="w-7 h-7 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Total Leads</p>
          <p className="text-3xl font-bold">{leads.length}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">HD / Store Leads</p>
          <p className="text-3xl font-bold text-primary">{hdLeads.length}</p>
          <p className="text-xs text-muted-foreground mt-1">
            {leads.length > 0 ? Math.round((hdLeads.length / leads.length) * 100) : 0}% of total
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Organic / Self-Gen</p>
          <p className="text-3xl font-bold text-secondary">{organicLeads.length}</p>
          <p className="text-xs text-muted-foreground mt-1">
            {leads.length > 0 ? Math.round((organicLeads.length / leads.length) * 100) : 0}% of total
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Overall Closing Rate</p>
          <p className="text-3xl font-bold text-emerald-600">
            {leads.length > 0 ? Math.round((leads.filter(l => l.status === 'Sold').length / leads.length) * 100) : 0}%
          </p>
          <p className="text-xs text-muted-foreground mt-1">{leads.filter(l => l.status === 'Sold').length} sold</p>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Lead Ratio Pie */}
        <Card className="p-6">
          <h3 className="text-sm font-semibold mb-4">Lead Ratio: HD vs Organic</h3>
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie data={pieData} cx="50%" cy="50%" outerRadius={95} dataKey="value" label={({ name, percent }) => `${(percent * 100).toFixed(0)}%`}>
                {pieData.map((entry, i) => (
                  <Cell key={i} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip formatter={(v, name) => [v, name]} />
              <Legend iconType="circle" iconSize={9} />
            </PieChart>
          </ResponsiveContainer>
        </Card>

        {/* Closing Ratio by Type */}
        <Card className="p-6">
          <h3 className="text-sm font-semibold mb-4">Closing Ratio: HD vs Organic</h3>
          <div className="space-y-5 mt-6">
            {closingRatios.map((r, i) => (
              <div key={i}>
                <div className="flex justify-between items-center mb-1.5">
                  <span className="text-sm font-medium">{r.name}</span>
                  <span className="text-sm font-bold" style={{ color: i === 0 ? '#F26522' : '#1B2A4A' }}>
                    {r.rate}%
                  </span>
                </div>
                <div className="w-full bg-muted rounded-full h-3">
                  <div
                    className="h-3 rounded-full transition-all"
                    style={{ width: `${r.rate}%`, background: i === 0 ? '#F26522' : '#1B2A4A' }}
                  />
                </div>
                <p className="text-xs text-muted-foreground mt-1">{r.sold} sold out of {r.total} leads</p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Breakdown by Source */}
      <Card className="p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold">Lead Volume & Closing Rate by Source</h3>
          <ExcelExportButton
            onClick={() => exportToExcel('leads-by-source', [{
              name: 'Leads by Source',
              headers: ['Source', 'Total', 'Sold', 'Closing Rate'],
              rows: bySource.map(r => [r.source, r.total, r.sold, r.total > 0 ? Math.round((r.sold / r.total) * 100) : 0]),
            }])}
            count={bySource.length}
            className="h-7 text-xs"
          />
        </div>
        {bySource.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">No source data available</p>
        ) : (
          <ResponsiveContainer width="100%" height={Math.max(200, bySource.length * 40)}>
            <BarChart data={bySource} layout="vertical" margin={{ left: 8, right: 40 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis type="number" tick={{ fontSize: 11 }} />
              <YAxis type="category" dataKey="source" tick={{ fontSize: 11 }} width={130} />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const d = payload[0]?.payload;
                  const rate = d.total > 0 ? Math.round((d.sold / d.total) * 100) : 0;
                  return (
                    <div className="bg-card border rounded-lg shadow-lg p-3 text-xs">
                      <p className="font-semibold mb-1">{d.source}</p>
                      <p>Total: <span className="font-medium">{d.total}</span></p>
                      <p className="text-emerald-600">Sold: {d.sold}</p>
                      <p className="text-primary font-bold">Closing Rate: {rate}%</p>
                    </div>
                  );
                }}
              />
              <Bar dataKey="total" name="Total Leads" radius={[0, 4, 4, 0]}>
                {bySource.map((_, i) => (
                  <Cell key={i} fill={COLORS[i % COLORS.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}

        {/* Table summary */}
        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                <th className="text-left py-2 px-3 font-medium text-xs text-muted-foreground">Source</th>
                <th className="text-center py-2 px-3 font-medium text-xs text-muted-foreground">Total</th>
                <th className="text-center py-2 px-3 font-medium text-xs text-muted-foreground">Sold</th>
                <th className="text-center py-2 px-3 font-medium text-xs text-muted-foreground">Closing Rate</th>
              </tr>
            </thead>
            <tbody>
              {bySource.map((row, i) => {
                const rate = row.total > 0 ? Math.round((row.sold / row.total) * 100) : 0;
                return (
                  <tr key={i} className="border-b last:border-0 hover:bg-muted/30">
                    <td className="py-2 px-3 font-medium">{row.source}</td>
                    <td className="py-2 px-3 text-center">{row.total}</td>
                    <td className="py-2 px-3 text-center text-emerald-600 font-medium">{row.sold}</td>
                    <td className="py-2 px-3 text-center">
                      <span className={`font-bold ${rate >= 40 ? 'text-emerald-600' : rate >= 20 ? 'text-amber-600' : 'text-red-500'}`}>
                        {rate}%
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}