import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { ChevronDown, Loader2 } from 'lucide-react';

const PLACEHOLDER = 'New Item';

// Description input with a dropdown of the Excel template's rough materials.
// Picking one fills the name and SKU; free text is still allowed.
// The list uses fixed positioning so the modal's scrolling table can't clip it.
export default function RoughMaterialNamePicker({ value, onTextChange, onPick }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false); // only filter once the user types
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const wrapRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  const { data: catalog = [], isLoading } = useQuery({
    queryKey: ['roughMaterialCatalog'],
    queryFn: async () => {
      const res = await base44.functions.invoke('getRoughMaterialCatalog', {});
      return res?.data?.items || [];
    },
    staleTime: 1000 * 60 * 30,
  });

  useEffect(() => {
    const onDown = (e) => {
      const inside = wrapRef.current?.contains(e.target) || listRef.current?.contains(e.target);
      if (!inside) setOpen(false);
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
  const matches = catalog.filter(c => !term || c.name.toLowerCase().includes(term) || c.sku.includes(term));

  return (
    <div ref={wrapRef} className="relative">
      <Input
        ref={inputRef}
        value={value || ''}
        placeholder="Select or type a material"
        onChange={e => { onTextChange(e.target.value); setTyped(true); openList(); }}
        onFocus={e => { setTyped(false); if (value === PLACEHOLDER) e.target.select(); openList(); }}
        className="h-7 text-xs pr-6"
      />
      <ChevronDown className="w-3.5 h-3.5 absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
      {open && createPortal(
        <div
          ref={listRef}
          style={{ position: 'fixed', top: pos.top, left: pos.left, pointerEvents: 'auto' }}
          className="z-[100] w-[460px] max-w-[90vw] max-h-64 overflow-y-auto overscroll-contain rounded-md border bg-popover text-popover-foreground shadow-lg"
        >
          {isLoading ? (
            <div className="flex items-center gap-2 p-3 text-xs text-muted-foreground">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading template materials…
            </div>
          ) : matches.length === 0 ? (
            <div className="p-3 text-xs text-muted-foreground">No template materials match. Your text will be used as-is.</div>
          ) : (
            matches.map(c => (
              <button
                type="button"
                key={`${c.name}-${c.sku}`}
                onMouseDown={e => e.preventDefault()}
                onClick={() => { onPick(c); setOpen(false); }}
                className="w-full flex items-center justify-between gap-3 px-2 py-1.5 text-xs text-left hover:bg-accent hover:text-accent-foreground"
              >
                <span className="truncate">{c.name}</span>
                <span className="font-mono text-muted-foreground shrink-0">{c.sku}</span>
              </button>
            ))
          )}
        </div>,
        document.body
      )}
    </div>
  );
}