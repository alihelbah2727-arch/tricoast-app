import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Search, FileText, Users, Check } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

/**
 * Lets the user attach a warranty to an existing Quote or Lead instead of typing
 * a quote number by hand. On selection it calls back with a normalized payload
 * that pre-fills the warranty's customer / project fields.
 */
export default function WarrantySourcePicker({ value, onSelect }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const { data: quotes = [] } = useQuery({
    queryKey: ['warranty-source-quotes'],
    queryFn: () => base44.entities.Quote.list('-updated_date', 300),
    staleTime: 60_000,
  });

  const { data: leads = [] } = useQuery({
    queryKey: ['warranty-source-leads'],
    queryFn: () => base44.entities.Lead.list('-created_date', 300),
    staleTime: 60_000,
  });

  const items = useMemo(() => {
    const qItems = quotes.map(q => ({
      type: 'quote',
      id: q.id,
      label: q.quote_number || q.id,
      secondary: q.customer_name || '—',
      tertiary: q.renovation_type,
      raw: q,
    }));
    const lItems = leads.map(l => ({
      type: 'lead',
      id: l.id,
      label: l.lead_number ? `Lead #${l.lead_number}` : 'Lead',
      secondary: l.customer_name || '—',
      tertiary: l.renovation_type,
      raw: l,
    }));
    return [...qItems, ...lItems];
  }, [quotes, leads]);

  const filtered = useMemo(() => {
    if (!query.trim()) return items;
    const q = query.toLowerCase();
    return items.filter(it =>
      String(it.label).toLowerCase().includes(q) ||
      String(it.secondary).toLowerCase().includes(q) ||
      String(it.tertiary || '').toLowerCase().includes(q)
    );
  }, [items, query]);

  const handlePick = (it) => {
    if (it.type === 'quote') {
      const q = it.raw;
      onSelect({
        linked_quote_id: q.id,
        linked_lead_id: q.lead_id || '',
        quote_number: q.quote_number || '',
        customer_name: q.customer_name || '',
        customer_email: q.customer_email || '',
        customer_phone: q.customer_phone || '',
        customer_address: q.customer_address || '',
        renovation_type: q.renovation_type || '',
      });
    } else {
      const l = it.raw;
      const fullAddress = [l.address, l.city, l.region, l.postal_code].filter(Boolean).join(', ');
      onSelect({
        linked_lead_id: l.id,
        linked_quote_id: '',
        quote_number: '',
        customer_name: l.customer_name || '',
        customer_email: l.email || '',
        customer_phone: l.phone || '',
        customer_address: fullAddress,
        renovation_type: l.renovation_type || '',
      });
    }
    setOpen(false);
    setQuery('');
  };

  const displayValue = value || 'Attach to a quote or lead…';

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex h-9 w-full items-center gap-2 rounded-md border border-input bg-transparent px-3 py-1 text-left text-sm shadow-sm hover:bg-accent/40"
        >
          <Search className="w-4 h-4 text-muted-foreground shrink-0" />
          <span className={cn('truncate', value ? 'text-foreground' : 'text-muted-foreground')}>{displayValue}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-[20rem] p-0" align="start">
        <div className="border-b p-2">
          <Input
            autoFocus
            placeholder="Search by quote #, lead #, customer, or reno type…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="h-8 text-sm"
          />
        </div>
        <div className="max-h-72 overflow-y-auto py-1">
          {filtered.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">No matching quotes or leads</p>
          ) : (
            filtered.map(it => {
              const Icon = it.type === 'quote' ? FileText : Users;
              return (
                <button
                  key={`${it.type}-${it.id}`}
                  type="button"
                  onClick={() => handlePick(it)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-accent/50"
                >
                  <Icon className="w-4 h-4 text-muted-foreground shrink-0" />
                  <span className="font-mono font-semibold text-primary">{it.label}</span>
                  <span className="truncate text-foreground">{it.secondary}</span>
                  {it.tertiary && <span className="ml-auto truncate text-xs text-muted-foreground">{it.tertiary}</span>}
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}