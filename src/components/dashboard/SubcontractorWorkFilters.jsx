import React from 'react';
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export const TRADE_OPTIONS = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

export const RENO_TYPE_OPTIONS = [
  '3PC Bathroom', '4 Piece Bathroom', 'Powder Room', 'Basement Bath New Build',
  'Full Kitchen Renovation', 'Tub to Shower Conversion', 'Tile Install', 'Miscellaneous Fees',
];

/** Search + trade + reno-type + start week + PM filters for the dashboard's My Work list. */
export default function SubcontractorWorkFilters({
  search, onSearchChange, trade, onTradeChange, reno, onRenoChange,
  startWeek, onStartWeekChange, startWeekOptions = [],
  pm, onPmChange, pmOptions = [],
  onClear,
}) {
  const dirty = !!search || trade !== 'all' || reno !== 'all' || startWeek !== 'all' || pm !== 'all';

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
      <Select value={trade} onValueChange={onTradeChange}>
        <SelectTrigger className="w-full sm:w-36 h-9 text-sm">
          <SelectValue placeholder="All Trades" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Trades</SelectItem>
          {TRADE_OPTIONS.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={reno} onValueChange={onRenoChange}>
        <SelectTrigger className="w-full sm:w-48 h-9 text-sm">
          <SelectValue placeholder="All Reno Types" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Reno Types</SelectItem>
          {RENO_TYPE_OPTIONS.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={startWeek} onValueChange={onStartWeekChange}>
        <SelectTrigger className="w-full sm:w-40 h-9 text-sm">
          <SelectValue placeholder="All Start Weeks" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Start Weeks</SelectItem>
          {startWeekOptions.map(w => <SelectItem key={w.value} value={w.value}>{w.label}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={pm} onValueChange={onPmChange}>
        <SelectTrigger className="w-full sm:w-40 h-9 text-sm">
          <SelectValue placeholder="All PMs" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All PMs</SelectItem>
          {pmOptions.map(name => <SelectItem key={name} value={name}>{name}</SelectItem>)}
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