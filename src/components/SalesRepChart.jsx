import React from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { Card } from '@/components/ui/card';
import { formatCurrency } from '@/lib/quoteUtils';

const PENDING_STATUSES = ['Draft', 'In-progress', 'Sent'];
const SOLD_STATUSES = ['Sold', 'Sold Paid in Full'];

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-card border border-border rounded-lg shadow-lg p-3 text-sm">
      <p className="font-semibold mb-2">{label}</p>
      {payload.map(p => (
        <div key={p.name} className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: p.fill }} />
          <span className="text-muted-foreground">{p.name}:</span>
          <span className="font-medium">{formatCurrency(p.value)}</span>
        </div>
      ))}
    </div>
  );
};

export default function SalesRepChart({ quotes, isSalesRep }) {
  // Build per-rep data
  const repMap = {};
  quotes.forEach(q => {
    const rep = q.sales_rep_name || 'Unassigned';
    if (!repMap[rep]) repMap[rep] = { rep, totalSales: 0, pendingQuotes: 0 };
    if (SOLD_STATUSES.includes(q.status)) {
      repMap[rep].totalSales += q.total || 0;
    } else if (PENDING_STATUSES.includes(q.status)) {
      repMap[rep].pendingQuotes += q.total || 0;
    }
  });

  const data = Object.values(repMap).sort((a, b) => b.totalSales - a.totalSales);

  if (data.length === 0) return null;

  const title = isSalesRep ? 'My Quote Pipeline' : 'Sales by Rep';
  const subtitle = isSalesRep
    ? 'Your total sold vs. pending pipeline value'
    : 'Total sold vs. pending pipeline value per sales representative';

  return (
    <Card className="p-6 mb-6">
      <h2 className="text-sm font-semibold text-foreground mb-1">{title}</h2>
      <p className="text-xs text-muted-foreground mb-5">{subtitle}</p>
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={data} margin={{ top: 4, right: 8, left: 8, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis
            dataKey="rep"
            tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tickFormatter={v => `$${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
            tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
            axisLine={false}
            tickLine={false}
            width={56}
          />
          <Tooltip content={<CustomTooltip />} cursor={{ fill: 'hsl(var(--muted))', opacity: 0.5 }} />
          <Legend
            iconType="circle"
            iconSize={8}
            wrapperStyle={{ fontSize: 12, paddingTop: 12 }}
          />
          <Bar dataKey="totalSales" name="Total Sold" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
          <Bar dataKey="pendingQuotes" name="Pending Pipeline" fill="hsl(var(--secondary))" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </Card>
  );
}