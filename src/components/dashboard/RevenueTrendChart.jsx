import React, { useMemo } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { format, subMonths, startOfMonth } from 'date-fns';
import { formatCurrency } from '@/lib/quoteUtils';
import { DollarSign } from 'lucide-react';

export default function RevenueTrendChart({ soldQuotes = [] }) {
  const { data, totalRevenue, totalJobs } = useMemo(() => {
    const months = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = startOfMonth(subMonths(now, i));
      months.push({ key: format(d, 'yyyy-MM'), label: format(d, 'MMM'), revenue: 0, jobs: 0 });
    }
    const idx = {};
    months.forEach(m => { idx[m.key] = m; });
    soldQuotes.forEach(q => {
      const d = new Date(q.sold_date || q.quote_date || q.created_date || 0);
      if (isNaN(d.getTime())) return;
      const key = format(d, 'yyyy-MM');
      if (idx[key]) {
        idx[key].revenue += q.subtotal || q.total || 0;
        idx[key].jobs += 1;
      }
    });
    const totalRevenue = months.reduce((s, m) => s + m.revenue, 0);
    const totalJobs = months.reduce((s, m) => s + m.jobs, 0);
    return { data: months, totalRevenue, totalJobs };
  }, [soldQuotes]);

  return (
    <div className="h-full rounded-2xl border border-slate-200/70 bg-white p-5 flex flex-col">
      <div className="flex items-start justify-between mb-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Revenue Trend</p>
          <p className="text-2xl font-bold text-slate-800 mt-1">{formatCurrency(totalRevenue)}</p>
          <p className="text-xs text-slate-400 mt-0.5">{totalJobs} sold · last 6 months</p>
        </div>
        <span className="p-2 rounded-xl bg-primary/10 text-primary"><DollarSign className="w-5 h-5" /></span>
      </div>
      <div className="flex-1 min-h-[220px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
            <defs>
              <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#F26522" stopOpacity={0.35} />
                <stop offset="100%" stopColor="#F26522" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#eef2f6" vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#94a3b8' }} />
            <YAxis tickFormatter={v => `$${Math.round(v / 1000)}k`} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#94a3b8' }} width={48} />
            <Tooltip
              formatter={(v) => [formatCurrency(v), 'Revenue']}
              contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', boxShadow: '0 10px 25px -10px rgba(15,23,42,0.25)', fontSize: 12 }}
              labelStyle={{ fontWeight: 600, color: '#334155' }}
            />
            <Area type="monotone" dataKey="revenue" stroke="#F26522" fill="url(#revGrad)" strokeWidth={2.5} dot={false} activeDot={{ r: 4, strokeWidth: 0 }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}