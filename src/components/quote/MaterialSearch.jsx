import React, { useState, useRef, useEffect } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Search, Plus, Check, Loader2, X } from 'lucide-react';

const num = (v) => parseFloat(v) || 0;

/**
 * Searchable material catalog picker. Extracted from MaterialLines so the
 * AFS / Add-on side panel can reuse the exact same picker behavior.
 *
 * When `onCreateMaterial(draft)` is supplied the picker also lets the user save
 * a new material to their own list straight from the dropdown. The caller
 * persists it and applies it to its row.
 */
export default function MaterialSearch({ value, materials, onChange, disabled, triggerClassName = 'h-7', onCreateMaterial }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState({ name: '', sku: '', unit_price: '' });
  const containerRef = useRef(null);
  const listRef = useRef(null);

  const filtered = materials.filter(m => {
    if (!search) return true;
    const s = search.toLowerCase();
    return m.name.toLowerCase().includes(s)
      || (m.sku || '').toLowerCase().includes(s)
      || (m.description || '').toLowerCase().includes(s);
  });

  const closeDropdown = () => { setOpen(false); setSearch(''); setFocusedIndex(-1); setCreating(false); };

  useEffect(() => {
    const handler = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        closeDropdown();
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

  const selectItem = (m) => { onChange(m.name); closeDropdown(); };

  const openCreate = () => {
    setDraft({ name: search.trim(), sku: '', unit_price: '' });
    setCreating(true);
  };

  const saveNew = async () => {
    const name = draft.name.trim();
    if (!name || !onCreateMaterial || saving) return;
    setSaving(true);
    try {
      const saved = await onCreateMaterial({ name, sku: draft.sku, unit_price: num(draft.unit_price) });
      if (saved) closeDropdown();
    } finally {
      setSaving(false);
    }
  };

  const dropdownHeight = onCreateMaterial ? 350 : 280;

  return (
    <div ref={containerRef} className="relative flex-1">
      <div
        className={`${triggerClassName} flex items-center justify-between px-2 rounded-md border border-input bg-transparent text-xs gap-1.5 ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-accent/10 transition-colors'}`}
        onClick={() => { if (!disabled) { if (open) { closeDropdown(); } else { setCreating(false); setOpen(true); setSearch(''); } } }}
      >
        <span className={`truncate flex-1 ${value ? 'text-foreground' : 'text-muted-foreground'}`}>
          {value || 'Select material'}
        </span>
        <Search className="w-3 h-3 text-muted-foreground shrink-0" />
      </div>
      {open && (
        <div className="fixed z-[100] bg-popover border border-border rounded-md shadow-lg min-w-[300px] max-w-[480px] overflow-hidden"
          style={(() => {
            const rect = containerRef.current?.getBoundingClientRect();
            const DROPDOWN_HEIGHT = dropdownHeight;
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
                else if (e.key === 'Escape') { closeDropdown(); }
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
                  <div className="font-medium">
                    {m.name}
                    {m.personal && (
                      <span className="ml-1.5 align-middle text-[9px] font-semibold px-1 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200">
                        Mine
                      </span>
                    )}
                  </div>
                  {m.sku && <div className="text-xs text-muted-foreground">SKU: {m.sku}</div>}
                </div>
              ))
            )}
          </div>
          {onCreateMaterial && (
            <div className="border-t">
              {creating ? (
                <div className="p-2 space-y-1.5">
                  <Input
                    autoFocus
                    placeholder="Material name"
                    value={draft.name}
                    onChange={e => setDraft(d => ({ ...d, name: e.target.value }))}
                    className="h-8 text-sm"
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <Input
                      placeholder="SKU (optional)"
                      value={draft.sku}
                      onChange={e => setDraft(d => ({ ...d, sku: e.target.value }))}
                      className="h-8 text-xs"
                    />
                    <Input
                      type="number"
                      inputMode="decimal"
                      placeholder="Unit price (optional)"
                      value={draft.unit_price}
                      onChange={e => setDraft(d => ({ ...d, unit_price: e.target.value }))}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="flex gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      onClick={saveNew}
                      disabled={saving || !draft.name.trim()}
                      className="flex-1 h-8 text-xs font-semibold gap-1.5"
                      style={{ background: '#10b981', color: '#fff' }}
                    >
                      {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                      Save to my materials
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setCreating(false)}
                      disabled={saving}
                      className="h-8 px-2.5 text-xs font-semibold gap-1"
                    >
                      <X className="w-3.5 h-3.5" /> Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onMouseDown={e => { e.preventDefault(); openCreate(); }}
                  className="w-full flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-left text-emerald-700 transition-colors hover:bg-accent"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {search.trim() ? `Add "${search.trim()}" to my materials` : 'Add a new material to my materials'}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}