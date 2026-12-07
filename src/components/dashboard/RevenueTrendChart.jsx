import React, { useMemo } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { format, subMonths, startOfMonth } from 'date-fns';
import { fr } from 'date-fns/locale';
import { formatCurrency } from '@/lib/quoteUtils';
import { DollarSign } from 'lucide-react';
import { useLanguage } from '@/lib/LanguageContext';

export default function RevenueTrendChart({ soldQuotes = [] }) {
  const { t, isFrench } = useLanguage();
  const dateLocale = isFrench ? fr : undefined;
  const { data, totalRevenue, totalJobs } = useMemo(() => {
    const months = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = startOfMonth(subMonths(now, i));
      months.push({ key: format(d, 'yyyy-MM'), label: format(d, 'MMM', { locale: dateLocale }), revenue: 0, jobs: 0 });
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
  }, [soldQuotes, dateLocale]);

  return (
    <div className="exec-panel flex h-full flex-col border-t-[3px] border-t-[#17243a] p-6 sm:p-7">
      <div className="mb-3 flex items-start justify-between gap-4">
        <div>
          <p className="exec-label text-[#5b6577]">Revenue Trend</p>
          <p className="exec-head mt-3 text-[34px] leading-none tracking-tight text-[#17243a]">{formatCurrency(totalRevenue)}</p>
          <p className="mt-2 text-[13px] text-[#5b6577]">{t('dash.chart.soldLast6', { n: totalJobs })}</p>
        </div>
        <span className="shrink-0 text-[#d95c2b]"><DollarSign className="h-5 w-5" /></span>
      </div>
      <div className="min-h-[230px] flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
            <defs>
              <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#d95c2b" stopOpacity={0.35} />
                <stop offset="100%" stopColor="#d95c2b" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#e7dfd1" vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#5b6577' }} />
            <YAxis tickFormatter={v => `$${Math.round(v / 1000)}k`} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#5b6577' }} width={48} />
            <Tooltip
              formatter={(v) => [formatCurrency(v), 'Revenue']}
              contentStyle={{ borderRadius: 0, border: '1px solid #e7dfd1', boxShadow: '0 18px 36px -26px rgba(23,36,58,0.65)', fontSize: 12 }}
              labelStyle={{ fontWeight: 700, color: '#17243a' }}
            />
            <Area type="monotone" dataKey="revenue" stroke="#d95c2b" fill="url(#revGrad)" strokeWidth={2.5} dot={false} activeDot={{ r: 4, strokeWidth: 0 }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}