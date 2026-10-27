import React from 'react';
import { SlidersHorizontal, X } from 'lucide-react';

// Compact, always-visible filter strip that sits directly under the global
// search bar on the Sales dashboard. It shows the quick filters most relevant
// to the active tab's record type (leads vs. quotes) and drives lifted state in
// SalesDashboard, which forwards the selection down to the active tab so the
// list filters live. The richer per-tab filter bars (LeadsGlobalFilters /
// QuotesFilterBar) remain available below for advanced filtering.

const LEAD_STATUSES = ['All', 'New', 'In Progress', 'On Hold', 'Pending', 'Lost', 'Sold', 'No Opportunity'];
const QUOTE_STATUSES = ['All', 'New', 'Pending', 'Sent', 'Sold', 'Sold Paid in Full'];

export default function SalesGlobalFilters({ scope, status, onStatusChange }) {
  // Only leads and quotes have a quick-filter strip today; other tabs render
  // nothing here so the search strip stays clean.
  if (scope !== 'lead' && scope !== 'quote') return null;

  const statuses = scope === 'lead' ? LEAD_STATUSES : QUOTE_STATUSES;
  const active = status && status !== 'All';

  return (
    <div className="flex items-center gap-2 flex-wrap px-4 pb-3.5 pt-1 border-t border-[#ece4d6]">
      <div className="flex items-center gap-1.5 text-[11px] text-[#8a8275] font-bold uppercase tracking-wide shrink-0">
        <SlidersHorizontal className="w-3 h-3" />
        Filter
      </div>
      <div className="flex flex-wrap gap-1.5">
        {statuses.map(s => {
          const isActive = status === s;
          return (
            <button
              key={s}
              type="button"
              onClick={() => onStatusChange?.(s)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition-[background-color,color,border-color,box-shadow] border ${
                isActive
                  ? 'bg-[#e65f2e] text-white border-[#e65f2e] shadow-[0_3px_10px_rgba(230,95,46,.3)]'
                  : 'bg-white text-[#6d675c] border-[#ddd4c7] hover:text-[#25231f] hover:border-[#e65f2e]/40'
              }`}
            >
              {s}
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
          <X className="w-3 h-3" /> Clear
        </button>
      )}
    </div>
  );
}