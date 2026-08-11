import React, { useMemo } from 'react';
import { TrendingUp } from 'lucide-react';

const STATUS_META = [
  { key: 'New', bg: 'bg-emerald-500', text: 'text-emerald-700' },
  { key: 'In Progress', bg: 'bg-blue-500', text: 'text-blue-700' },
  { key: 'On Hold', bg: 'bg-amber-500', text: 'text-amber-700' },
  { key: 'Pending', bg: 'bg-slate-500', text: 'text-slate-700' },
];

export default function LeadStatusVisual({ leads = [] }) {
  const counts = useMemo(() => {
    const map = { 'New': 0, 'In Progress': 0, 'On Hold': 0, 'Pending': 0 };
    leads.forEach(l => { if (l.status in map) map[l.status]++; });
    return map;
  }, [leads]);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <div className="h-full rounded-2xl border border-slate-200/70 bg-white p-5 flex flex-col">
      <div className="flex items-start justify-between mb-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Pipeline by Status</p>
          <p className="text-2xl font-bold text-slate-800 mt-1">{total}</p>
          <p className="text-xs text-slate-400 mt-0.5">active leads</p>
        </div>
        <span className="p-2 rounded-xl bg-blue-100 text-blue-700"><TrendingUp className="w-5 h-5" /></span>
      </div>

      {total === 0 ? (
        <div className="flex-1 flex items-center justify-center">
          <p className="text-sm text-slate-400">No active leads.</p>
        </div>
      ) : (
        <>
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100 mb-5 ring-1 ring-inset ring-slate-200/60">
            {STATUS_META.map(s => {
              const c = counts[s.key];
              if (!c) return null;
              return <div key={s.key} className={`${s.bg} transition-all`} style={{ width: `${(c / total) * 100}%` }} title={`${s.key}: ${c}`} />;
            })}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {STATUS_META.map(s => (
              <div key={s.key} className="flex items-center gap-2.5">
                <span className={`h-2.5 w-2.5 rounded-full ${s.bg}`} />
                <div className="min-w-0">
                  <p className="text-xs text-slate-500 truncate">{s.key}</p>
                  <p className={`text-sm font-bold ${s.text}`}>{counts[s.key]}</p>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}