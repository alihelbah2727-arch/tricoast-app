import React, { useState, useRef, useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { Search } from 'lucide-react';

/**
 * Searchable service catalog line-item picker — the service counterpart of
 * MaterialSearch. Picking a catalog row fills the AFS service row's name,
 * service number, description, and (for added rows) original unit price.
 *
 * `items` are normalized Services catalog rows (service_type, line_item,
 * service_number, unit_price, description).
 * `onChange` receives a patch object the caller merges into its row.
 */
export default function ServiceItemSearch({ value, items, onChange, disabled, triggerClassName = 'h-9' }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const containerRef = useRef(null);
  const listRef = useRef(null);

  // The catalog stores one row per (service type × renovation type × region),
  // so the same line item appears many times as legitimate per-region pricing
  // variants. Dedupe by line_item name so the picker shows one entry per
  // unique service, keeping the first occurrence (preserving catalog order).
  const filtered = (() => {
    const seen = new Set();
    const out = [];
    for (const c of items) {
      const name = (c.line_item || '').trim().toLowerCase();
      if (!name || seen.has(name)) continue;
      if (search) {
        const s = search.toLowerCase();
        const matches =
          (c.line_item || '').toLowerCase().includes(s)
          || (c.description || '').toLowerCase().includes(s)
          || (c.service_number?.toString() || '').toLowerCase().includes(s)
          || (c.service_type || '').toLowerCase().includes(s);
        if (!matches) continue;
      }
      seen.add(name);
      out.push(c);
    }
    return out;
  })();

  useEffect(() => {
    const handler = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false); setSearch(''); setFocusedIndex(-1);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => { setFocusedIndex(-1); }, [search, open]);

  useEffect(() => {
    if (focusedIndex >= 0 && listRef.current) {
      const el = listRef.current.children[focusedIndex];
      if (el) el.scrollIntoView({ block: 'nearest' });
    }
  }, [focusedIndex]);

  const selectItem = (c) => {
    onChange({
      line_item_name: c.line_item,
      description: c.description || '',
      service_number: c.service_number ? String(c.service_number) : '',
      unit_price: c.unit_price || 0,
      service_type: c.service_type || '',
    });
    setOpen(false); setSearch(''); setFocusedIndex(-1);
  };

  return (
    <div ref={containerRef} className="relative flex-1">
      <div
        className={`${triggerClassName} flex items-center justify-between px-2 rounded-md border border-input bg-transparent text-sm gap-1.5 ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-accent/10 transition-colors'}`}
        onClick={() => { if (!disabled) { setOpen(o => !o); setSearch(''); } }}
      >
        <span className={`truncate flex-1 ${value ? 'text-foreground font-medium' : 'text-muted-foreground'}`}>
          {value || 'Select service item'}
        </span>
        <Search className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
      </div>
      {open && (
        <div className="fixed z-[100] bg-popover border border-border rounded-md shadow-lg min-w-[300px] max-w-[480px]"
          style={{
            top: containerRef.current?.getBoundingClientRect().bottom + 4,
            left: containerRef.current?.getBoundingClientRect().left,
          }}>
          <div className="p-2 border-b">
            <Input
              autoFocus
              placeholder="Search by name, service #, type..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setFocusedIndex(prev => Math.min(prev + 1, filtered.length - 1)); }
                else if (e.key === 'ArrowUp') { e.preventDefault(); setFocusedIndex(prev => Math.max(prev - 1, 0)); }
                else if (e.key === 'Enter' && focusedIndex >= 0) { e.preventDefault(); if (filtered[focusedIndex]) selectItem(filtered[focusedIndex]); }
                else if (e.key === 'Escape') { setOpen(false); setSearch(''); }
              }}
              className="h-8 text-sm"
              onClick={e => e.stopPropagation()}
            />
          </div>
          <div ref={listRef} className="max-h-52 overflow-y-auto" role="listbox">
            {filtered.length === 0 ? (
              <div className="px-3 py-2 text-sm text-muted-foreground">No service items found</div>
            ) : (
              filtered.map((c, index) => (
                <div
                  key={c.id || `${c.service_type}-${c.line_item}-${index}`}
                  role="option"
                  className={`px-3 py-2 text-sm cursor-pointer transition-colors ${value === c.line_item ? 'bg-accent/50 font-medium' : ''} ${index === focusedIndex ? 'bg-accent text-accent-foreground' : 'hover:bg-accent hover:text-accent-foreground'}`}
                  onMouseEnter={() => setFocusedIndex(index)}
                  onMouseDown={e => { e.preventDefault(); selectItem(c); }}
                >
                  <div className="font-medium">{c.line_item}</div>
                  <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                    {c.service_type && <span>{c.service_type}</span>}
                    {c.service_number && <span>#{c.service_number}</span>}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}