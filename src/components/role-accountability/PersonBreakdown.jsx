import React, { useState } from 'react';
import { ChevronRight, ChevronDown } from 'lucide-react';

function deriveHealth(metrics) {
  if (metrics.some(m => m.tone === 'bad' && Number(m.value) > 0)) return { health: 'behind', label: 'Behind' };
  if (metrics.some(m => m.tone === 'warn' && Number(m.value) > 0)) return { health: 'attention', label: 'Needs attention' };
  return { health: 'on-track', label: 'On track' };
}

const HEALTH_STYLES = {
  'on-track': 'bg-emerald-100 text-emerald-700 border-emerald-200',
  attention: 'bg-amber-100 text-amber-700 border-amber-200',
  behind: 'bg-red-100 text-red-700 border-red-200',
};

const CHIP = {
  good: 'border-emerald-200 bg-emerald-50/40 text-emerald-700',
  warn: 'border-amber-200 bg-amber-50/40 text-amber-700',
  bad: 'border-red-200 bg-red-50/40 text-red-700',
  neutral: 'border-slate-200 bg-white text-foreground',
};

/**
 * Generic per-person accountability grid. Each person card is collapsed by
 * default — click the header row to expand its metric chips. Receives
 * precomputed `rows` from the page; clicking a chip opens the drilldown sheet.
 */
export default function PersonBreakdown({ rows, onDrilldown }) {
  const [expanded, setExpanded] = useState(() => new Set());
  if (!rows || rows.length === 0) {
    return <p className="text-sm text-muted-foreground">No records to attribute yet.</p>;
  }
  const toggle = (key) => {
    setExpanded(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };
  return (
    <div className="space-y-3">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Per-person accountability</p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {rows.map((g, idx) => {
          const { health, label } = deriveHealth(g.metrics);
          const isBacklog = g.isBacklog;
          const cardKey = g.name + idx;
          const isOpen = expanded.has(cardKey);
          return (
            <div key={cardKey} className={`rounded-lg border overflow-hidden ${isBacklog ? 'border-dashed border-slate-300 bg-slate-50/50' : 'border-slate-200 bg-white'}`}>
              <button
                type="button"
                onClick={() => toggle(cardKey)}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-muted/40 transition-colors"
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  {isOpen
                    ? <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                    : <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />}
                  <span className="text-sm font-semibold text-foreground truncate">{g.name}</span>
                </span>
                {!isBacklog && (
                  <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${HEALTH_STYLES[health]}`}>{label}</span>
                )}
              </button>
              {isOpen && (
                <div className="grid grid-cols-3 gap-2 px-3.5 pb-3.5 pt-0.5">
                  {g.metrics.map(m => {
                    const clickable = onDrilldown && m.recs && m.recs.length > 0;
                    const Tag = clickable ? 'button' : 'div';
                    return (
                      <Tag
                        key={m.key}
                        type={clickable ? 'button' : undefined}
                        onClick={clickable ? () => onDrilldown(`${g.name} — ${m.label}`, m.type, m.recs) : undefined}
                        className={`rounded-md border px-2.5 py-2 text-left transition-all ${CHIP[m.tone] || CHIP.neutral} ${clickable ? 'cursor-pointer hover:ring-2 hover:ring-foreground/10' : ''}`}
                      >
                        <p className="text-[10px] font-medium leading-tight opacity-80">{m.label}</p>
                        <p className="text-lg font-bold tabular-nums leading-tight mt-0.5">{m.value}</p>
                      </Tag>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}