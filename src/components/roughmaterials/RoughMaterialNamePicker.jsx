import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { ChevronDown, Loader2, Plus, PackagePlus } from 'lucide-react';
import { toast } from 'sonner';
import useHdProductSearch from '@/lib/useHdProductSearch';
import HdProductResults from '@/components/materials/HdProductResults';

const PLACEHOLDER = 'New Item';

// Description input with a dropdown of the Excel template's rough materials
// plus any custom rough materials PMs have added to the Material catalog.
// Picking one fills the name and SKU; free text is still allowed.
// PMs can also add a brand-new material inline — it's saved to the Material
// entity (material_type: "Rough") so it shows up in every future dropdown.
// The list uses fixed positioning so the modal's scrolling table can't clip it.
export default function RoughMaterialNamePicker({ value, onTextChange, onPick, onBlur }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false); // only filter once the user types
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const [adding, setAdding] = useState(false); // show inline add-form
  const [savingNew, setSavingNew] = useState(false);
  const [newMat, setNewMat] = useState({ name: '', sku: '', category: '', unit: '', unit_price: '' });
  const wrapRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const queryClient = useQueryClient();
  // The same text also searches live homedepot.ca products, so a rough material
  // can be picked straight off a Home Depot listing (name, SKU, price, stock).
  const hd = useHdProductSearch({ enabled: open });

  const { data: catalog = [], isLoading } = useQuery({
    queryKey: ['roughMaterialCatalog'],
    queryFn: async () => {
      const res = await base44.functions.invoke('getRoughMaterialCatalog', {});
      return res?.data?.items || [];
    },
    staleTime: 1000 * 60 * 30,
  });

  // Custom rough materials PMs (or admins) have added to the Material catalog.
  const { data: customMats = [] } = useQuery({
    queryKey: ['roughMaterialCustomCatalog'],
    queryFn: async () => {
      const page = await base44.entities.Material.filter({ material_type: 'Rough' }, 'name', 500);
      return (page.items || page || []).map(m => ({ name: m.name, sku: m.sku || '', _custom: true, _id: m.id }));
    },
    staleTime: 1000 * 60 * 5,
  });

  // Merge template catalog with custom materials, deduping by lowercase name+sku.
  const merged = (() => {
    const seen = new Set();
    const out = [];
    [...catalog, ...customMats].forEach(c => {
      const key = `${c.name.toLowerCase()}|${c.sku || ''}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push(c);
    });
    return out;
  })();

  useEffect(() => {
    const onDown = (e) => {
      const inside = wrapRef.current?.contains(e.target) || listRef.current?.contains(e.target);
      if (!inside) { setOpen(false); setAdding(false); }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  // The modal's scroll lock swallows wheel events on anything portaled outside it,
  // so scroll the list manually (native listener: React's onWheel is passive).
  useEffect(() => {
    const el = listRef.current;
    if (!open || !el) return;
    const onWheel = (e) => {
      e.preventDefault();
      e.stopPropagation();
      el.scrollTop += e.deltaY;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [open, isLoading]);

  const openList = () => {
    const r = inputRef.current?.getBoundingClientRect();
    if (r) {
      const left = Math.max(8, Math.min(r.left, window.innerWidth - 480));
      const openUp = window.innerHeight - r.bottom < 280 && r.top > 280;
      setPos({ left, top: openUp ? r.top - 260 : r.bottom + 4 });
    }
    setOpen(true);
  };

  const isPlaceholder = !value || value === PLACEHOLDER;
  const term = typed && !isPlaceholder ? value.toLowerCase().trim() : '';
  const matches = merged.filter(c => !term || c.name.toLowerCase().includes(term) || (c.sku || '').includes(term));

  const handleSaveNew = async () => {
    const name = newMat.name.trim();
    if (!name) { toast.error('Material name is required'); return; }
    setSavingNew(true);
    try {
      const created = await base44.entities.Material.create({
        name,
        sku: newMat.sku.trim(),
        category: newMat.category.trim(),
        unit: newMat.unit.trim(),
        unit_price: parseFloat(newMat.unit_price) || 0,
        material_type: 'Rough',
      });
      queryClient.invalidateQueries({ queryKey: ['roughMaterialCustomCatalog'] });
      onPick?.({ name, sku: newMat.sku.trim() });
      toast.success(`"${name}" added to the rough material catalog`);
      setAdding(false);
      setNewMat({ name: '', sku: '', category: '', unit: '', unit_price: '' });
      setOpen(false);
    } catch (e) {
      toast.error(e?.response?.data?.error || 'Failed to add material');
    } finally {
      setSavingNew(false);
    }
  };

  const closeAddForm = () => {
    setAdding(false);
    setNewMat({ name: '', sku: '', category: '', unit: '', unit_price: '' });
  };

  return (
    <div ref={wrapRef} className="relative">
      <Input
        ref={inputRef}
        value={value || ''}
        placeholder="Select or type a material"
        onChange={e => { onTextChange(e.target.value); hd.setQuery(e.target.value); setTyped(true); openList(); setAdding(false); }}
        onFocus={e => { setTyped(false); if (value === PLACEHOLDER) e.target.select(); openList(); }}
        onBlur={e => { onBlur?.(e.target.value); }}
        className="h-7 text-xs pr-6"
      />
      <ChevronDown className="w-3.5 h-3.5 absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
      {open && createPortal(
        <div
          ref={listRef}
          style={{ position: 'fixed', top: pos.top, left: pos.left, pointerEvents: 'auto' }}
          className="z-[100] w-[460px] max-w-[90vw] max-h-80 overflow-y-auto overscroll-contain rounded-md border bg-popover text-popover-foreground shadow-lg"
        >
          {adding ? (
            <div className="p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 mb-1">
                <PackagePlus className="w-3.5 h-3.5" /> Add new rough material
              </div>
              <Input
                autoFocus
                value={newMat.name}
                onChange={e => setNewMat(p => ({ ...p, name: e.target.value }))}
                placeholder="Material name *"
                className="h-7 text-xs"
              />
              <Input
                value={newMat.sku}
                onChange={e => setNewMat(p => ({ ...p, sku: e.target.value }))}
                placeholder="SKU (optional)"
                className="h-7 text-xs font-mono"
              />
              <div className="grid grid-cols-2 gap-2">
                <Input
                  value={newMat.unit}
                  onChange={e => setNewMat(p => ({ ...p, unit: e.target.value }))}
                  placeholder="Unit (e.g. ea, ft)"
                  className="h-7 text-xs"
                />
                <Input
                  type="number"
                  value={newMat.unit_price}
                  onChange={e => setNewMat(p => ({ ...p, unit_price: e.target.value }))}
                  placeholder="Unit price"
                  className="h-7 text-xs"
                  min="0"
                  step="0.01"
                />
              </div>
              <Input
                value={newMat.category}
                onChange={e => setNewMat(p => ({ ...p, category: e.target.value }))}
                placeholder="Category (optional, e.g. Demo, Build, Tile)"
                className="h-7 text-xs"
              />
              <div className="flex items-center justify-end gap-2 pt-1">
                <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={closeAddForm} disabled={savingNew}>
                  Cancel
                </Button>
                <Button size="sm" className="h-7 text-xs gap-1.5" onClick={handleSaveNew} disabled={savingNew || !newMat.name.trim()}>
                  {savingNew ? <Loader2 className="w-3 h-3 animate-spin" /> : <Plus className="w-3 h-3" />}
                  {savingNew ? 'Saving…' : 'Save & select'}
                </Button>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => setAdding(true)}
                className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-left text-amber-700 hover:bg-amber-50 border-b sticky top-0 bg-popover"
              >
                <Plus className="w-3.5 h-3.5" /> Add new material…
              </button>
              {String(value || '').trim().length >= 2 && (
                <HdProductResults
                  results={hd.results}
                  loading={hd.loading}
                  error={hd.error}
                  query={value || ''}
                  maxHeight="max-h-none"
                  onSearchAgain={(q) => hd.search(q)}
                  onSelect={p => {
                    onPick?.({ name: p.name, sku: p.sku || '', unit_price: p.unit_price, availability: p.availability });
                    setOpen(false);
                  }}
                />
              )}
              {isLoading ? (
                <div className="flex items-center gap-2 p-3 text-xs text-muted-foreground">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading materials…
                </div>
              ) : matches.length === 0 ? (
                <div className="p-3 text-xs text-muted-foreground">
                  No materials match. Your text will be used as-is, or click <b>Add new material</b> to save it.
                </div>
              ) : (
                matches.map((c, i) => (
                  <button
                    type="button"
                    key={`${c.name}-${c.sku}-${i}`}
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => { onPick(c); setOpen(false); }}
                    className="w-full flex items-center justify-between gap-3 px-2 py-1.5 text-xs text-left hover:bg-accent hover:text-accent-foreground"
                  >
                    <span className="truncate flex items-center gap-1.5">
                      {c._custom && <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" title="Custom material" />}
                      {c.name}
                    </span>
                    <span className="font-mono text-muted-foreground shrink-0">{c.sku || '—'}</span>
                  </button>
                ))
              )}
            </>
          )}
        </div>,
        document.body
      )}
    </div>
  );
}