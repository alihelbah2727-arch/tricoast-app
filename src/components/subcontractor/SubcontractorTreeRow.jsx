import React from 'react';
import { format } from 'date-fns';
import { Wrench, ShieldAlert, CalendarRange } from 'lucide-react';
import { getJobStartDate, isJobCompleted, hasScopeChanged } from '@/lib/subcontractorJobBuckets';

const STATE_STYLES = {
  completed: { label: 'Completed', className: 'bg-emerald-100 text-emerald-700' },
  pending: { label: 'Pending', className: 'bg-amber-100 text-amber-700' },
  active: { label: 'Active', className: 'bg-orange-100 text-orange-700' },
};

function jobState(quote, tasks, archivedIds) {
  if (isJobCompleted(quote, tasks, archivedIds)) return 'completed';
  if (!quote.job_accepted_by_contractor) return 'pending';
  return 'active';
}

/**
 * One job row inside the Subcontractor Hub tree. Compact by design: the tree
 * only helps you pick a job — the full detail lives in the workspace beside it.
 */
export default function SubcontractorTreeRow({
  quote,
  tasks = [],
  contractorName,
  afsChangeQuoteIds,
  archivedIds = new Set(),
  active = false,
  onSelect,
  onViewGantt,
}) {
  const state = STATE_STYLES[jobState(quote, tasks, archivedIds)];
  const start = getJobStartDate(quote);
  const nameNorm = contractorName?.toLowerCase();
  const trades = Object.entries(quote.trade_contractors || {})
    .filter(([, name]) => name && name.toLowerCase() === nameNorm)
    .map(([trade]) => trade);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect?.(quote)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect?.(quote);
        }
      }}
      title="Open this job"
      className={`group flex items-start gap-2 rounded-md px-2 py-1.5 cursor-pointer transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-ring ${
        active ? 'bg-teal-50 ring-1 ring-teal-300' : 'hover:bg-muted/50'
      }`}
    >
      <div className="flex flex-col items-center justify-center w-9 shrink-0 pt-0.5">
        <span className="text-[9px] font-semibold text-muted-foreground uppercase leading-none">
          {start ? format(start, 'MMM') : '—'}
        </span>
        <span className="text-sm font-bold text-foreground leading-tight">
          {start ? format(start, 'd') : '–'}
        </span>
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="font-mono text-[11px] font-bold text-orange-600">{quote.quote_number}</span>
          <span className="text-xs font-semibold text-foreground truncate">{quote.customer_name}</span>
          {hasScopeChanged(quote, afsChangeQuoteIds) && (
            <span
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[9px] font-semibold bg-rose-100 text-rose-700 border border-rose-200 shrink-0"
              title="Scope changed after the job was sold — after-sold notes were updated or an AFS change order was raised."
            >
              <ShieldAlert className="w-2.5 h-2.5" /> Changed
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
          {trades.map(trade => (
            <span key={trade} className="flex items-center gap-0.5 text-[10px] text-muted-foreground">
              <Wrench className="w-2.5 h-2.5" />{trade}
            </span>
          ))}
          {quote.renovation_type && (
            <span className="text-[10px] text-muted-foreground truncate">{quote.renovation_type}</span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0 pt-0.5">
        <span className={`text-[9px] font-semibold px-1.5 py-0.5 rounded-full ${state.className}`}>
          {state.label}
        </span>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onViewGantt?.(quote); }}
          title="View this job's Gantt schedule"
          className="p-1 rounded text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-muted hover:text-orange-600 transition-opacity"
        >
          <CalendarRange className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}