import React, { useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ChevronDown, X } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Multi-select filter for the Master Calendar toolbar.
 * An empty `values` array means "all" — pick any number of options to narrow the
 * calendar down to those values only.
 */
export default function CalendarMultiFilter({ label, options = [], values = [], onChange, className }) {
  const [open, setOpen] = useState(false);
  const isAll = values.length === 0;
  const display = isAll ? label : values.length === 1 ? values[0] : `${values.length} selected`;

  const toggle = (value) => {
    onChange(values.includes(value) ? values.filter(v => v !== value) : [...values, value]);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={cn(
            'h-9 justify-between gap-1 font-normal',
            className,
            !isAll && 'border-primary/60 bg-primary/5',
          )}
        >
          <span className="truncate">{display}</span>
          {isAll ? (
            <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-60" />
          ) : (
            <span
              role="button"
              tabIndex={0}
              aria-label={`Clear ${label}`}
              onClick={(e) => { e.stopPropagation(); onChange([]); }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.stopPropagation(); onChange([]); } }}
              className="shrink-0 rounded p-0.5 hover:bg-muted"
            >
              <X className="w-3 h-3" />
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-60 p-1.5 max-h-72 overflow-auto" align="start">
        <button
          type="button"
          onClick={() => onChange([])}
          className="w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs hover:bg-muted"
        >
          <Checkbox checked={isAll} className="pointer-events-none" />
          <span>{label}</span>
        </button>
        <div className="my-1 h-px bg-border" />
        {options.length === 0 ? (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">Nothing to filter.</p>
        ) : options.map((option) => (
          <label
            key={option}
            className="flex items-center gap-2 px-2 py-1.5 rounded text-xs hover:bg-muted cursor-pointer"
          >
            <Checkbox checked={values.includes(option)} onCheckedChange={() => toggle(option)} />
            <span className="truncate">{option}</span>
          </label>
        ))}
      </PopoverContent>
    </Popover>
  );
}