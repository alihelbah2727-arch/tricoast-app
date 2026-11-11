import React from 'react';
import { format } from 'date-fns';
import { MapPin, Wrench, X, Package, ShieldAlert } from 'lucide-react';
import { getJobStartDate, isJobCompleted, hasScopeChanged } from '@/lib/subcontractorJobBuckets';

const STATE_STYLES = {
  completed: { label: 'Completed', className: 'bg-emerald-100 text-emerald-700' },
  pending: { label: 'Pending acceptance', className: 'bg-amber-100 text-amber-700' },
  active: { label: 'Active', className: 'bg-orange-100 text-orange-700' },
};

function jobState(quote, tasks) {
  if (isJobCompleted(quote, tasks)) return 'completed';
  if (!quote.job_accepted_by_contractor) return 'pending';
  return 'active';
}

export default function SubcontractorJobsList({ jobs = [], tasks = [], contractorName, afsChangeQuoteIds = new Set(), filterLabel, onClear, onSelectJob }) {
  const nameNorm = contractorName?.toLowerCase();

  return (
    <section>
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <span className="h-4 w-1 rounded-full bg-gradient-to-b from-orange-400 to-emerald-400" />
        <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider">My Work</h2>
        <span className="text-xs text-slate-400">{jobs.length} job{jobs.length !== 1 ? 's' : ''}</span>
        {filterLabel && (
          <button
            type="button"
            onClick={onClear}
            className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-slate-800 text-white text-xs font-semibold px-3 py-1 hover:bg-slate-700 transition-colors"
            title="Clear filter"
          >
            {filterLabel}
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {jobs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
          <Package className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-600">
            {filterLabel ? `No ${filterLabel.toLowerCase()} right now` : 'No jobs assigned yet'}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            {filterLabel ? 'Clear the filter to see all of your jobs.' : 'Jobs assigned to you will appear here.'}
          </p>
          {filterLabel && (
            <button
              type="button"
              onClick={onClear}
              className="mt-4 text-xs font-semibold text-slate-700 underline underline-offset-2 hover:text-slate-900"
            >
              Show all jobs
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200/70 bg-white overflow-hidden">
          {jobs.map((q, i) => {
            const state = STATE_STYLES[jobState(q, tasks)];
            const start = getJobStartDate(q);
            const trades = Object.entries(q.trade_contractors || {})
              .filter(([, name]) => name && name.toLowerCase() === nameNorm)
              .map(([trade]) => trade);
            return (
              <button
                type="button"
                key={q.id}
                onClick={() => onSelectJob?.(q)}
                title="Open job details"
                className={`w-full text-left flex items-center gap-4 px-5 py-3.5 hover:bg-slate-50 transition-colors ${i !== 0 ? 'border-t border-slate-100' : ''}`}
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
                    <span className="font-mono text-xs font-bold text-orange-600">{q.quote_number}</span>
                    <span className="text-sm font-semibold text-slate-800 truncate">{q.customer_name}</span>
                    {q.renovation_type && (
                      <span className="text-xs text-slate-400 truncate hidden sm:inline">{q.renovation_type}</span>
                    )}
                    {hasScopeChanged(q, afsChangeQuoteIds) && (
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
                    {q.customer_address && (
                      <span className="flex items-center gap-1 text-xs text-slate-400 truncate">
                        <MapPin className="w-3 h-3" />{q.customer_address}
                      </span>
                    )}
                  </div>
                </div>
                <span className={`text-xs font-medium px-2.5 py-1 rounded-full shrink-0 ${state.className}`}>
                  {state.label}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}