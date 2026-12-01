import React from 'react';
import { SlidersHorizontal, X, Tag } from 'lucide-react';
import { LEAD_SOURCE_GROUPS } from '@/lib/leadSourceGroups';
import { useLanguage } from '@/lib/LanguageContext';

// Compact, always-visible filter strip that sits directly under the global
// search bar on the Sales dashboard. It shows the quick filters most relevant
// to the active tab's record type (leads vs. quotes) and drives lifted state in
// SalesDashboard, which forwards the selection down to the active tab so the
// list filters live. The richer per-tab filter bars (LeadsGlobalFilters /
// QuotesFilterBar) remain available below for advanced filtering.

const LEAD_STATUSES = ['All', 'New', 'In Progress', 'On Hold', 'Pending', 'Lost', 'Sold', 'No Opportunity'];
const QUOTE_STATUSES = ['All', 'New', 'Pending', 'Sent', 'Sold', 'Sold Paid in Full'];

const pillClass = (isActive) => `px-2.5 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap sm:px-3 sm:text-xs transition-[background-color,color,border-color,box-shadow] border ${
  isActive
    ? 'bg-[#e65f2e] text-white border-[#e65f2e] shadow-[0_3px_10px_rgba(230,95,46,.3)]'
    : 'bg-white text-[#6d675c] border-[#ddd4c7] hover:text-[#25231f] hover:border-[#e65f2e]/40'
}`;

export default function SalesGlobalFilters({ scope, status, onStatusChange, sourceGroup, onSourceGroupChange }) {
  const { label } = useLanguage();

  // Only leads and quotes have a quick-filter strip today; other tabs render
  // nothing here so the search strip stays clean.
  if (scope !== 'lead' && scope !== 'quote') return null;

  const statuses = scope === 'lead' ? LEAD_STATUSES : QUOTE_STATUSES;
  const active = status && status !== 'All';
  // Source groups describe where a lead came from, so they only apply to the
  // lead strip (quotes inherit their origin from the lead, not their own field).
  const showSources = scope === 'lead';

  return (
    <div className="flex flex-col gap-1.5 px-3 pb-3 pt-1 border-t border-[#ece4d6] sm:gap-2 sm:px-4 sm:pb-3.5">
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 text-[11px] text-[#8a8275] font-bold uppercase tracking-wide shrink-0">
          <SlidersHorizontal className="w-3 h-3" />
          {label('Filter')}
        </div>
        <div className="-mx-1 flex flex-nowrap gap-1.5 overflow-x-auto px-1 pb-0.5 md:flex-wrap md:overflow-visible md:px-0 md:pb-0">
          {statuses.map(s => {
            const isActive = status === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => onStatusChange?.(s)}
                className={pillClass(isActive)}
              >
                {label(s)}
              </button>
            );
          })}
        </div>
        {active && (
          <button
            type="button"
            onClick={() => onStatusChange?.('All')}
            className="flex items-center gap-1 text-xs text-[#8a8275] hover:text-[#e65f2e] font-semibold transition-colors"
          >
            <X className="w-3 h-3" /> {label('Clear')}
          </button>
        )}
      </div>

      {showSources && (
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-[11px] text-[#8a8275] font-bold uppercase tracking-wide shrink-0">
            <Tag className="w-3 h-3" />
            {label('Source')}
          </div>
          <div className="-mx-1 flex flex-nowrap gap-1.5 overflow-x-auto px-1 pb-0.5 md:flex-wrap md:overflow-visible md:px-0 md:pb-0">
            {[{ key: 'all', label: 'All sources' }, ...LEAD_SOURCE_GROUPS].map(g => (
              <button
                key={g.key}
                type="button"
                onClick={() => onSourceGroupChange?.(g.key)}
                aria-pressed={(sourceGroup || 'all') === g.key}
                className={pillClass((sourceGroup || 'all') === g.key)}
              >
                {label(g.label)}
              </button>
            ))}
          </div>
          {sourceGroup && sourceGroup !== 'all' && (
            <button
              type="button"
              onClick={() => onSourceGroupChange?.('all')}
              className="flex items-center gap-1 text-xs text-[#8a8275] hover:text-[#e65f2e] font-semibold transition-colors"
            >
              <X className="w-3 h-3" /> {label('Clear')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}