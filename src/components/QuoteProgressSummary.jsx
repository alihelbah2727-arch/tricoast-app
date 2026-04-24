import React from 'react';
import { Card } from '@/components/ui/card';

const STATUS_GROUPS = [
  { label: 'Draft', statuses: ['Draft'], color: 'bg-slate-400' },
  { label: 'In Progress', statuses: ['In-progress'], color: 'bg-amber-400' },
  { label: 'Sent', statuses: ['Sent'], color: 'bg-blue-400' },
  { label: 'Sold', statuses: ['Sold', 'Sold Paid in Full'], color: 'bg-emerald-400' },
];

export default function QuoteProgressSummary({ quotes }) {
  const total = quotes.length;
  if (total === 0) return null;

  const counts = STATUS_GROUPS.map(group => ({
    ...group,
    count: quotes.filter(q => group.statuses.includes(q.status)).length,
  }));

  return (
    <Card className="p-6 mb-6">
      <h2 className="text-sm font-semibold text-foreground mb-1">Quote Pipeline</h2>
      <p className="text-xs text-muted-foreground mb-5">{total} total quotes across all stages</p>

      <div className="space-y-3">
        {counts.map(({ label, count, color }) => {
          const pct = total > 0 ? Math.round((count / total) * 100) : 0;
          return (
            <div key={label}>
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <span className={`w-2.5 h-2.5 rounded-full ${color}`} />
                  <span className="text-sm font-medium">{label}</span>
                </div>
                <div className="flex items-center gap-2 text-sm">
                  <span className="text-muted-foreground">{count} quotes</span>
                  <span className="font-semibold w-10 text-right">{pct}%</span>
                </div>
              </div>
              <div className="h-2 bg-muted rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${color}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Stacked bar overview */}
      <div className="mt-5 h-3 rounded-full overflow-hidden flex">
        {counts.map(({ label, count, color }) => {
          const pct = total > 0 ? (count / total) * 100 : 0;
          return pct > 0 ? (
            <div
              key={label}
              className={`h-full ${color} transition-all duration-500`}
              style={{ width: `${pct}%` }}
              title={`${label}: ${count}`}
            />
          ) : null;
        })}
      </div>
    </Card>
  );
}