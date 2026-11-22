import React from 'react';
import { format } from 'date-fns';
import { MapPin, Wrench, ShieldAlert, CalendarRange } from 'lucide-react';
import { getJobStartDate, isJobCompleted, hasScopeChanged } from '@/lib/subcontractorJobBuckets';

const STATE_STYLES = {
  completed: { label: 'Completed', className: 'bg-emerald-100 text-emerald-700' },
  pending: { label: 'Pending acceptance', className: 'bg-amber-100 text-amber-700' },
  active: { label: 'Active', className: 'bg-orange-100 text-orange-700' },
};

function jobState(quote, tasks, archivedIds) {
  if (isJobCompleted(quote, tasks, archivedIds)) return 'completed';
  if (!quote.job_accepted_by_contractor) return 'pending';
  return 'active';
}

export default function SubcontractorJobRow({ quote, tasks = [], contractorName, afsChangeQuoteIds, archivedIds = new Set(), onSelect, onViewGantt }) {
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
      title="Open job details"
      className="w-full text-left flex items-center gap-4 px-5 py-3.5 hover:bg-slate-50 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-300"
    >
      <div className="flex flex-col items-center justify-center w-14 shrink-0">
        <span className="text-xs font-semibold text-slate-400 uppercase">
          {start ? format(start, 'MMM') : '—'}
        </span>
        <span className="text-xl font-bold text-slate-800 leading-none">
          {start ? format(start, 'd') : '–'}
        </span>
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-mono text-xs font-bold text-orange-600">{quote.quote_number}</span>
          <span className="text-sm font-semibold text-slate-800 truncate">{quote.customer_name}</span>
          {quote.renovation_type && (
            <span className="text-xs text-slate-400 truncate hidden sm:inline">{quote.renovation_type}</span>
          )}
          {hasScopeChanged(quote, afsChangeQuoteIds) && (
            <span
              className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-100 text-rose-700 border border-rose-200 shrink-0"
              title="Scope changed after the job was sold — after-sold notes were updated or an AFS change order was raised. Check the current scope before starting."
            >
              <ShieldAlert className="w-3 h-3" /> Scope Changed
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 mt-0.5 flex-wrap">
          {trades.map(trade => (
            <span key={trade} className="flex items-center gap-1 text-xs text-slate-500">
              <Wrench className="w-3 h-3" />{trade}
            </span>
          ))}
          {quote.customer_address && (
            <span className="flex items-center gap-1 text-xs text-slate-400 truncate">
              <MapPin className="w-3 h-3" />{quote.customer_address}
            </span>
          )}
        </div>
      </div>
      <span className={`text-xs font-medium px-2.5 py-1 rounded-full shrink-0 ${state.className}`}>
        {state.label}
      </span>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onViewGantt?.(quote); }}
        title="View this job's Gantt schedule"
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:border-orange-300 hover:bg-orange-50 hover:text-orange-600 transition-colors shrink-0"
      >
        <CalendarRange className="w-3.5 h-3.5" /> Gantt
      </button>
    </div>
  );
}