import React, { useMemo, useState } from 'react';
import { format, parseISO, startOfDay } from 'date-fns';
import { Search, X, HardHat } from 'lucide-react';
import { Input } from '@/components/ui/input';

// Returns the earliest trade start date (yyyy-MM-dd string) for a quote, or null.
function earliestTradeStart(q) {
  if (!q.trade_start_dates || typeof q.trade_start_dates !== 'object') return null;
  let min = null;
  Object.values(q.trade_start_dates).forEach(val => {
    const raw = typeof val === 'object' ? (val?.date ?? val?.confirmed) : val;
    if (!raw || typeof raw !== 'string') return;
    const s = raw.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return;
    if (!min || s < min) min = s;
  });
  return min;
}

export default function GanttJobPicker({ quotes, selectedId, onSelect }) {
  const [query, setQuery] = useState('');

  const rows = useMemo(() => {
    const withStart = quotes
      .map(q => ({ q, start: earliestTradeStart(q) }))
      .filter(r => r.start); // only jobs that have scheduled trade dates
    withStart.sort((a, b) => {
      if (a.start !== b.start) return a.start < b.start ? -1 : 1;
      return (a.q.customer_name || '').localeCompare(b.q.customer_name || '');
    });
    return withStart;
  }, [quotes]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(r =>
      (r.q.customer_name || '').toLowerCase().includes(q) ||
      (r.q.quote_number || '').toLowerCase().includes(q) ||
      (r.q.renovation_type || '').toLowerCase().includes(q) ||
      (r.q.customer_address || '').toLowerCase().includes(q)
    );
  }, [rows, query]);

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-semibold">Jobs</h3>
        <span className="text-xs text-muted-foreground">{filtered.length}</span>
      </div>
      <div className="relative mb-2">
        <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search customer, quote #…"
          className="h-8 pl-8 pr-8 text-xs"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto -mx-1 px-1 space-y-1">
        {filtered.length === 0 ? (
          <div className="text-xs text-muted-foreground text-center py-6">
            No jobs with scheduled trade dates.
          </div>
        ) : filtered.map(({ q, start }) => {
          const active = q.id === selectedId;
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => onSelect(q.id)}
              className={`w-full text-left px-2.5 py-2 rounded-md border transition-colors ${
                active
                  ? 'border-primary bg-primary/5'
                  : 'border-transparent hover:bg-muted/40 hover:border-border'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <HardHat className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <span className="text-sm font-medium truncate">{q.customer_name || 'Untitled'}</span>
              </div>
              <div className="flex items-center justify-between mt-1 text-[10px] text-muted-foreground">
                <span className="font-mono truncate">#{q.quote_number || q.id.slice(-6)}</span>
                <span className="whitespace-nowrap">{format(parseISO(start), 'MMM d, yyyy')}</span>
              </div>
              {q.renovation_type && (
                <div className="text-[10px] text-muted-foreground truncate mt-0.5">{q.renovation_type}</div>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}