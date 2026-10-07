import React, { useState, useRef, useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { Search, Plus } from 'lucide-react';

/**
 * Searchable material catalog picker. Extracted from MaterialLines so the
 * AFS / Add-on side panel can reuse the exact same picker behavior.
 */
export default function MaterialSearch({ value, materials, onChange, disabled, triggerClassName = 'h-7', allowCustom = false }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const containerRef = useRef(null);
  const listRef = useRef(null);

  const filtered = materials.filter(m => {
    if (!search) return true;
    const s = search.toLowerCase();
    return m.name.toLowerCase().includes(s)
      || (m.sku || '').toLowerCase().includes(s)
      || (m.description || '').toLowerCase().includes(s);
  });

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

  const selectItem = (m) => { onChange(m.name); setOpen(false); setSearch(''); setFocusedIndex(-1); };

  return (
    <div ref={containerRef} className="relative flex-1">
      <div
        className={`${triggerClassName} flex items-center justify-between px-2 rounded-md border border-input bg-transparent text-xs gap-1.5 ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-accent/10 transition-colors'}`}
        onClick={() => { if (!disabled) { setOpen(o => !o); setSearch(''); } }}
      >
        <span className={`truncate flex-1 ${value ? 'text-foreground' : 'text-muted-foreground'}`}>
          {value || 'Select material'}
        </span>
        <Search className="w-3 h-3 text-muted-foreground shrink-0" />
      </div>
      {open && (
        <div className="fixed z-[100] bg-popover border border-border rounded-md shadow-lg min-w-[300px] max-w-[480px]"
          style={(() => {
            const rect = containerRef.current?.getBoundingClientRect();
            const DROPDOWN_HEIGHT = 280;
            const spaceBelow = rect ? window.innerHeight - rect.bottom : 0;
            const openUpward = rect ? spaceBelow < DROPDOWN_HEIGHT && rect.top > DROPDOWN_HEIGHT : false;
            return {
              top: openUpward ? Math.max(8, rect.top - DROPDOWN_HEIGHT - 4) : (rect ? rect.bottom + 4 : 0),
              left: rect ? rect.left : 0,
              maxHeight: DROPDOWN_HEIGHT,
            };
          })()}>
          <div className="p-2 border-b">
            <Input
              autoFocus
              placeholder="Search by name, SKU..."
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
              <div className="px-3 py-2 text-sm text-muted-foreground">No materials found</div>
            ) : (
              filtered.map((m, index) => (
                <div
                  key={m.id}
                  role="option"
                  className={`px-3 py-2 text-sm cursor-pointer transition-colors ${value === m.name ? 'bg-accent/50 font-medium' : ''} ${index === focusedIndex ? 'bg-accent text-accent-foreground' : 'hover:bg-accent hover:text-accent-foreground'}`}
                  onMouseEnter={() => setFocusedIndex(index)}
                  onMouseDown={e => { e.preventDefault(); selectItem(m); }}
                >
                  <div className="font-medium">{m.name}</div>
                  {m.sku && <div className="text-xs text-muted-foreground">SKU: {m.sku}</div>}
                </div>
              ))
            )}
            {allowCustom && search.trim() && (
              <div
                role="option"
                className="px-3 py-2 text-sm cursor-pointer border-t transition-colors hover:bg-accent hover:text-accent-foreground"
                style={{ color: '#10b981' }}
                onMouseDown={e => { e.preventDefault(); onChange(search.trim()); setOpen(false); setSearch(''); setFocusedIndex(-1); }}
              >
                <div className="font-medium flex items-center gap-1.5">
                  <Plus className="w-3 h-3" /> Use "{search.trim()}" as custom item
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}