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
 * The list is scoped to the row's service type only: a row set to Demolition
 * lists Demolition line items and nothing else. A row with no service type yet
 * lists every catalog line item, so one can be found by name before its type
 * is picked.
 */
export default function LineItemPicker({ value, items = [], onChange, mobile = false, disabled = false, labelFor = null }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  // Display-only wording (a Quebec quote lists its catalog items in French);
  // the option's value stays the stored catalog name so nothing downstream moves.
  const display = (name) => (labelFor ? labelFor(name) : name);

  const options = useMemo(() => {
    const pool = items;
    const seen = new Set();
    const out = [];
    pool.forEach((item) => {
      const name = String(item.line_item || '').trim();
      if (!name) return;
      const key = labelKey(name);
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ name, label: labelFor ? labelFor(name) : name, serviceType: item.service_type || '' });
    });
    if (value && !seen.has(labelKey(value))) {
      const own = items.find((item) => labelKey(String(item.line_item || '').trim()) === labelKey(value));
      out.push({ name: value, label: labelFor ? labelFor(value) : value, serviceType: own?.service_type || '' });
    }
    return out.sort((a, b) => String(a.label).localeCompare(String(b.label), undefined, { numeric: true }));
  }, [items, value, labelFor]);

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
            'w-full flex items-center justify-between gap-2 rounded-md border border-input bg-transparent px-2.5 text-sm leading-snug transition-colors',
            'focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
            mobile ? 'min-h-11 py-2' : 'min-h-8 py-1.5',
            disabled ? '' : 'hover:bg-accent/10 cursor-pointer'
          )}
        >
          <span className={cn('flex-1 whitespace-normal break-words text-left', value ? 'text-foreground' : 'text-muted-foreground')}>
            {value ? display(value) : 'Select line item'}
          </span>
          <ChevronsUpDown className="h-3 w-3 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="p-0 w-[var(--radix-popover-trigger-width)] min-w-[var(--radix-popover-trigger-width)]">
        <Command value={search} onValueChange={setSearch}>
          <CommandInput placeholder="Search line items..." className="h-8 text-xs" />
          <CommandList className="max-h-80">
            <CommandEmpty className="py-3 text-xs">No line item found.</CommandEmpty>
            <CommandGroup>
              {options.map((option) => (
                <CommandItem
                  key={option.name}
                  value={option.name}
                  keywords={[option.label]}
                  onSelect={() => {
                    onChange(option.name, { service_type: option.serviceType });
                    handleOpenChange(false);
                  }}
                  className="text-xs"
                >
                  <Check className={cn('mr-1.5 h-3 w-3 shrink-0', value === option.name ? 'opacity-100' : 'opacity-0')} />
                  {/* The wording shown is the display label (French on a Quebec
                      quote); the option keeps the stored catalog name as its
                      value, so selecting it changes nothing downstream. */}
                  <span className="flex-1 whitespace-normal break-words leading-snug">{option.label}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}