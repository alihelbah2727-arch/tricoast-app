import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverAnchor } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandItem, CommandList } from '@/components/ui/command';

// Description input with a searchable dropdown of the Excel template's rough materials.
// Picking one fills the name and SKU; free text is still allowed.
export default function RoughMaterialNamePicker({ value, onTextChange, onPick }) {
  const [open, setOpen] = useState(false);

  const { data: catalog = [] } = useQuery({
    queryKey: ['roughMaterialCatalog'],
    queryFn: async () => {
      const res = await base44.functions.invoke('getRoughMaterialCatalog', {});
      return res?.data?.items || [];
    },
    staleTime: 1000 * 60 * 30,
  });

  const term = (value || '').toLowerCase().trim();
  const matches = catalog
    .filter(c => !term || c.name.toLowerCase().includes(term) || c.sku.includes(term))
    .slice(0, 60);

  return (
    <Popover open={open && matches.length > 0} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <Input
          value={value || ''}
          onChange={e => { onTextChange(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          className="h-7 text-xs"
        />
      </PopoverAnchor>
      <PopoverContent
        className="w-[420px] p-0"
        align="start"
        onOpenAutoFocus={e => e.preventDefault()}
      >
        <Command shouldFilter={false}>
          <CommandList className="max-h-64">
            <CommandEmpty>No template materials found.</CommandEmpty>
            <CommandGroup heading="Template materials">
              {matches.map(c => (
                <CommandItem
                  key={`${c.name}-${c.sku}`}
                  value={`${c.name}-${c.sku}`}
                  onMouseDown={e => e.preventDefault()}
                  onSelect={() => { onPick(c); setOpen(false); }}
                  className="text-xs flex justify-between gap-3"
                >
                  <span className="truncate">{c.name}</span>
                  <span className="font-mono text-muted-foreground shrink-0">{c.sku}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}