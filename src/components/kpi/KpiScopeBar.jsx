import React from 'react';
import { SlidersHorizontal, EyeOff } from 'lucide-react';
import { DATE_RANGE_OPTIONS } from '@/components/shared/DateRangeFilter';

/**
 * Shows exactly which date range and filters a screen's KPIs are measured on,
 * so a figure is never read without its scope. Two screens showing the same
 * number agree; a screen showing a different number says why.
 */
export default function KpiScopeBar({ dateRange, startDate, endDate, filters = [], restricted = false, note }) {
  const rangeLabel = dateRange === 'custom' && startDate && endDate
    ? `${startDate} → ${endDate}`
    : (DATE_RANGE_OPTIONS.find(o => o.key === dateRange)?.label || 'All Time');

  const chips = [rangeLabel, ...filters.filter(Boolean)];

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      <span className="flex items-center gap-1 font-medium">
        <SlidersHorizontal className="w-3.5 h-3.5" />
        KPI scope:
      </span>
      {chips.map((c, i) => (
        <span key={`${c}-${i}`} className="px-2 py-0.5 rounded-full bg-muted font-medium text-foreground/80">
          {c}
        </span>
      ))}
      {note && <span className="text-muted-foreground/80">{note}</span>}
      {restricted && (
        <span className="flex items-center gap-1 text-amber-600" title="Your role only sees the records it is allowed to read, so totals may be lower than an admin's.">
          <EyeOff className="w-3.5 h-3.5" />
          limited to the records your role can see
        </span>
      )}
    </div>
  );
}