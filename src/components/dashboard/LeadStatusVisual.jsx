import React, { useMemo } from 'react';
import { TrendingUp } from 'lucide-react';

const STATUS_META = [
  { key: 'New', bg: 'bg-[#d95c2b]', text: 'text-[#d95c2b]' },
  { key: 'In Progress', bg: 'bg-[#17243a]', text: 'text-[#17243a]' },
  { key: 'On Hold', bg: 'bg-[#c9a24a]', text: 'text-[#c9a24a]' },
  { key: 'Pending', bg: 'bg-[#8a8f99]', text: 'text-[#8a8f99]' },
];

export default function LeadStatusVisual({ leads = [] }) {
  const counts = useMemo(() => {
    const map = { 'New': 0, 'In Progress': 0, 'On Hold': 0, 'Pending': 0 };
    leads.forEach(l => { if (l.status in map) map[l.status]++; });
    return map;
  }, [leads]);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  return (
    <div className="exec-panel flex h-full flex-col border-t-[3px] border-t-[#17243a] p-6 sm:p-7">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <p className="exec-label text-[#5b6577]">Pipeline by Status</p>
          <p className="exec-head mt-3 text-[34px] leading-none tracking-tight text-[#17243a]">{total}</p>
          <p className="mt-2 text-[13px] text-[#5b6577]">active leads</p>
        </div>
        <span className="shrink-0 text-[#d95c2b]"><TrendingUp className="h-5 w-5" /></span>
      </div>

      {total === 0 ? (
        <div className="flex flex-1 items-center justify-center">
          <p className="text-[13px] text-[#5b6577]">No active leads.</p>
        </div>
      ) : (
        <>
          <div className="mb-5 flex h-[14px] w-full overflow-hidden bg-[#e7dfd1]">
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
                  <p className="truncate text-[12px] text-[#5b6577]">{s.key}</p>
                  <p className={`exec-head text-[16px] leading-none ${s.text}`}>{counts[s.key]}</p>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}