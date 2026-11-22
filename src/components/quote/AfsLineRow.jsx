import React, { useState, useRef } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { ChevronDown, ChevronUp, Check, X, Trash2, Package, CircleDollarSign } from 'lucide-react';
import SkuInput from '@/components/quote/SkuInput';
import MaterialSearch from '@/components/quote/MaterialSearch';
import { useAfsLabels } from '@/lib/i18n/afsFr';

const num = (v) => parseFloat(v) || 0;

const C = {
  subtle: '#f8fafc',
  border: '#e2e8f0',
  inputBorder: '#cbd5e1',
  emerald: '#10b981',
  amber: '#f59e0b',
  amberBadgeBg: '#fef3c7',
  amberBadgeText: '#92400e',
  textPrimary: '#0f172a',
  textSecondary: '#64748b',
};

const rowDiff = (row) => {
  const originalVal = num(row.retail) > 0 ? num(row.retail) : num(row.total_allowance);
  const afsTotal = num(row.price_per_unit_sold) * (num(row.quantity) || 1);
  return afsTotal - originalVal;
};

// One original material line, shown read-only with a "Change" button that
// expands an inline editor for the AFS sold unit price (+ qty + description).
// Live-updates the parent row as the user types so panel totals refresh; Save
// collapses the editor, Cancel restores the snapshot taken on expand.
export default function AfsLineRow({ row, index, onUpdate, onDelete, isMobile = false, materials = [], initiallyEditing = false, onCreateMaterial }) {
  const tx = useAfsLabels();
  const [editing, setEditing] = useState(initiallyEditing);
  const snapshotRef = useRef(null);
  // True once the user has entered edit mode for this row, so collapsing and
  // reopening preserves any in-progress (unsaved) draft values. Cleared only
  // on Save or Cancel, which end the edit session.
  const draftStartedRef = useRef(false);

  const diff = rowDiff(row);
  const hasAfs = num(row.price_per_unit_sold) > 0;
  const isAddon = row._origin === 'added';

  // When a material is picked from the dropdown, auto-fill the catalog-derived
  // fields (sku, store, description, unit price) — same behavior as the Quote
  // Builder's MaterialLines. Free rows that aren't in the catalog keep their
  // existing values untouched.
  // `picked` is a Home Depot search result: it carries the SKU, price and
  // description that a shared-catalog row would otherwise supply.
  const selectMaterial = (name, picked = null) => {
    const selected = picked || materials.find((m) => m.name === name);
    if (selected) {
      onUpdate(index, {
        ...row,
        material: name,
        sku: selected.sku || row.sku || '',
        store: selected.store || row.store || '',
        description: selected.description || row.description || '',
        unit_price: typeof selected.unit_price === 'number' && selected.unit_price > 0
          ? selected.unit_price
          : row.unit_price,
      });
    } else {
      set('material', name);
    }
  };

  // Saves a material the user typed into the picker to their own material list
  // (handled by the configurator) and applies it to this row, filling the same
  // fields a catalog pick would.
  const createMaterial = async (draft) => {
    if (!onCreateMaterial) return null;
    const saved = await onCreateMaterial(draft);
    if (saved) {
      onUpdate(index, {
        ...row,
        material: saved.name,
        sku: saved.sku || row.sku || '',
        store: saved.store || row.store || '',
        description: saved.description || row.description || '',
        unit_price: num(saved.unit_price) > 0 ? saved.unit_price : row.unit_price,
      });
    }
    return saved;
  };

  const beginEdit = () => {
    // Only take a fresh snapshot and (for parent rows) blank the replacement
    // fields on the FIRST entry into edit mode. Re-opening after collapsing
    // keeps any in-progress draft values intact.
    if (!draftStartedRef.current) {
      snapshotRef.current = { ...row };
      // Replace flow (parent / sold-contract materials): open the editor with
      // blank fields so the user enters the replacement material from scratch.
      // The baseline (retail, total_allowance, unit_price, material_allowance)
      // and the original name/SKU/description (_orig_*) are preserved, so the
      // cost difference and contract notes still reflect the material being
      // replaced. Cancel restores the snapshot; save commits the replacement,
      // which flows through the existing AFS add-on save to the quote/contract.
      const alreadyEdited =
        (row._orig_sku != null && String(row._orig_sku) !== String(row.sku || '')) ||
        (row._orig_material && String(row._orig_material) !== String(row.material || '')) ||
        (row._orig_description && String(row._orig_description) !== String(row.description || '')) ||
        (row._orig_quantity != null && String(row.quantity ?? '').trim() !== '' && Math.abs(num(row._orig_quantity) - num(row.quantity)) > 0.0001);
      if (row._origin === 'parent' && !(num(row.price_per_unit_sold) > 0) && !alreadyEdited) {
        // First edit of an original sold-contract line: open the replacement
        // form with blank fields so the user enters the new material/price from
        // scratch. If the row already carries a saved AFS price (a restored
        // draft or a prior committed edit), keep the existing values so the
        // user can tweak them without losing their saved work.
        onUpdate(index, {
          ...row,
          // Carry the material name into the replacement form; leave the other
          // replacement fields blank for the user to enter.
          sku: '',
          description: '',
          quantity: '',
          price_per_unit_sold: '',
        });
      }
      draftStartedRef.current = true;
    }
    setEditing(true);
  };

  // Collapse the editor while keeping any in-progress draft values, so the
  // user can reopen and continue editing without losing what they typed.
  const collapseEdit = () => {
    setEditing(false);
  };

  const cancelEdit = () => {
    if (snapshotRef.current) onUpdate(index, snapshotRef.current);
    snapshotRef.current = null;
    draftStartedRef.current = false;
    setEditing(false);
  };

  const saveEdit = () => {
    snapshotRef.current = null;
    draftStartedRef.current = false;
    setEditing(false);
  };

  const set = (field, value) => onUpdate(index, { ...row, [field]: value });

  // The header always shows the ORIGINAL sold-contract material (name, SKU,
  // description), never the live edited values, so editing the change fields
  // doesn't alter it. Added lines have no originals and use their live values.
  const hasOrig = row._origin !== 'added';
  const displayMaterial = (hasOrig && row._orig_material) || row.material || '';
  const displaySku = (hasOrig && row._orig_sku) || (hasOrig ? '' : row.sku) || '';
  const displayDescription = (hasOrig && row._orig_description) || (hasOrig ? '' : row.description) || '';
  const displayIsCustomerSupplied = displaySku === 'Customer Supplied';

  // ---- Material summary header (read-only) ----
  // Shown collapsed, and also pinned at the top of the inline editor so the
  // user can see which material they are editing.
  const summaryHeader = (
    <div className="px-3 py-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <div className="text-sm font-semibold truncate" style={{ color: C.textPrimary }}>
              {displayMaterial || '—'}
            </div>
            {isAddon && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                <Package className="w-3 h-3" /> {tx('Add-on')}
              </span>
            )}
          </div>
          {displaySku ? (
            displayIsCustomerSupplied ? (
              <span className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-teal-50 text-teal-800 border border-teal-200">
                <Package className="w-3 h-3" /> {tx('Customer Supplied')}
              </span>
            ) : (
              <div className="text-[11px] mt-0.5" style={{ color: C.textSecondary }}>{tx('SKU: {sku}', { sku: displaySku })}</div>
            )
          ) : null}
          {displayDescription ? (
            <div className="text-[11px] mt-0.5 truncate" style={{ color: C.textSecondary }}>{displayDescription}</div>
          ) : null}
        </div>
        <div className="text-right shrink-0">
          <div className="text-[10px] uppercase tracking-wide" style={{ color: C.textSecondary }}>
            {tx('Qty {qty}', { qty: num(row._orig_quantity || row.quantity).toFixed(2) })}
          </div>
          {num(row.unit_price) > 0 && (
            <div className="text-sm font-semibold mt-0.5" style={{ color: C.textPrimary }}>
              <span className="text-[9px] uppercase tracking-wide font-medium mr-1" style={{ color: C.textSecondary }}>{tx('Unit Price')}</span>${num(row.unit_price).toFixed(2)}
            </div>
          )}
          {num(row.material_allowance) > 0 && (
            <div className="text-[10px] mt-0.5" style={{ color: C.textSecondary }}>
              <span className="font-medium">{tx('Allowance')}</span> ${num(row.material_allowance).toFixed(2)}
            </div>
          )}
        </div>
      </div>

      {hasAfs && (
        <div className="mt-2 flex items-center gap-2">
          <span className="text-[10px] uppercase tracking-wide font-medium" style={{ color: C.textSecondary }}>
            {tx('AFS ${price} / unit', { price: num(row.price_per_unit_sold).toFixed(2) })}
          </span>
          <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold" style={{ background: C.amberBadgeBg, color: C.amberBadgeText }}>
            {diff >= 0 ? '+' : '-'}${Math.abs(diff).toFixed(2)}
          </span>
        </div>
      )}
    </div>
  );

  // ---- Read-only summary row ----
  const readOnlyRow = (
    <div className="rounded-md border" style={{ background: '#fff', borderColor: C.border, borderRadius: 6 }}>
      {summaryHeader}

      <div className="border-t flex items-stretch" style={{ borderColor: C.border }}>
        <button
          onClick={beginEdit}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold transition-colors hover:bg-slate-50"
          style={{ color: C.emerald }}
        >
          <ChevronDown className="w-3.5 h-3.5" />
          {tx('Change')}
        </button>
        {onDelete && !isAddon && (
          <button
            onClick={() => onDelete(index)}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold border-l transition-colors hover:bg-red-50"
            style={{ borderColor: C.border, color: '#dc2626' }}
            title={tx('Remove this material and credit it back to the customer')}
          >
            <Trash2 className="w-3.5 h-3.5" />
            {tx('Remove')}
          </button>
        )}
        {onDelete && isAddon && (
          <button
            onClick={() => onDelete(index)}
            className="flex items-center justify-center px-3 text-xs font-medium border-l transition-colors hover:bg-red-50 hover:text-destructive"
            style={{ borderColor: C.border, color: C.textSecondary }}
            title={tx('Remove this added line')}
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
        if (e.key === 'Enter' && !e.shiftKey && !(e.target.tagName === 'TEXTAREA')) {
          e.preventDefault();
          saveEdit();
        }
      }}
    >
      {summaryHeader}

      <div className="border-t" style={{ borderColor: C.border }}>
        <div className="px-3 pt-2 flex items-center justify-end gap-1">
          {onDelete && (
            <button
              onClick={() => onDelete(index)}
              className="w-7 h-7 flex items-center justify-center rounded-md transition-colors hover:bg-amber-50"
              style={{ color: isAddon ? C.textSecondary : C.amberBadgeText }}
              title={isAddon ? tx('Remove this added line') : tx('Credit this material back to the customer')}
            >
              {isAddon ? <Trash2 className="w-3.5 h-3.5" /> : <CircleDollarSign className="w-3.5 h-3.5" />}
            </button>
          )}
          <button
            onClick={collapseEdit}
            className="w-7 h-7 flex items-center justify-center rounded-md transition-colors hover:bg-slate-100"
            style={{ color: C.textSecondary }}
            title={tx('Collapse (keep edits)')}
          >
            <ChevronUp className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="px-3 py-2.5 space-y-2.5">
        <div>
          <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.textSecondary }}>
            {tx('Material Title')}
          </label>
          <MaterialSearch
            value={row.material}
            materials={materials}
            onChange={selectMaterial}
            onCreateMaterial={createMaterial}
            triggerClassName="h-9 text-sm font-medium"
          />
        </div>

        <div>
          <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.textSecondary }}>
            SKU
          </label>
          <SkuInput
            value={row.sku || ''}
            onChange={(v) => set('sku', v)}
            className="h-9 text-xs font-mono"
          />
        </div>

        <div>
          <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.textSecondary }}>
            Description
          </label>
          <Input
            value={row.description}
            onChange={(e) => set('description', e.target.value)}
            placeholder={tx('Description')}
            className="h-9 text-xs"
            style={{ borderColor: C.inputBorder }}
          />
        </div>

        <div className="grid grid-cols-1 gap-2">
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
        </div>

        <div>
          <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.emerald }}>
            {isAddon ? tx('Add-on Unit Price') : tx('AFS Sold Unit Price')}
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

        {hasAfs ? (
          <div className="flex items-center justify-between pt-1 border-t" style={{ borderColor: C.border }}>
            <span className="text-[11px]" style={{ color: C.textSecondary }}>{tx('Cost difference')}</span>
            <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold" style={{ background: C.amberBadgeBg, color: C.amberBadgeText }}>
              {diff >= 0 ? '+' : '-'}${Math.abs(diff).toFixed(2)}
            </span>
          </div>
        ) : (
          <div className="flex items-center justify-between pt-1 border-t" style={{ borderColor: C.border }}>
            <span className="text-[11px]" style={{ color: C.textSecondary }}>{tx('Cost difference')}</span>
            <span className="text-[11px] italic" style={{ color: C.textSecondary }}>{tx('enter AFS unit price')}</span>
          </div>
        )}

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

  return editing ? editorRow : readOnlyRow;
}