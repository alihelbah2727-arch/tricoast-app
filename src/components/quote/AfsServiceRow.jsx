import React, { useState, useRef } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { ChevronDown, ChevronUp, Check, X, Trash2, Wrench, CircleDollarSign } from 'lucide-react';
import { useAfsLabels } from '@/lib/i18n/afsFr';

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

// Added services contribute their full catalog unit price as a scope addition.
// Parent services have no AFS adjustment (no price field) — they can only be
// removed (credit). Returns the per-row delta used by the panel totals.
const rowValue = (row) => {
  if (row._origin === 'added') return num(row.unit_price) * (num(row.quantity) || 1);
  // An approved custom parent service repriced via AFS — the adjustment is
  // the new AFS total minus the original approved total.
  if (row.is_custom && num(row.price_per_unit_sold) > 0) {
    const originalVal = num(row.total_price) > 0 ? num(row.total_price) : num(row.unit_price) * (num(row.quantity) || 1);
    const afsTotal = num(row.price_per_unit_sold) * (num(row.quantity) || 1);
    return afsTotal - originalVal;
  }
  return 0;
};

// One service line in the AFS configurator. Added rows come straight from the
// service catalog (name + unit price set there) and stay editable for quantity,
// description and — for custom lines added by hand — name and price. Parent rows
// are display-only with a delete (credit) action.
export default function AfsServiceRow({ row, index, onUpdate, onDelete, isMobile = false, initiallyEditing = false }) {
  const tx = useAfsLabels();
  const [editing, setEditing] = useState(initiallyEditing);
  const snapshotRef = useRef(null);

  const isAddon = row._origin === 'added';
  const total = num(row.unit_price) * (num(row.quantity) || 1);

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
                  {tx('Added')}
                </span>
              )}
              {row.is_custom && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 shrink-0" title={tx('Custom line item name')}>
                  {tx('Custom · {status}', {
                    status: row.approval_status === 'Approved' ? tx('Approved')
                      : row.approval_status === 'Pending' ? tx('Pending approval')
                        : row.approval_status === 'Rejected' ? tx('Rejected') : tx('Custom'),
                  })}
                </span>
              )}
            </div>
            {row.description ? (
              <div className="text-[11px] mt-0.5 truncate" style={{ color: C.textSecondary }}>{row.description}</div>
            ) : null}
          </div>
          <div className="text-right shrink-0">
            <div className="text-[10px] uppercase tracking-wide" style={{ color: C.textSecondary }}>
              {tx('Qty {qty}', { qty: num(row.quantity).toFixed(2) })}
            </div>
            <div className="text-sm font-semibold mt-0.5" style={{ color: C.textPrimary }}>
              ${(num(row.total_price) > 0 ? num(row.total_price) : total).toFixed(2)}
            </div>
          </div>
        </div>

        {isAddon && (
          <div className="mt-2 flex items-center gap-2">
            <span className="text-[10px] uppercase tracking-wide font-medium" style={{ color: C.textSecondary }}>
              {tx('Unit ${price} / unit', { price: num(row.unit_price).toFixed(2) })}
            </span>
            <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold" style={{ background: '#dcfce7', color: '#166534' }}>
              +${rowValue(row).toFixed(2)}
            </span>
          </div>
        )}
        {!isAddon && row.is_custom && num(row.price_per_unit_sold) > 0 && (() => {
          const originalVal = num(row.total_price) > 0 ? num(row.total_price) : num(row.unit_price) * (num(row.quantity) || 1);
          const afsTotal = num(row.price_per_unit_sold) * (num(row.quantity) || 1);
          const diff = afsTotal - originalVal;
          return (
            <div className="mt-2 flex items-center gap-2">
              <span className="text-[10px] uppercase tracking-wide font-medium" style={{ color: C.textSecondary }}>
                {tx('AFS ${price} / unit', { price: num(row.price_per_unit_sold).toFixed(2) })}
              </span>
              <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold" style={{ background: C.amberBadgeBg, color: C.amberBadgeText }}>
                {diff >= 0 ? '+' : '-'}${Math.abs(diff).toFixed(2)}
              </span>
            </div>
          );
        })()}
      </div>

      <div className="border-t flex items-stretch" style={{ borderColor: C.border }}>
        {(isAddon || (!isAddon && row.is_custom)) && (
          <button
            onClick={beginEdit}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold transition-colors hover:bg-slate-50"
            style={{ color: C.emerald }}
          >
            <ChevronDown className="w-3.5 h-3.5" />
            {tx('Change')}
          </button>
        )}
        {onDelete && !isAddon && (
          <button
            onClick={() => onDelete(index)}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold transition-colors hover:bg-amber-50"
            style={{ color: C.amberBadgeText }}
            title={tx('Credit this service back to the customer')}
          >
            <CircleDollarSign className="w-3.5 h-3.5" />
            {tx('Credit to Customer')}
          </button>
        )}
        {onDelete && isAddon && (
          <button
            onClick={() => onDelete(index)}
            className="flex items-center justify-center px-3 text-xs font-medium border-l transition-colors hover:bg-red-50 hover:text-destructive"
            style={{ borderColor: C.border, color: C.textSecondary }}
            title={tx('Remove this added service')}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );

  // ---- Inline editor (expanded) — added services only ----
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
                title={tx('Remove this added service')}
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

        {row.is_custom && (
          <div>
            <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.textSecondary }}>
              {tx('Line Item')}
            </label>
            <Input
              value={row.line_item_name || ''}
              onChange={e => set('line_item_name', e.target.value)}
              placeholder={tx('Enter custom line item name')}
              className="h-9 text-xs"
              style={{ borderColor: C.inputBorder }}
            />
          </div>
        )}

        <div>
          <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.textSecondary }}>
            {tx('Description')}
          </label>
          <textarea
            value={row.description || ''}
            onChange={e => set('description', e.target.value)}
            placeholder={tx('Describe this line item...')}
            rows={2}
            className="w-full rounded-md border bg-transparent px-2 py-1.5 text-xs resize-none"
            style={{ borderColor: C.inputBorder, color: C.textPrimary }}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.textSecondary }}>
              {tx('Quantity')}
            </label>
            <Input
              type="number"
              inputMode="decimal"
              value={row.quantity}
              onChange={(e) => {
                // Keep the line total in step with the quantity (quantity × unit
                // price) so the amount shown on this row, in the contract notes
                // preview and on the saved add-on all reflect the configured
                // quantity instead of a stale total.
                const q = num(e.target.value) || 1;
                onUpdate(index, { ...row, quantity: e.target.value, total_price: num(row.unit_price) * q });
              }}
              className="h-9 text-xs"
              style={{ borderColor: C.inputBorder }}
            />
          </div>
          <div>
            <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.textSecondary }}>
              {tx('Unit Price')}
            </label>
            {row.is_custom ? (
              <Input
                type="number"
                inputMode="decimal"
                value={row.unit_price}
                onChange={(e) => {
                  const up = num(e.target.value);
                  onUpdate(index, { ...row, unit_price: up, total_price: up * (num(row.quantity) || 1) });
                }}
                className="h-9 text-xs"
                style={{ borderColor: C.inputBorder }}
              />
            ) : (
              <div className="h-9 flex items-center text-xs font-medium px-2 rounded-md border" style={{ borderColor: C.border, color: C.textPrimary }}>
                {num(row.unit_price).toFixed(2)}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between pt-1 border-t" style={{ borderColor: C.border }}>
          <span className="text-[11px]" style={{ color: C.textSecondary }}>{tx('Addition total')}</span>
          <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold" style={{ background: '#dcfce7', color: '#166534' }}>
            +${rowValue(row).toFixed(2)}
          </span>
        </div>

        <div className="flex gap-2 pt-1">
          <Button
            onClick={saveEdit}
            className="flex-1 h-9 text-xs font-semibold gap-1.5"
            style={{ background: C.emerald, color: '#fff', borderRadius: 6 }}
          >
            <Check className="w-3.5 h-3.5" /> {tx('Save')}
          </Button>
          <Button
            variant="outline"
            onClick={cancelEdit}
            className="h-9 px-4 text-xs font-semibold gap-1.5"
            style={{ borderRadius: 6 }}
          >
            <X className="w-3.5 h-3.5" /> {tx('Cancel')}
          </Button>
        </div>
      </div>
    </div>
  );

  // ---- Inline editor for parent custom services (expanded) ----
  // An approved custom line from the parent contract can be repriced in AFS.
  // The editor shows the line name, description, quantity, and a new AFS sold
  // unit price; the adjustment is the new AFS total minus the original total.
  const parentCustomEditorRow = (
    <div
      className="rounded-md border-2"
      style={{ background: '#fff', borderColor: C.emerald, borderRadius: 6 }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey && !(e.target.tagName === 'TEXTAREA')) {
          e.preventDefault();
          saveEdit();
        }
      }}
    >
      <div className="px-3 py-2.5 space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <Wrench className="w-3.5 h-3.5 shrink-0" style={{ color: C.textSecondary }} />
              <div className="text-sm font-semibold truncate" style={{ color: C.textPrimary }}>
                {row.line_item_name || '—'}
              </div>
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
                {tx('Custom · {status}', { status: row.approval_status === 'Approved' ? tx('Approved') : tx('Pending approval') })}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onDelete && (
              <button
                onClick={() => onDelete(index)}
                className="w-7 h-7 flex items-center justify-center rounded-md transition-colors hover:bg-amber-50"
                style={{ color: C.amberBadgeText }}
                title={tx('Credit this service back to the customer')}
              >
                <CircleDollarSign className="w-3.5 h-3.5" />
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
            {tx('Line Item Name')}
          </label>
          <Input
            value={row.line_item_name || ''}
            onChange={e => set('line_item_name', e.target.value)}
            placeholder={tx('Custom line item name')}
            className="h-9 text-xs"
            style={{ borderColor: C.inputBorder }}
          />
        </div>

        <div>
          <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.textSecondary }}>
            {tx('Description')}
          </label>
          <textarea
            value={row.description || ''}
            onChange={e => set('description', e.target.value)}
            placeholder={tx('Describe this line item...')}
            rows={2}
            className="w-full rounded-md border bg-transparent px-2 py-1.5 text-xs resize-none"
            style={{ borderColor: C.inputBorder, color: C.textPrimary }}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.textSecondary }}>
              {tx('Quantity')}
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
          <div>
            <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.emerald }}>
              {tx('AFS Sold Unit Price')}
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
        </div>

        {(() => {
          const originalVal = num(row.total_price) > 0 ? num(row.total_price) : num(row.unit_price) * (num(row.quantity) || 1);
          const afsTotal = num(row.price_per_unit_sold) * (num(row.quantity) || 1);
          const diff = afsTotal - originalVal;
          const hasAfs = num(row.price_per_unit_sold) > 0;
          return (
            <div className="flex items-center justify-between pt-1 border-t" style={{ borderColor: C.border }}>
              <span className="text-[11px]" style={{ color: C.textSecondary }}>
                {hasAfs
                  ? tx('Original ${orig} → AFS ${afs}', { orig: originalVal.toFixed(2), afs: afsTotal.toFixed(2) })
                  : tx('Original ${orig}', { orig: originalVal.toFixed(2) })}
              </span>
              <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold" style={{ background: hasAfs ? C.amberBadgeBg : '#f1f5f9', color: hasAfs ? C.amberBadgeText : C.textSecondary }}>
                {hasAfs ? `${diff >= 0 ? '+' : '-'}$${Math.abs(diff).toFixed(2)}` : tx('enter AFS price')}
              </span>
            </div>
          );
        })()}

        <div className="flex gap-2 pt-1">
          <Button
            onClick={saveEdit}
            className="flex-1 h-9 text-xs font-semibold gap-1.5"
            style={{ background: C.emerald, color: '#fff', borderRadius: 6 }}
          >
            <Check className="w-3.5 h-3.5" /> {tx('Save')}
          </Button>
          <Button
            variant="outline"
            onClick={cancelEdit}
            className="h-9 px-4 text-xs font-semibold gap-1.5"
            style={{ borderRadius: 6 }}
          >
            <X className="w-3.5 h-3.5" /> {tx('Cancel')}
          </Button>
        </div>
      </div>
    </div>
  );

  if (editing && !isAddon && row.is_custom) return parentCustomEditorRow;
  return editing ? editorRow : readOnlyRow;
}