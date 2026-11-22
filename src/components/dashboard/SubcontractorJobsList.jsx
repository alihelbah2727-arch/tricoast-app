import React, { useMemo } from 'react';
import { X, Package, MapPin } from 'lucide-react';
import SubcontractorJobRow from '@/components/dashboard/SubcontractorJobRow';
import { groupJobsByTerritory } from '@/lib/subcontractorTerritories';

export default function SubcontractorJobsList({ jobs = [], tasks = [], contractorName, afsChangeQuoteIds = new Set(), archivedIds = new Set(), filterLabel, onClear, onSelectJob, onViewGantt, filters, hasQueryFilters = false }) {
  // Flat grouped list: one heading per territory (derived from the job address),
  // with that territory's jobs listed underneath in date order.
  const territoryGroups = useMemo(() => groupJobsByTerritory(jobs), [jobs]);

  return (
    <section>
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <span className="h-4 w-1 rounded-full bg-gradient-to-b from-orange-400 to-emerald-400" />
        <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider">My Work</h2>
        <span className="text-xs text-slate-400">
          {jobs.length} job{jobs.length !== 1 ? 's' : ''}
          {territoryGroups.length > 0 && ` · ${territoryGroups.length} territor${territoryGroups.length !== 1 ? 'ies' : 'y'}`}
        </span>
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

      {filters}

      {jobs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-10 text-center">
          <Package className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-600">
            {filterLabel
              ? `No ${filterLabel.toLowerCase()} right now`
              : hasQueryFilters ? 'No jobs match your filters' : 'No jobs assigned yet'}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            {filterLabel || hasQueryFilters
              ? 'Clear the filter to see all of your jobs.'
              : 'Jobs assigned to you will appear here.'}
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
          {territoryGroups.map((group, gi) => (
            <div key={group.territory} className={gi !== 0 ? 'border-t border-slate-200' : ''}>
              {/* Territory heading */}
              <div className="flex items-center gap-2 px-5 py-2 bg-slate-50/80 border-b border-slate-100">
                <MapPin className="w-3.5 h-3.5 text-orange-500" />
                <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">{group.territory}</h3>
                <span className="text-[11px] font-medium text-slate-400">
                  {group.jobs.length} job{group.jobs.length !== 1 ? 's' : ''}
                </span>
              </div>
              {/* Jobs in this territory, flat */}
              <div className="divide-y divide-slate-100">
                {group.jobs.map(job => (
                  <SubcontractorJobRow
                    key={job.id}
                    quote={job}
                    tasks={tasks}
                    contractorName={contractorName}
                    afsChangeQuoteIds={afsChangeQuoteIds}
                    archivedIds={archivedIds}
                    onSelect={onSelectJob}
                    onViewGantt={onViewGantt}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}