import React, { useMemo } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { format, subMonths, startOfMonth } from 'date-fns';
import { TrendingUp } from 'lucide-react';

// Mirrors RevenueTrendChart but tracks lead volume (new + sold) instead of revenue.
// Built for the data_admin role, whose dashboard is lead-centric and revenue-blind.
export default function LeadTrendChart({ leads = [] }) {
  const { data, totalNew, totalSold } = useMemo(() => {
    const months = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = startOfMonth(subMonths(now, i));
      months.push({ key: format(d, 'yyyy-MM'), label: format(d, 'MMM'), newLeads: 0, soldLeads: 0 });
    }
    const idx = {};
    months.forEach(m => { idx[m.key] = m; });
    leads.forEach(l => {
      const created = new Date(l.created_date || 0);
      if (!isNaN(created.getTime())) {
        const key = format(created, 'yyyy-MM');
        if (idx[key]) idx[key].newLeads += 1;
      }
      if (l.status === 'Sold') {
        const sold = new Date(l.sold_date || l.updated_date || l.created_date || 0);
        if (!isNaN(sold.getTime())) {
          const key = format(sold, 'yyyy-MM');
          if (idx[key]) idx[key].soldLeads += 1;
        }
      }
    });
    return {
      data: months,
      totalNew: months.reduce((s, m) => s + m.newLeads, 0),
      totalSold: months.reduce((s, m) => s + m.soldLeads, 0),
    };
  }, [leads]);

  return (
    <div className="h-full rounded-2xl border border-slate-200/70 bg-white p-5 flex flex-col">
      <div className="flex items-start justify-between mb-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Lead Intake Trend</p>
          <p className="text-2xl font-bold text-slate-800 mt-1">{totalNew} new leads</p>
          <p className="text-xs text-slate-400 mt-0.5">{totalSold} sold · last 6 months</p>
        </div>
        <span className="p-2 rounded-xl bg-primary/10 text-primary"><TrendingUp className="w-5 h-5" /></span>
      </div>
      <div className="flex-1 min-h-[220px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <defs>
              <linearGradient id="leadGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#F26522" stopOpacity={0.35} />
                <stop offset="100%" stopColor="#F26522" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#eef2f6" vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#94a3b8' }} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#94a3b8' }} width={32} />
            <Tooltip
              formatter={(v, name) => [v, name === 'soldLeads' ? 'Sold Leads' : 'New Leads']}
              contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', boxShadow: '0 10px 25px -10px rgba(15,23,42,0.25)', fontSize: 12 }}
              labelStyle={{ fontWeight: 600, color: '#334155' }}
            />
            <Area type="monotone" dataKey="newLeads" stroke="#F26522" fill="url(#leadGrad)" strokeWidth={2.5} dot={false} activeDot={{ r: 4, strokeWidth: 0 }} />
            <Area type="monotone" dataKey="soldLeads" stroke="#10b981" fill="#10b98122" strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 0 }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}