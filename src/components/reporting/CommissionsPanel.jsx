import React, { useMemo, useState } from 'react';
import { formatCurrency } from '@/lib/quoteUtils';
import { Card } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';

const COLORS = [
  '#f97316', '#3b82f6', '#10b981', '#8b5cf6', '#f59e0b',
  '#ef4444', '#06b6d4', '#84cc16', '#ec4899', '#6366f1',
];

export default function CommissionsPanel({ soldQuotes }) {
  const [selectedYear, setSelectedYear] = useState(() => String(new Date().getFullYear()));

  const availableYears = useMemo(() => {
    const years = new Set(soldQuotes.map(q => q.quote_date?.slice(0, 4)).filter(Boolean));
    return [...years].sort((a, b) => b - a);
  }, [soldQuotes]);

  // Build month × rep commission matrix
  const { monthlyData, reps } = useMemo(() => {
    const repSet = new Set();
    const monthMap = {}; // { '2025-01': { repName: amount } }

    soldQuotes.forEach(q => {
      if (!q.quote_date || q.quote_date.slice(0, 4) !== selectedYear) return;
      const month = q.quote_date.slice(0, 7); // 'YYYY-MM'
      const rep = q.sales_rep_name || 'Unknown';
      const commission = q.commission_amount || 0;
      repSet.add(rep);
      if (!monthMap[month]) monthMap[month] = {};
      monthMap[month][rep] = (monthMap[month][rep] || 0) + commission;
    });

    const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthlyData = Array.from({ length: 12 }, (_, i) => {
      const key = `${selectedYear}-${String(i + 1).padStart(2, '0')}`;
      const entry = { month: MONTH_LABELS[i], ...(monthMap[key] || {}) };
      return entry;
    });

    return { monthlyData, reps: [...repSet].sort() };
  }, [soldQuotes, selectedYear]);

  // Per-rep totals for the selected year
  const repTotals = useMemo(() => {
    const map = {};
    soldQuotes.forEach(q => {
      if (!q.quote_date || q.quote_date.slice(0, 4) !== selectedYear) return;
      const rep = q.sales_rep_name || 'Unknown';
      if (!map[rep]) map[rep] = { rep, total: 0, count: 0 };
      map[rep].total += q.commission_amount || 0;
      map[rep].count += 1;
    });
    return Object.values(map).sort((a, b) => b.total - a.total);
  }, [soldQuotes, selectedYear]);

  return (
    <div className="space-y-6">
      {/* Year filter */}
      <div className="flex items-center gap-3">
        <label className="text-sm text-muted-foreground">Year</label>
        <Select value={selectedYear} onValueChange={setSelectedYear}>
          <SelectTrigger className="w-32 h-9 text-sm"><SelectValue /></SelectTrigger>
          <SelectContent>
            {availableYears.map(y => <SelectItem key={y} value={y}>{y}</SelectItem>)}
            {!availableYears.includes(selectedYear) && (
              <SelectItem value={selectedYear}>{selectedYear}</SelectItem>
            )}
          </SelectContent>
        </Select>
      </div>

      {/* Monthly stacked bar chart */}
      <Card className="p-6">
        <h3 className="text-sm font-semibold mb-4">Monthly Commissions by Sales Rep — {selectedYear}</h3>
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={monthlyData} margin={{ left: 8, right: 8, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="month" tick={{ fontSize: 12 }} />
            <YAxis tickFormatter={v => `${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
            <Tooltip formatter={(v, name) => [formatCurrency(v), name]} />
            <Legend />
            {reps.map((rep, i) => (
              <Bar key={rep} dataKey={rep} stackId="a" fill={COLORS[i % COLORS.length]} radius={i === reps.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </Card>

      {/* Per-rep summary table */}
      <Card className="p-6">
        <h3 className="text-sm font-semibold mb-4">Commission Summary — {selectedYear}</h3>
        {repTotals.length === 0 ? (
          <p className="text-sm text-muted-foreground">No sold quotes found for {selectedYear}.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-2 pr-4 text-muted-foreground font-medium">Sales Rep</th>
                  <th className="text-right py-2 pr-4 text-muted-foreground font-medium">Deals Sold</th>
                  <th className="text-right py-2 text-muted-foreground font-medium">Total Commission</th>
                </tr>
              </thead>
              <tbody>
                {repTotals.map((r, i) => (
                  <tr key={r.rep} className={`border-b last:border-0 ${i % 2 === 0 ? '' : 'bg-muted/30'}`}>
                    <td className="py-2 pr-4 font-medium">{r.rep}</td>
                    <td className="py-2 pr-4 text-right text-muted-foreground">{r.count}</td>
                    <td className="py-2 text-right font-semibold text-primary">{formatCurrency(r.total)}</td>
                  </tr>
                ))}
                <tr className="border-t-2 font-bold">
                  <td className="py-2 pr-4">Total</td>
                  <td className="py-2 pr-4 text-right">{repTotals.reduce((s, r) => s + r.count, 0)}</td>
                  <td className="py-2 text-right text-primary">{formatCurrency(repTotals.reduce((s, r) => s + r.total, 0))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}