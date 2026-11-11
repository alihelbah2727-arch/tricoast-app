import React from 'react';
import { Check, ChevronsUpDown, UserX } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

const TRADE_BADGE = {
  Carpentry: 'bg-amber-50 text-amber-700 border-amber-200',
  Countertops: 'bg-stone-100 text-stone-700 border-stone-200',
  Electrical: 'bg-orange-50 text-orange-700 border-orange-200',
  Glass: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  HVAC: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Labour: 'bg-red-50 text-red-700 border-red-200',
  Multiple: 'bg-slate-100 text-slate-700 border-slate-200',
  Painting: 'bg-pink-50 text-pink-700 border-pink-200',
  Plumbing: 'bg-violet-50 text-violet-700 border-violet-200',
  Remediation: 'bg-lime-50 text-lime-700 border-lime-200',
  Tile: 'bg-teal-50 text-teal-700 border-teal-200',
};
const DEFAULT_BADGE = 'bg-slate-100 text-slate-700 border-slate-200';

export function TradeBadge({ trade, className }) {
  if (!trade) return null;
  return (
    <span className={cn('px-1.5 py-0.5 rounded border text-[10px] font-semibold shrink-0', TRADE_BADGE[trade] || DEFAULT_BADGE, className)}>
      {trade}
    </span>
  );
}

/**
 * Searchable subcontractor picker for a trade scope. Lists every active
 * subcontractor regardless of trade, each labelled with its trade badge.
 * Restricted (non-compliant) subcontractors are never offered.
 */
export default function ContractorCombobox({
  contractors = [],
  value,
  onValueChange,
  restrictedNames = new Set(),
  placeholder = '— Select contractor —',
  disabled = false,
  className,
}) {
  const [open, setOpen] = React.useState(false);
  const available = contractors.filter(c => c.name && !restrictedNames.has(c.name));
  const selected = available.find(c => c.name === value) || (value ? { name: value } : null);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={cn('w-full h-8 justify-between text-xs font-normal px-2', className)}
        >
          {selected ? (
            <span className="flex items-center gap-1.5 min-w-0">
              <span className="truncate">{selected.name}</span>
              <TradeBadge trade={selected.trade} />
            </span>
          ) : (
            <span className="text-muted-foreground">{placeholder}</span>
          )}
          <ChevronsUpDown className="ml-2 h-3.5 w-3.5 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
        <Command>
          <CommandInput placeholder="Search contractor or trade..." className="h-8 text-xs" />
          <CommandList>
            <CommandEmpty className="py-4 text-xs">No contractors found.</CommandEmpty>
            <CommandGroup>
              {value && (
                <CommandItem
                  value="__unassign__"
                  onSelect={() => { onValueChange(''); setOpen(false); }}
                  className="text-xs text-muted-foreground"
                >
                  <UserX className="mr-2 h-3.5 w-3.5" /> Unassign contractor
                </CommandItem>
              )}
              {available.map(c => (
                <CommandItem
                  key={c.id || c.name}
                  value={`${c.name} ${c.trade || ''}`}
                  onSelect={() => { onValueChange(c.name); setOpen(false); }}
                  className="text-xs gap-1.5"
                >
                  <Check className={cn('mr-1 h-3.5 w-3.5 shrink-0', value === c.name ? 'opacity-100' : 'opacity-0')} />
                  <span className="truncate">{c.name}</span>
                  <TradeBadge trade={c.trade} className="ml-auto" />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}