import React, { useState, useMemo } from 'react';
import { Card } from '@/components/ui/card';
import { formatCurrency } from '@/lib/quoteUtils';
import { format, startOfMonth, subMonths } from 'date-fns';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const COLORS = ['#F26522', '#1B2A4A', '#10b981', '#3b82f6', '#8b5cf6', '#f59e0b', '#ec4899', '#06b6d4'];

export default function CommissionsByRepChart({ quotes }) {
  const now = new Date();
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = subMonths(now, 11 - i);
    return { label: format(d, 'MMM yyyy'), value: format(d, 'yyyy-MM') };
  });

  const [selectedMonth, setSelectedMonth] = useState(format(now, 'yyyy-MM'));

  const data = useMemo(() => {
    const soldQuotes = quotes.filter(q =>
      (q.status === 'Sold' || q.status === 'Sold Paid in Full') &&
      q.quote_date &&
      q.quote_date.slice(0, 7) === selectedMonth
    );

    const map = {};
    soldQuotes.forEach(q => {
      const rep = q.sales_rep_name || 'Unknown';
      if (!map[rep]) map[rep] = { rep, commission: 0, deals: 0 };
      map[rep].commission += q.commission_amount || 0;
      map[rep].deals += 1;
    });

    return Object.values(map).sort((a, b) => b.commission - a.commission);
  }, [quotes, selectedMonth]);

  const totalCommission = data.reduce((s, d) => s + d.commission, 0);

  return (
    <Card className="p-6 mb-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Commissions by Sales Rep</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Total: <span className="font-semibold text-foreground">{formatCurrency(totalCommission)}</span>
            {data.length > 0 && ` across ${data.length} rep${data.length !== 1 ? 's' : ''}`}
          </p>
        </div>
        <Select value={selectedMonth} onValueChange={setSelectedMonth}>
          <SelectTrigger className="w-[160px] h-9">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {months.map(m => (
              <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {data.length === 0 ? (
        <div className="text-center py-8 text-sm text-muted-foreground">No sold quotes for this month.</div>
      ) : (
        <>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={data} margin={{ left: 8, right: 16, top: 4 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="rep" tick={{ fontSize: 11 }} />
              <YAxis tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
              <Tooltip formatter={(v) => formatCurrency(v)} labelFormatter={(l) => `Rep: ${l}`} />
              <Bar dataKey="commission" radius={[4, 4, 0, 0]}>
                {data.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>

          <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {data.map((d, i) => (
              <div key={d.rep} className="bg-muted/40 rounded-lg px-3 py-2 text-xs">
                <div className="flex items-center gap-1.5 mb-1">
                  <div className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: COLORS[i % COLORS.length] }} />
                  <span className="font-medium truncate">{d.rep}</span>
                </div>
                <div className="font-bold text-sm text-foreground">{formatCurrency(d.commission)}</div>
                <div className="text-muted-foreground">{d.deals} deal{d.deals !== 1 ? 's' : ''}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}