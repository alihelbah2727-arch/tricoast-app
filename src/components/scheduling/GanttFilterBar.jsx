import React from 'react';
import { Search, X, CalendarDays } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { TRADE_COLORS } from './GanttTradeBars';
import SearchableMultiSelect from './SearchableMultiSelect';

/**
 * The Gantt chart's filter row: free-text search, project, task, date and region
 * filters, plus the trade toggles and the reset control.
 */
export default function GanttFilterBar({
  query, onQueryChange,
  regionOptions = [], regionFilter, onRegionChange,
  availableTrades = [], activeTrades, onToggleTrade,
  projectOptions = [], projectValues = [], onProjectsChange,
  taskOptions = [], taskValues = [], onTasksChange,
  dateValue, onDateChange,
  shownCount, totalCount, hasFilters, onClear,
}) {
  return (
    <div className="flex flex-col lg:flex-row lg:items-center gap-2 mb-3">
      <div className="relative w-full lg:w-60">
        <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
        <Input
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search customer, quote #, reno type…"
          className="h-8 pl-8 pr-8 text-xs"
        />
        {query && (
          <button onClick={() => onQueryChange('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="w-full lg:w-52">
        <SearchableMultiSelect
          options={projectOptions}
          values={projectValues}
          onChange={onProjectsChange}
          placeholder="All projects"
          searchPlaceholder="Search projects…"
          emptyText="No projects found."
        />
      </div>

      <div className="w-full lg:w-44">
        <SearchableMultiSelect
          options={taskOptions}
          values={taskValues}
          onChange={onTasksChange}
          placeholder="All tasks"
          searchPlaceholder="Search tasks…"
          emptyText="No tasks found."
        />
      </div>

      <div className="relative w-full lg:w-40">
        <CalendarDays className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
        <input
          type="date"
          value={dateValue || ''}
          onChange={(e) => onDateChange(e.target.value)}
          aria-label="Filter by date"
          className="h-8 w-full rounded-md border border-input bg-transparent pl-7 pr-1 text-xs text-foreground"
        />
      </div>

      <select
        className="h-8 rounded-md border border-input bg-transparent px-2 text-xs"
        value={regionFilter}
        onChange={(e) => onRegionChange(e.target.value)}
      >
        {regionOptions.map(r => <option key={r} value={r}>{r === 'All' ? 'All Regions' : r}</option>)}
      </select>

      <div className="flex flex-wrap gap-1.5 items-center">
        <span className="text-xs text-muted-foreground">Trade:</span>
        {availableTrades.map(trade => {
          const on = activeTrades.has(trade);
          const tc = TRADE_COLORS[trade];
          return (
            <button
              key={trade}
              onClick={() => onToggleTrade(trade)}
              className={`px-2 py-0.5 rounded-full text-[11px] border transition-colors flex items-center gap-1.5 ${
                on
                  ? `${tc?.bar || 'bg-primary'} text-white border-transparent`
                  : 'bg-background text-muted-foreground border-border hover:bg-muted'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${tc?.bar || 'bg-primary'}`} />
              {trade} <span className="font-mono text-[9px] opacity-70">{tc?.tag}</span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2 lg:ml-auto">
        <span className="text-xs text-muted-foreground whitespace-nowrap">
          {shownCount} / {totalCount} projects
        </span>
        {hasFilters && (
          <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={onClear}>
            <X className="w-3 h-3" /> Clear
          </Button>
        )}
      </div>
    </div>
  );
}