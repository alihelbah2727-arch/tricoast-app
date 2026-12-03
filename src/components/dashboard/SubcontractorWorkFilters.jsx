import React from 'react';
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

/** Search + start week filters for the dashboard's My Work list. */
export default function SubcontractorWorkFilters({
  search, onSearchChange,
  startWeek, onStartWeekChange, startWeekOptions = [],
  onClear,
}) {
  const dirty = !!search || startWeek !== 'all';

  return (
    <div className="flex flex-col sm:flex-row flex-wrap gap-2 mb-4">
      <div className="relative flex-1 min-w-48">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <Input
          placeholder="Search by customer, quote #, or address..."
          value={search}
          onChange={e => onSearchChange(e.target.value)}
          className="pl-9 h-9 text-sm"
        />
      </div>
      <Select value={startWeek} onValueChange={onStartWeekChange}>
        <SelectTrigger className="w-full sm:w-40 h-9 text-sm">
          <SelectValue placeholder="All Start Weeks" />
        </SelectTrigger>
        <SelectContent>
          {startWeekOptions.map(w => <SelectItem key={w.value} value={w.value}>{w.label}</SelectItem>)}
        </SelectContent>
      </Select>
      {dirty && (
        <button
          type="button"
          onClick={onClear}
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800 px-2 shrink-0"
        >
          <X className="w-3.5 h-3.5" /> Clear
        </button>
      )}
    </div>
  );
}