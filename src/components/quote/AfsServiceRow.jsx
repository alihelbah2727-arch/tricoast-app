import React, { useState, useRef } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { ChevronDown, ChevronUp, Check, X, Trash2, Wrench } from 'lucide-react';
import ServiceItemSearch from '@/components/quote/ServiceItemSearch';

const num = (v) => parseFloat(v) || 0;

const C = {
  border: '#e2e8f0',
  inputBorder: '#cbd5e1',
  emerald: '#10b981',
  amberBadgeBg: '#fef3c7',
  amberBadgeText: '#92400e',
  textPrimary: '#0f172a',
  textSecondary: '#64748b',
};

const rowDiff = (row) => {
  const qty = num(row.quantity) || 1;
  const originalVal = num(row.total_price) > 0 ? num(row.total_price) : num(row.unit_price) * qty;
  const afsTotal = num(row.price_per_unit_sold) * qty;
  return afsTotal - originalVal;
};

// One service line, shown read-only with a "Change" button that expands an
// inline editor for the AFS sold unit price (+ qty + name). Live-updates the
// parent row; Save collapses, Cancel restores the snapshot.
export default function AfsServiceRow({ row, index, onUpdate, onDelete, isMobile = false, initiallyEditing = false, services = [] }) {
  const [editing, setEditing] = useState(initiallyEditing);
  const snapshotRef = useRef(null);

  const diff = rowDiff(row);
  const hasAfs = num(row.price_per_unit_sold) > 0;
  const isAddon = row._origin === 'added';

  const beginEdit = () => {
    snapshotRef.current = { ...row };
    setEditing(true);
  };
  const cancelEdit = () => {
    if (snapshotRef.current) onUpdate(index, snapshotRef.current);
    snapshotRef.current = null;
    setEditing(false);
  };
  const saveEdit = () => {
    snapshotRef.current = null;
    setEditing(false);
  };
  const set = (field, value) => onUpdate(index, { ...row, [field]: value });

  // Picking a catalog service item fills name/number/description, and for
  // added rows also seeds the original unit price + total (parent rows keep
  // their locked contract price).
  const pickService = (patch) => {
    const next = {
      ...row,
      line_item_name: patch.line_item_name,
      description: patch.description,
      service_number: patch.service_number,
    };
    if (isAddon) {
      next.unit_price = patch.unit_price;
      next.total_price = (num(patch.unit_price) || 0) * (num(row.quantity) || 1);
    }
    onUpdate(index, next);
  };

  // ---- Read-only summary row ----
  const readOnlyRow = (
    <div className="rounded-md border" style={{ background: '#fff', borderColor: C.border, borderRadius: 6 }}>
      <div className="px-3 py-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Wrench className="w-3.5 h-3.5 shrink-0" style={{ color: C.textSecondary }} />
              <div className="text-sm font-semibold truncate" style={{ color: C.textPrimary }}>
                {row.line_item_name || '—'}
              </div>
              {isAddon && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                  Added
                </span>
              )}
            </div>
            {row.service_number ? (
              <div className="text-[11px] mt-0.5" style={{ color: C.textSecondary }}>#{row.service_number}</div>
            ) : null}
            {row.description ? (
              <div className="text-[11px] mt-0.5 truncate" style={{ color: C.textSecondary }}>{row.description}</div>
            ) : null}
          </div>
          <div className="text-right shrink-0">
            <div className="text-[10px] uppercase tracking-wide" style={{ color: C.textSecondary }}>
              Qty {num(row.quantity).toFixed(2)}
            </div>
            <div className="text-sm font-semibold mt-0.5" style={{ color: C.textPrimary }}>
              ${(num(row.total_price) > 0 ? num(row.total_price) : num(row.unit_price) * num(row.quantity)).toFixed(2)}
            </div>
          </div>
        </div>

        {hasAfs && (
          <div className="mt-2 flex items-center gap-2">
            <span className="text-[10px] uppercase tracking-wide font-medium" style={{ color: C.textSecondary }}>
              AFS ${num(row.price_per_unit_sold).toFixed(2)} / unit
            </span>
            <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold" style={{ background: C.amberBadgeBg, color: C.amberBadgeText }}>
              {diff >= 0 ? '+' : '-'}${Math.abs(diff).toFixed(2)}
            </span>
          </div>
        )}
      </div>

      <div className="border-t flex items-stretch" style={{ borderColor: C.border }}>
        <button
          onClick={beginEdit}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold transition-colors hover:bg-slate-50"
          style={{ color: C.emerald }}
        >
          <ChevronDown className="w-3.5 h-3.5" />
          Change
        </button>
        {onDelete && (
          <button
            onClick={() => onDelete(index)}
            className="flex items-center justify-center px-3 text-xs font-medium border-l transition-colors hover:bg-red-50 hover:text-destructive"
            style={{ borderColor: C.border, color: C.textSecondary }}
            title="Remove this service AFS line"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );

  // ---- Inline editor (expanded) ----
  const editorRow = (
    <div
      className="rounded-md border-2"
      style={{ background: '#fff', borderColor: C.emerald, borderRadius: 6 }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          saveEdit();
        }
      }}
    >
      <div className="px-3 py-2.5 space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold truncate" style={{ color: C.textPrimary }}>
              {row.line_item_name || '—'}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onDelete && (
              <button
                onClick={() => onDelete(index)}
                className="w-7 h-7 flex items-center justify-center rounded-md transition-colors hover:bg-red-50 hover:text-destructive"
                style={{ color: C.textSecondary }}
                title="Remove this service AFS line"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              onClick={cancelEdit}
              className="w-7 h-7 flex items-center justify-center rounded-md transition-colors hover:bg-slate-100"
              style={{ color: C.textSecondary }}
            >
              <ChevronUp className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div>
          <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.textSecondary }}>
            Service Item
          </label>
          <ServiceItemSearch value={row.line_item_name} items={services} onChange={pickService} />
        </div>

        {!isAddon && (
          <div>
            <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.textSecondary }}>
              Service # / Category
            </label>
            <Input
              value={row.service_number}
              onChange={(e) => set('service_number', e.target.value)}
              placeholder="Service number"
              className="h-9 text-xs font-mono"
            />
          </div>
        )}

        <div>
          <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.emerald }}>
            {isAddon ? 'Service Unit Price' : 'AFS Sold Unit Price'}
          </label>
          <Input
            type="number"
            inputMode="decimal"
            value={row.price_per_unit_sold}
            onChange={(e) => set('price_per_unit_sold', e.target.value)}
            placeholder="0.00"
            autoFocus
            className="h-9 text-sm font-semibold"
            style={{ borderColor: C.emerald }}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.textSecondary }}>
              Quantity
            </label>
            <Input
              type="number"
              inputMode="decimal"
              value={row.quantity}
              onChange={(e) => set('quantity', e.target.value)}
              className="h-9 text-xs"
              style={{ borderColor: C.inputBorder }}
            />
          </div>
          {!isAddon && (
            <div>
              <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.textSecondary }}>
                Orig $ / unit
              </label>
              <div className="h-9 flex items-center text-xs font-medium px-2 rounded-md border" style={{ borderColor: C.border, color: C.textPrimary }}>
                {num(row.unit_price).toFixed(2)}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between pt-1 border-t" style={{ borderColor: C.border }}>
          <span className="text-[11px]" style={{ color: C.textSecondary }}>Per-row delta</span>
          <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold" style={{ background: C.amberBadgeBg, color: C.amberBadgeText }}>
            {diff >= 0 ? '+' : '-'}${Math.abs(diff).toFixed(2)}
          </span>
        </div>

        <div className="flex gap-2 pt-1">
          <Button
            onClick={saveEdit}
            className="flex-1 h-9 text-xs font-semibold gap-1.5"
            style={{ background: C.emerald, color: '#fff', borderRadius: 6 }}
          >
            <Check className="w-3.5 h-3.5" /> Save
          </Button>
          <Button
            variant="outline"
            onClick={cancelEdit}
            className="h-9 px-4 text-xs font-semibold gap-1.5"
            style={{ borderRadius: 6 }}
          >
            <X className="w-3.5 h-3.5" /> Cancel
          </Button>
        </div>
      </div>
    </div>
  );

  return editing ? editorRow : readOnlyRow;
}