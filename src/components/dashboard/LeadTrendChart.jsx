import React, { useMemo } from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { format, subMonths, startOfMonth } from 'date-fns';
import { fr } from 'date-fns/locale';
import { TrendingUp } from 'lucide-react';
import { useLanguage } from '@/lib/LanguageContext';

// Mirrors RevenueTrendChart but tracks lead volume (new + sold) instead of revenue.
// Built for the data_admin role, whose dashboard is lead-centric and revenue-blind.
export default function LeadTrendChart({ leads = [] }) {
  const { t, isFrench } = useLanguage();
  const dateLocale = isFrench ? fr : undefined;
  const { data, totalNew, totalSold } = useMemo(() => {
    const months = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = startOfMonth(subMonths(now, i));
      months.push({ key: format(d, 'yyyy-MM'), label: format(d, 'MMM', { locale: dateLocale }), newLeads: 0, soldLeads: 0 });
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
  }, [leads, dateLocale]);

  return (
    <div className="exec-panel flex h-full flex-col border-t-[3px] border-t-[#17243a] p-6 sm:p-7">
      <div className="mb-3 flex items-start justify-between gap-4">
        <div>
          <p className="exec-label text-[#5b6577]">Lead Intake Trend</p>
          <p className="exec-head mt-3 text-[34px] leading-none tracking-tight text-[#17243a]">{t('dash.chart.newLeadsCount', { n: totalNew })}</p>
          <p className="mt-2 text-[13px] text-[#5b6577]">{t('dash.chart.soldLast6', { n: totalSold })}</p>
        </div>
        <span className="shrink-0 text-[#d95c2b]"><TrendingUp className="h-5 w-5" /></span>
      </div>
      <div className="min-h-[230px] flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <defs>
              <linearGradient id="leadGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#17243a" stopOpacity={0.18} />
                <stop offset="100%" stopColor="#17243a" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#e7dfd1" vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#5b6577' }} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#5b6577' }} width={32} />
            <Tooltip
              formatter={(v, name) => [v, name === 'soldLeads' ? 'Sold Leads' : 'New Leads']}
              contentStyle={{ borderRadius: 0, border: '1px solid #e7dfd1', boxShadow: '0 18px 36px -26px rgba(23,36,58,0.65)', fontSize: 12 }}
              labelStyle={{ fontWeight: 700, color: '#17243a' }}
            />
            <Area type="monotone" dataKey="newLeads" stroke="#17243a" fill="url(#leadGrad)" strokeWidth={2.5} dot={false} activeDot={{ r: 4, strokeWidth: 0 }} />
            <Area type="monotone" dataKey="soldLeads" stroke="#d95c2b" fill="#d95c2b22" strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 0 }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}