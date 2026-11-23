import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

/**
 * Compact searchable multi-select used by the Gantt chart filters.
 * `options` = [{ value, label, sublabel }], `selected` = Set of values.
 */
export default function GanttFilterSelect({ label, icon: Icon, options, selected, onChange, searchPlaceholder = 'Search…' }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(o =>
      o.label.toLowerCase().includes(q) || (o.sublabel || '').toLowerCase().includes(q)
    );
  }, [options, query]);

  const toggle = (value) => {
    const next = new Set(selected);
    if (next.has(value)) next.delete(value); else next.add(value);
    onChange(next);
  };

  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setQuery(''); }}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={`h-8 text-xs gap-1.5 ${selected.size > 0 ? 'border-primary/60 text-primary' : ''}`}
        >
          {Icon && <Icon className="w-3.5 h-3.5" />}
          {label}
          {selected.size > 0 && (
            <span className="rounded-full bg-primary text-primary-foreground px-1.5 text-[10px] leading-4">{selected.size}</span>
          )}
          <ChevronDown className="w-3 h-3 opacity-60" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-2" align="start">
        <div className="relative mb-1.5">
          <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            className="h-7 pl-7 text-xs"
          />
        </div>
        <div className="max-h-56 overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-3">No matches</p>
          ) : filtered.map(o => {
            const on = selected.has(o.value);
            return (
              <button
                key={o.value}
                type="button"
                onClick={() => toggle(o.value)}
                className="w-full flex items-center gap-2 px-1.5 py-1.5 rounded text-left hover:bg-muted/60"
              >
                <span className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${on ? 'bg-primary border-primary text-primary-foreground' : 'border-input'}`}>
                  {on && <Check className="w-2.5 h-2.5" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs truncate">{o.label}</span>
                  {o.sublabel && <span className="block text-[10px] text-muted-foreground truncate">{o.sublabel}</span>}
                </span>
              </button>
            );
          })}
        </div>
        {selected.size > 0 && (
          <button
            type="button"
            onClick={() => onChange(new Set())}
            className="mt-1 w-full text-[11px] text-muted-foreground hover:text-foreground flex items-center justify-center gap-1 pt-1.5 border-t"
          >
            <X className="w-3 h-3" /> Clear {label.toLowerCase()}
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}