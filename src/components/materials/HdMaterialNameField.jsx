import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Input } from '@/components/ui/input';
import { Search } from 'lucide-react';
import useHdProductSearch from '@/lib/useHdProductSearch';
import HdProductResults from './HdProductResults';
import HdStockBadge from '@/components/quote/HdStockBadge';

const PANEL_HEIGHT = 340;

/**
 * Material name field used by the purchasing flows (purchase orders, standalone
 * POs, PO generation). Typing still edits the material name exactly as before;
 * the same text searches live homedepot.ca products, and picking a result hands
 * the product's name, SKU, price and stock back to the caller.
 */
export default function HdMaterialNameField({
  value,
  onChange,
  onPick,
  placeholder = 'Material name',
  className = 'h-8 text-sm',
  disabled,
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, width: 320 });
  const [pickedStock, setPickedStock] = useState('');
  const wrapRef = useRef(null);
  const panelRef = useRef(null);
  const hd = useHdProductSearch({ enabled: open });

  const openPanel = () => {
    if (disabled) return;
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect) return;
    const openUpward = window.innerHeight - rect.bottom < PANEL_HEIGHT && rect.top > PANEL_HEIGHT;
    setPos({
      top: openUpward ? Math.max(8, rect.top - PANEL_HEIGHT - 4) : rect.bottom + 4,
      left: Math.min(rect.left, Math.max(8, window.innerWidth - Math.max(rect.width, 360) - 8)),
      width: Math.max(rect.width, 360),
    });
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      const inside = wrapRef.current?.contains(e.target) || panelRef.current?.contains(e.target);
      if (!inside) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const pick = (product) => {
    setPickedStock(product.availability || '');
    onPick?.(product);
    setOpen(false);
  };

  return (
    <div ref={wrapRef} className="relative flex items-center gap-1">
      <Input
        value={value || ''}
        placeholder={placeholder}
        disabled={disabled}
        onChange={e => {
          const next = e.target.value;
          onChange?.(next);
          setPickedStock('');
          hd.setQuery(next);
        }}
        onFocus={() => { hd.setQuery(value || ''); openPanel(); }}
        className={`${className} flex-1 min-w-0`}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openPanel())}
        className="shrink-0 text-muted-foreground hover:text-foreground disabled:opacity-50"
        title="Search Home Depot"
      >
        <Search className="w-3.5 h-3.5" />
      </button>
      {pickedStock && <HdStockBadge availability={pickedStock} />}

      {open && createPortal(
        <div
          ref={panelRef}
          style={{ position: 'fixed', top: pos.top, left: pos.left, width: pos.width, pointerEvents: 'auto' }}
          className="z-[100] max-h-[340px] overflow-y-auto overscroll-contain rounded-md border bg-popover text-popover-foreground shadow-lg"
        >
          <HdProductResults
            results={hd.results}
            loading={hd.loading}
            error={hd.error}
            query={value || ''}
            onSelect={pick}
            onSearchAgain={(q) => hd.search(q)}
            maxHeight="max-h-60"
          />
          <div className="px-3 py-1.5 text-[11px] text-muted-foreground">
            Or keep typing to enter the material manually.
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}