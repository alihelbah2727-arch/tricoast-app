import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import { changePct } from '@/lib/historicalLeadMetrics';

// One breakdown, historical beside current. Rows come from mergeSeries, so a
// label present in only one period still shows with a zero on the other side.
export default function BreakdownCompareCard({ title, description, rows = [], showChart = false, format = 'number' }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? rows : rows.slice(0, 10);
  const fmt = (value) =>
    format === 'currency' ? `$${Math.round(value).toLocaleString()}` : value.toLocaleString();
  const axisFmt = (value) =>
    format === 'currency' ? `$${Math.round(value / 1000)}k` : value;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
        {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {showChart && rows.length > 0 ? (
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={rows.slice(0, 8)} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={0} angle={-15} textAnchor="end" height={52} />
              <YAxis tick={{ fontSize: 11 }} allowDecimals={false} tickFormatter={axisFmt} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="historical" name="Historical" fill="#94a3b8" radius={[3, 3, 0, 0]} />
              <Bar dataKey="current" name="Current" fill="#F26522" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : null}

        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No leads in this period.</p>
        ) : (
          <div>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 pr-3 text-left font-medium">{title}</th>
                  <th className="py-2 px-3 text-right font-medium">Historical</th>
                  <th className="py-2 px-3 text-right font-medium">Current</th>
                  <th className="py-2 pl-3 text-right font-medium">Change</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => {
                  const pct = changePct(row.historical, row.current);
                  return (
                    <tr key={row.label} className="border-b last:border-0">
                      <td className="py-2 pr-3">{row.label}</td>
                      <td className="py-2 px-3 text-right tabular-nums text-muted-foreground">
                        {fmt(row.historical)}
                      </td>
                      <td className="py-2 px-3 text-right font-medium tabular-nums">
                        {fmt(row.current)}
                      </td>
                      <td
                        className={`py-2 pl-3 text-right tabular-nums ${
                          pct > 0 ? 'text-emerald-600' : pct < 0 ? 'text-red-600' : 'text-muted-foreground'
                        }`}
                      >
                        {pct > 0 ? '+' : ''}
                        {pct}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {rows.length > 10 ? (
              <button
                onClick={() => setExpanded((v) => !v)}
                className="mt-2 text-xs font-medium text-primary hover:underline"
              >
                {expanded ? 'Show top 10' : `Show all ${rows.length}`}
              </button>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  );
}