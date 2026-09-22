import React from 'react';
import { AlertTriangle, FileWarning, ShieldCheck, ChevronRight } from 'lucide-react';
import { getConflictReasons, getJobStartDate } from '@/lib/schedulingCascade';

const REASON_META = {
  scope_change: { icon: FileWarning, tone: 'text-amber-700 bg-amber-50 border-amber-200' },
  acceptance_unverified: { icon: ShieldCheck, tone: 'text-rose-700 bg-rose-50 border-rose-200' },
};

function fmtDate(ds) {
  if (!ds) return '—';
  const d = new Date(ds + 'T12:00:00');
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function ConflictsSummaryPanel({ rows, onOpen }) {
  const conflicted = rows.filter(q => {
    // Re-derive reasons here so the panel stays accurate even if the grid's
    // conflict set was computed slightly differently.
    try { return getConflictReasons(q).length > 0; } catch { return false; }
  });

  if (conflicted.length === 0) return null;

  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50/40 p-3.5 mb-4">
      <div className="flex items-center gap-1.5 mb-3 text-sm font-semibold text-amber-800">
        <AlertTriangle className="w-4 h-4" />
        {conflicted.length} Job{conflicted.length !== 1 ? 's' : ''} With Conflicts
      </div>
      <ul className="space-y-2">
        {conflicted.map(q => {
          const reasons = getConflictReasons(q);
          const startDate = getJobStartDate(q);
          return (
            <li key={q.id} className="rounded-lg border border-amber-200 bg-white p-2.5">
              <button
                type="button"
                onClick={() => onOpen?.(q)}
                className="flex items-center gap-2 w-full text-left group"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-foreground truncate">
                      {q.customer_name || 'Unknown customer'}
                    </span>
                    {q.quote_number && (
                      <span className="text-[11px] text-muted-foreground font-mono">{q.quote_number}</span>
                    )}
                    {startDate && (
                      <span className="text-[11px] text-muted-foreground">· starts {fmtDate(startDate)}</span>
                    )}
                    {q.sales_rep_name && (
                      <span className="text-[11px] text-muted-foreground">· {q.sales_rep_name}</span>
                    )}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {reasons.map(r => {
                      const meta = REASON_META[r.key] || { icon: AlertTriangle, tone: 'text-amber-700 bg-amber-50 border-amber-200' };
                      const Icon = meta.icon;
                      return (
                        <span key={r.key} className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-medium ${meta.tone}`}>
                          <Icon className="w-3 h-3 shrink-0" />
                          <span>{r.label}</span>
                        </span>
                      );
                    })}
                  </div>
                  {reasons.map(r => r.detail ? (
                    <p key={`${r.key}-d`} className="mt-1 text-[11px] text-muted-foreground leading-snug">
                      {r.detail}
                    </p>
                  ) : null)}
                </div>
                <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-foreground shrink-0" />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}