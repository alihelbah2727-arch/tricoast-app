import React, { useRef, useState } from 'react';
import { Check, ChevronDown, Search, UserCheck, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Input } from '@/components/ui/input';

/**
 * Compact multi-select for a task's subcontractors: a task can be covered by
 * more than one crew, so each name is toggled on/off from a checklist and the
 * trigger summarises who is assigned.
 */
export default function TaskContractorPicker({ value = [], options = [], onChange, disabled = false }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const listRef = useRef(null);

  const assigned = Array.isArray(value) ? value : [];
  // Names already on the task always stay listed, even if the roster changed.
  const list = [...new Set([...options, ...assigned])].sort();

  // Typing narrows the roster so a long crew list can be searched instead of scrolled.
  const q = query.trim().toLowerCase();
  const filtered = q ? list.filter(name => name.toLowerCase().includes(q)) : list;

  const handleOpenChange = (next) => {
    setOpen(next);
    if (!next) setQuery('');
  };

  // The picker is opened from inside a dialog, whose scroll lock swallows wheel
  // events for content portalled outside it. When the browser did not move the
  // crew list itself, the list is scrolled here so the wheel always works.
  const handleListWheel = (e) => {
    const el = listRef.current;
    if (!el) return;
    const before = el.scrollTop;
    const delta = e.deltaY;
    requestAnimationFrame(() => {
      if (el.scrollTop === before) el.scrollTop = before + delta;
    });
  };

  const toggle = (name) => {
    onChange(assigned.includes(name) ? assigned.filter(n => n !== name) : [...assigned, name]);
  };

  const label = assigned.length === 0
    ? 'Unassigned'
    : assigned.length === 1
      ? assigned[0]
      : `${assigned[0]} +${assigned.length - 1}`;

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          title={assigned.length ? `Assigned: ${assigned.join(', ')}` : 'Assign one or more subcontractors'}
          className={`h-6 max-w-[190px] inline-flex items-center gap-1 text-[10px] border rounded px-1 bg-background focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50 ${assigned.length ? 'border-emerald-300 text-emerald-800 font-medium' : 'border-input text-muted-foreground'}`}
        >
          <UserCheck className="w-3 h-3 shrink-0" />
          <span className="truncate max-w-[150px]">{label}</span>
          <ChevronDown className="w-2.5 h-2.5 shrink-0 opacity-60" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-60 p-1">
        <div className="flex items-center justify-between px-1.5 py-1 border-b border-border/60">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            Subcontractors
          </span>
          {assigned.length > 0 && (
            <button
              type="button"
              onClick={() => onChange([])}
              className="text-[10px] text-muted-foreground hover:text-destructive inline-flex items-center gap-0.5"
            >
              <X className="w-2.5 h-2.5" /> Clear
            </button>
          )}
        </div>
        <div className="px-1.5 py-1 border-b border-border/60">
          <div className="relative">
            <Search className="absolute left-1.5 top-1/2 -translate-y-1/2 w-3 h-3 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search crews…"
              autoFocus
              className="h-6 pl-6 pr-6 text-[11px]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                title="Clear search"
                className="absolute right-1 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
        <div ref={listRef} onWheel={handleListWheel} className="max-h-56 overflow-y-auto overscroll-contain py-1">
          {list.length === 0 && (
            <p className="px-1.5 py-2 text-[11px] text-muted-foreground italic">No subcontractors on file.</p>
          )}
          {list.length > 0 && filtered.length === 0 && (
            <p className="px-1.5 py-2 text-[11px] text-muted-foreground italic">No crews match “{query.trim()}”.</p>
          )}
          {filtered.map(name => {
            const checked = assigned.includes(name);
            return (
              <button
                key={name}
                type="button"
                onClick={() => toggle(name)}
                className="w-full flex items-center gap-1.5 px-1.5 py-1 text-[11px] rounded hover:bg-muted/50 text-left"
              >
                <span className={`w-3.5 h-3.5 shrink-0 rounded border flex items-center justify-center ${checked ? 'bg-emerald-600 border-emerald-600' : 'border-input bg-white'}`}>
                  {checked && <Check className="w-2.5 h-2.5 text-white" />}
                </span>
                <span className={`truncate ${checked ? 'text-emerald-800 font-medium' : 'text-foreground'}`}>{name}</span>
              </button>
            );
          })}
        </div>
        <p className="px-1.5 py-1 text-[10px] text-muted-foreground border-t border-border/60">
          Select every crew covering this task.
        </p>
      </PopoverContent>
    </Popover>
  );
}