import React from 'react';
import {
  ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend, Area, AreaChart,
} from 'recharts';
import { Card } from '@/components/ui/card';

const COLORS = [
  '#ea580c', '#1e3a5f', '#0d9488', '#6366f1', '#eab308',
  '#ec4899', '#22c55e', '#a855f7', '#06b6d4', '#f43f5e',
  '#84cc16', '#f97316',
];

function formatCurrency(v) {
  if (v == null || isNaN(v)) return '$0';
  return new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD', maximumFractionDigits: 0 }).format(v);
}

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export default function MonthlyCommissionsChart({ monthlyData, reps, selectedYear, onSelectRep }) {
  // Build enhanced data with monthly total + cumulative
  const data = React.useMemo(() => {
    let cum = 0;
    return monthlyData.map(d => {
      const total = reps.reduce((s, r) => s + (d[r] || 0), 0);
      cum += total;
      return { ...d, total, cumulative: cum };
    });
  }, [monthlyData, reps]);

  return (
    <Card className="p-6">
      <div className="flex items-center justify-between mb-1">
        <h3 className="text-sm font-semibold">Monthly Commission Trend — {selectedYear}</h3>
      </div>
      <p className="text-xs text-muted-foreground mb-4">
        Stacked bars show commission per rep per month. The orange line tracks the monthly total, the teal area is cumulative for the year.
        {onSelectRep ? ' Click a rep segment to filter the table below.' : ''}
      </p>

      <ResponsiveContainer width="100%" height={340}>
        <ComposedChart data={data} margin={{ left: 4, right: 16, bottom: 0, top: 8 }}>
          <defs>
            <linearGradient id="cumulativeGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0d9488" stopOpacity={0.25} />
              <stop offset="100%" stopColor="#0d9488" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.5} />
          <XAxis dataKey="month" tick={{ fontSize: 12 }} dy={6} />
          <YAxis
            yAxisId="left"
            tickFormatter={v => `${(v / 1000).toFixed(0)}k`}
            tick={{ fontSize: 11 }}
            width={48}
          />
          <YAxis
            yAxisId="right"
            orientation="right"
            tickFormatter={v => `${(v / 1000).toFixed(0)}k`}
            tick={{ fontSize: 11 }}
            width={48}
          />
          <Tooltip
            contentStyle={{
              borderRadius: '0.5rem',
              border: '1px solid hsl(var(--border))',
              background: 'hsl(var(--card))',
              fontSize: '12px',
              boxShadow: '0 4px 12px rgba(0,0,0,0.12)',
            }}
            formatter={(value, name) => {
              if (name === 'Cumulative' || name === 'Monthly Total') return [formatCurrency(value), name];
              return [formatCurrency(value), name];
            }}
          />
          <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} iconType="circle" />

          {/* Per-rep stacked bars */}
          {reps.map((rep, i) => (
            <Bar
              key={rep}
              yAxisId="left"
              dataKey={rep}
              stackId="reps"
              fill={COLORS[i % COLORS.length]}
              radius={i === reps.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
              onClick={onSelectRep ? () => onSelectRep(rep) : undefined}
              style={{ cursor: onSelectRep ? 'pointer' : 'default' }}
              maxBarSize={48}
            />
          ))}

          {/* Monthly total trend line */}
          <Line
            yAxisId="right"
            type="monotone"
            dataKey="total"
            name="Monthly Total"
            stroke="#ea580c"
            strokeWidth={2.5}
            dot={{ r: 3, fill: '#ea580c' }}
            activeDot={{ r: 5 }}
            legendType="circle"
          />

          {/* Cumulative area */}
          <Area
            yAxisId="right"
            type="monotone"
            dataKey="cumulative"
            name="Cumulative"
            stroke="#0d9488"
            strokeWidth={1.5}
            strokeDasharray="4 3"
            fill="url(#cumulativeGrad)"
            dot={false}
            legendType="circle"
          />
        </ComposedChart>
      </ResponsiveContainer>
    </Card>
  );
}