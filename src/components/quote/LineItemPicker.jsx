import React, { useMemo, useState } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { cn } from '@/lib/utils';
import { labelKey } from '@/lib/dedupeLabels';

/**
 * Searchable line-item dropdown for one service line: lists that row's catalog
 * items (deduped, one entry per service) and always keeps the row's current
 * value as an option so a saved line can never show blank.
 *
 * With an empty search the list stays scoped to the row's service type. While
 * searching, `allItems` (every catalog line item for the quote) is searched
 * instead, so a line item is found by name without first picking its type.
 */
export default function LineItemPicker({ value, items = [], allItems = [], onChange, mobile = false, disabled = false }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const searching = search.trim().length > 0;

  const options = useMemo(() => {
    const pool = searching && allItems.length > 0 ? allItems : items;
    const seen = new Set();
    const out = [];
    pool.forEach((item) => {
      const name = String(item.line_item || '').trim();
      if (!name) return;
      const key = labelKey(name);
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ name, serviceType: item.service_type || '' });
    });
    if (value && !seen.has(labelKey(value))) {
      const own = items.find((item) => labelKey(String(item.line_item || '').trim()) === labelKey(value));
      out.push({ name: value, serviceType: own?.service_type || '' });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  }, [items, allItems, search, searching, value]);

  const handleOpenChange = (next) => {
    setOpen(next);
    if (!next) setSearch('');
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange} modal>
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
      <PopoverContent align="start" className="p-0 w-[var(--radix-popover-trigger-width)] min-w-[var(--radix-popover-trigger-width)]">
        <Command value={search} onValueChange={setSearch}>
          <CommandInput placeholder="Search line items..." className="h-8 text-xs" />
          <CommandList className="max-h-60">
            <CommandEmpty className="py-3 text-xs">No line item found.</CommandEmpty>
            <CommandGroup>
              {options.map((option) => (
                <CommandItem
                  key={option.name}
                  value={option.name}
                  onSelect={() => {
                    onChange(option.name, { service_type: option.serviceType });
                    handleOpenChange(false);
                  }}
                  className="text-xs"
                >
                  <Check className={cn('mr-1.5 h-3 w-3 shrink-0', value === option.name ? 'opacity-100' : 'opacity-0')} />
                  <span className="truncate flex-1">{option.name}</span>
                  {searching && option.serviceType && (
                    <span className="ml-2 shrink-0 text-[10px] text-muted-foreground">{option.serviceType}</span>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}