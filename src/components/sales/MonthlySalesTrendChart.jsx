import React from 'react';
import { Card } from '@/components/ui/card';
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Legend
} from 'recharts';
import { TrendingUp } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export default function MonthlySalesTrendChart({ allSoldQuotes, filteredSoldQuotes }) {
  // Build last 12 months of data
  const monthlyData = React.useMemo(() => {
    const now = new Date();
    const months = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      months.push({
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        label: `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear() !== now.getFullYear() ? d.getFullYear() : ''}`.trim(),
        revenue: 0,
        deals: 0,
      });
    }

    (filteredSoldQuotes || []).forEach(q => {
      const date = q.quote_date || q.updated_date || q.created_date;
      if (!date) return;
      const d = new Date(date);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const month = months.find(m => m.key === key);
      if (month) {
        month.revenue += q.subtotal || q.total || 0;
        month.deals += 1;
      }
    });

    return months;
  }, [filteredSoldQuotes]);

  const totalRevenue = monthlyData.reduce((s, m) => s + m.revenue, 0);
  const totalDeals = monthlyData.reduce((s, m) => s + m.deals, 0);
  const bestMonth = monthlyData.reduce((best, m) => m.revenue > best.revenue ? m : best, { revenue: 0, label: '—' });

  return (
    <div className="space-y-4">
      {/* Summary pills */}
      <div className="flex flex-wrap gap-3">
        {[
          { label: 'Total Revenue (12mo)', value: formatCurrency(totalRevenue), color: 'text-emerald-600' },
          { label: 'Total Deals Closed', value: totalDeals, color: 'text-blue-600' },
          { label: 'Best Month', value: bestMonth.label, color: 'text-purple-600' },
          { label: 'Avg / Month', value: formatCurrency(totalRevenue / 12), color: 'text-amber-600' },
        ].map(s => (
          <div key={s.label} className="bg-muted/40 rounded-lg px-4 py-2.5 flex flex-col">
            <span className="text-xs text-muted-foreground">{s.label}</span>
            <span className={`text-base font-bold ${s.color}`}>{s.value}</span>
          </div>
        ))}
      </div>

      {/* Revenue Area Chart */}
      <Card className="overflow-hidden">
        <div className="px-5 py-3.5 border-b flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-emerald-600" />
          <h2 className="font-semibold text-sm">Monthly Revenue Trend (Last 12 Months)</h2>
        </div>
        <div className="p-4">
          {totalRevenue === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-10">No sold quotes found for the selected filters.</p>
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={monthlyData} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} axisLine={false} tickLine={false} width={48} />
                <Tooltip formatter={(v, name) => [name === 'revenue' ? formatCurrency(v) : v, name === 'revenue' ? 'Revenue' : 'Deals']} contentStyle={{ borderRadius: '8px', fontSize: 12 }} />
                <Area type="monotone" dataKey="revenue" stroke="#10b981" strokeWidth={2} fill="url(#revGrad)" dot={{ r: 3, fill: '#10b981' }} activeDot={{ r: 5 }} name="revenue" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </Card>

      {/* Deals Closed Bar Chart */}
      <Card className="overflow-hidden">
        <div className="px-5 py-3.5 border-b flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-blue-600" />
          <h2 className="font-semibold text-sm">Deals Closed by Month</h2>
        </div>
        <div className="p-4">
          {totalDeals === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-10">No closed deals found for the selected filters.</p>
          ) : (
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={monthlyData} barCategoryGap="30%" margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} axisLine={false} tickLine={false} width={28} />
                <Tooltip formatter={v => [v, 'Deals Closed']} contentStyle={{ borderRadius: '8px', fontSize: 12 }} />
                <Bar dataKey="deals" fill="#3b82f6" radius={[4, 4, 0, 0]} name="deals" />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </Card>
    </div>
  );
}