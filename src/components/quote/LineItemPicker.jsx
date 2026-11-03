import React, { useMemo, useState } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { cn } from '@/lib/utils';
import { labelKey } from '@/lib/dedupeLabels';

/**
 * Searchable line-item dropdown for one service line: lists that row's catalog
 * items (deduped, one entry per service) and always keeps the row's current
 * value as an option so a saved line can never show blank. The search box lets
 * long catalog lists be narrowed by name instead of scrolled.
 */
export default function LineItemPicker({ value, items = [], onChange, mobile = false, disabled = false }) {
  const [open, setOpen] = useState(false);

  const options = useMemo(() => {
    const seen = new Set();
    const out = [];
    items.forEach((item) => {
      const name = String(item.line_item || '').trim();
      if (!name) return;
      const key = labelKey(name);
      if (seen.has(key)) return;
      seen.add(key);
      out.push(name);
    });
    if (value && !seen.has(labelKey(value))) out.push(value);
    return out.sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
  }, [items, value]);

  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild disabled={disabled}>
        <button
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-label="Line item"
          disabled={disabled}
          className={cn(
            'w-full flex items-center justify-between gap-1 rounded-md border border-input bg-transparent px-2 text-xs transition-colors',
            'focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
            mobile ? 'h-11' : 'h-7',
            disabled ? '' : 'hover:bg-accent/10 cursor-pointer'
          )}
        >
          <span className={cn('truncate flex-1 text-left', value ? 'text-foreground' : 'text-muted-foreground')}>
            {value || 'Select line item'}
          </span>
          <ChevronsUpDown className="h-3 w-3 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="p-0 w-[300px] max-w-[92vw]">
        <Command>
          <CommandInput placeholder="Search line items..." className="h-8 text-xs" />
          <CommandList className="max-h-60">
            <CommandEmpty className="py-3 text-xs">No line item found.</CommandEmpty>
            <CommandGroup>
              {options.map((name) => (
                <CommandItem
                  key={name}
                  value={name}
                  onSelect={() => { onChange(name); setOpen(false); }}
                  className="text-xs"
                >
                  <Check className={cn('mr-1.5 h-3 w-3 shrink-0', value === name ? 'opacity-100' : 'opacity-0')} />
                  <span className="truncate">{name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}