import React, { useState, useRef } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { ChevronDown, ChevronUp, Check, X, Trash2, Wrench, CircleDollarSign, Plus } from 'lucide-react';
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

// One service line in the AFS configurator. Added rows are editable (name via
// catalog picker + quantity; unit price is fixed from the catalog). Parent rows
// are display-only with a delete (credit) action — services no longer carry an
// AFS sold-unit-price field.
export default function AfsServiceRow({ row, index, onUpdate, onDelete, isMobile = false, initiallyEditing = false, services = [], parentRenovationType = '' }) {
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

  // Picking a catalog service item fills name/number/description, and for
  // added rows also seeds the unit price + total (parent rows keep their
  // locked contract price). The picked item's service_type becomes the row's
  // category so the category dropdown stays in sync with the selection.
  const pickService = (patch) => {
    const next = {
      ...row,
      is_custom: false,
      line_item_name: patch.line_item_name,
      description: patch.description,
      service_number: patch.service_number,
      category: patch.service_type || row.category || '',
      renovation_type: patch.renovation_type || row.renovation_type || '',
    };
    if (isAddon) {
      next.unit_price = patch.unit_price;
      next.total_price = (num(patch.unit_price) || 0) * (num(row.quantity) || 1);
    }
    onUpdate(index, next);
  };

  // Renovation types available in the catalog. The parent quote's renovation
  // type is always offered first (even if the catalog has no rows for it) so a
  // new added service defaults to the same reno type as the job being quoted.
  const renovationTypes = (() => {
    const seen = new Set();
    const out = [];
    if (parentRenovationType && !seen.has(parentRenovationType)) {
      seen.add(parentRenovationType);
      out.push(parentRenovationType);
    }
    (services || []).forEach((s) => {
      const t = s.renovation_type;
      if (t && !seen.has(t)) { seen.add(t); out.push(t); }
    });
    return out;
  })();

  // The catalog's bare "Custom" placeholder (service type + line item both
  // "Custom") is dropped from the option lists: a custom line item is created
  // with the dedicated "Custom line item" control below, which needs no
  // category — so "Custom" is never offered as a Service Category. Every other
  // category (including e.g. "Custom Additions (Price TBD By Office)") stays.
  const isCustomPlaceholder = (s) => String(s.service_type || '').trim().toLowerCase() === 'custom'
    && String(s.line_item || '').trim().toLowerCase() === 'custom';

  // Catalog rows scoped to the selected renovation type. Falls back to the
  // full catalog when no renovation type is set so existing rows (saved before
  // this field existed) still surface their categories + line items.
  const renoScoped = (row.renovation_type
    ? (services || []).filter((s) => !s.renovation_type || s.renovation_type === 'All' || s.renovation_type === row.renovation_type)
    : (services || [])).filter((s) => !isCustomPlaceholder(s));

  // Service categories derived from the reno-scoped catalog (unique service_type
  // values). Drives the category dropdown; the line-item picker is then scoped
  // to the selected category.
  const categories = (() => {
    const seen = new Set();
    const out = [];
    renoScoped.forEach((s) => {
      const t = s.service_type;
      if (t && !seen.has(t)) { seen.add(t); out.push(t); }
    });
    return out.sort((a, b) => a.localeCompare(b));
  })();

  // Line items scoped to the selected category (within the reno-scoped set).
  // When no category is selected, surface the full reno-scoped catalog so the
  // picker can still show all line items for the chosen renovation type.
  const scopedItems = row.category
    ? renoScoped.filter((s) => s.service_type === row.category)
    : renoScoped;

  // Changing the renovation type clears any category + line item that no
  // longer belongs to it, so the pickers can't hold an incompatible selection.
  const changeRenovationType = (nextReno) => {
    const stillValidCat = nextReno
      ? (services || []).some((s) =>
          (!s.renovation_type || s.renovation_type === 'All' || s.renovation_type === nextReno) &&
          s.service_type === row.category && s.line_item === row.line_item_name)
      : false;
    const next = { ...row, renovation_type: nextReno };
    if (!stillValidCat) {
      next.category = '';
      next.line_item_name = '';
      next.description = '';
      next.service_number = '';
      if (isAddon) { next.unit_price = 0; next.total_price = 0; }
    }
    onUpdate(index, next);
  };

  // Changing the category clears any line item that no longer belongs to it,
  // so the picker can't hold an incompatible selection.
  const changeCategory = (nextCategory) => {
    const stillValid = nextCategory
      ? renoScoped.some((s) => s.service_type === nextCategory && s.line_item === row.line_item_name)
      : false;
    const next = { ...row, category: nextCategory };
    if (!stillValid) {
      next.line_item_name = '';
      next.description = '';
      next.service_number = '';
      if (isAddon) { next.unit_price = 0; next.total_price = 0; }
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
              {row.is_custom && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200 shrink-0" title="Custom line item">
                  Custom · {row.approval_status === 'Approved' ? 'Approved' : row.approval_status === 'Pending' ? 'Pending approval' : row.approval_status === 'Rejected' ? 'Rejected' : 'Custom'}
                </span>
              )}
            </div>
            {row.description ? (
              <div className="text-[11px] mt-0.5 truncate" style={{ color: C.textSecondary }}>{row.description}</div>
            ) : null}
          </div>
          <div className="text-right shrink-0">
            <div className="text-[10px] uppercase tracking-wide" style={{ color: C.textSecondary }}>
              Qty {num(row.quantity).toFixed(2)}
            </div>
            <div className="text-sm font-semibold mt-0.5" style={{ color: C.textPrimary }}>
              ${(num(row.total_price) > 0 ? num(row.total_price) : total).toFixed(2)}
            </div>
          </div>
        </div>

        {isAddon && (
          <div className="mt-2 flex items-center gap-2">
            <span className="text-[10px] uppercase tracking-wide font-medium" style={{ color: C.textSecondary }}>
              Unit ${num(row.unit_price).toFixed(2)} / unit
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
                AFS ${num(row.price_per_unit_sold).toFixed(2)} / unit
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
            Change
          </button>
        )}
        {onDelete && !isAddon && (
          <button
            onClick={() => onDelete(index)}
            className="flex-1 flex items-center justify-center gap-1.5 py-2 text-xs font-semibold transition-colors hover:bg-amber-50"
            style={{ color: C.amberBadgeText }}
            title="Credit this service back to the customer"
          >
            <CircleDollarSign className="w-3.5 h-3.5" />
            Credit to Customer
          </button>
        )}
        {onDelete && isAddon && (
          <button
            onClick={() => onDelete(index)}
            className="flex items-center justify-center px-3 text-xs font-medium border-l transition-colors hover:bg-red-50 hover:text-destructive"
            style={{ borderColor: C.border, color: C.textSecondary }}
            title="Remove this added service"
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
                title="Remove this added service"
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
            Renovation Type
          </label>
          <select
            value={row.renovation_type || ''}
            onChange={(e) => changeRenovationType(e.target.value)}
            className="h-9 w-full rounded-md border bg-transparent px-2 text-xs"
            style={{ borderColor: C.inputBorder, color: C.textPrimary }}
          >
            <option value="">All renovation types</option>
            {renovationTypes.map((rt) => (
              <option key={rt} value={rt}>{rt}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.textSecondary }}>
            Service Category
          </label>
          <select
            value={row.category || ''}
            onChange={(e) => changeCategory(e.target.value)}
            className="h-9 w-full rounded-md border bg-transparent px-2 text-xs"
            style={{ borderColor: C.inputBorder, color: C.textPrimary }}
          >
            <option value="">All categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-[10px] uppercase tracking-wide font-medium" style={{ color: C.textSecondary }}>
              Line Item
            </label>
            <button
              type="button"
              onClick={() => {
                const next = !row.is_custom;
                const patch = { is_custom: next };
                if (next) {
                  patch.service_number = '';
                } else {
                  patch.line_item_name = '';
                  patch.description = '';
                  if (isAddon) { patch.unit_price = 0; patch.total_price = 0; }
                }
                onUpdate(index, { ...row, ...patch });
              }}
              className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[11px] font-bold transition-colors"
              style={row.is_custom
                ? { background: C.emerald, color: '#fff', border: `1px solid ${C.emerald}` }
                : { background: C.amberBadgeBg, color: C.amberBadgeText, border: '1px solid #f59e0b' }}
              title={row.is_custom
                ? 'Switch back to picking a service from the catalog'
                : 'Add a custom line item that is not in the service catalog'}
            >
              {row.is_custom ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              Custom line item
            </button>
          </div>
          {row.is_custom ? (
            <Input
              value={row.line_item_name || ''}
              onChange={e => set('line_item_name', e.target.value)}
              placeholder="Enter custom line item name"
              className="h-9 text-xs"
              style={{ borderColor: C.inputBorder }}
            />
          ) : (
            <ServiceItemSearch value={row.line_item_name} items={scopedItems} onChange={pickService} />
          )}
        </div>

        <div>
          <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.textSecondary }}>
            Description
          </label>
          <textarea
            value={row.description || ''}
            onChange={e => set('description', e.target.value)}
            placeholder="Describe this line item..."
            rows={2}
            className="w-full rounded-md border bg-transparent px-2 py-1.5 text-xs resize-none"
            style={{ borderColor: C.inputBorder, color: C.textPrimary }}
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
              Unit Price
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
          <span className="text-[11px]" style={{ color: C.textSecondary }}>Addition total</span>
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
                Custom · {row.approval_status === 'Approved' ? 'Approved' : 'Pending'}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onDelete && (
              <button
                onClick={() => onDelete(index)}
                className="w-7 h-7 flex items-center justify-center rounded-md transition-colors hover:bg-amber-50"
                style={{ color: C.amberBadgeText }}
                title="Credit this service back to the customer"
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
            Line Item Name
          </label>
          <Input
            value={row.line_item_name || ''}
            onChange={e => set('line_item_name', e.target.value)}
            placeholder="Custom line item name"
            className="h-9 text-xs"
            style={{ borderColor: C.inputBorder }}
          />
        </div>

        <div>
          <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.textSecondary }}>
            Description
          </label>
          <textarea
            value={row.description || ''}
            onChange={e => set('description', e.target.value)}
            placeholder="Describe this line item..."
            rows={2}
            className="w-full rounded-md border bg-transparent px-2 py-1.5 text-xs resize-none"
            style={{ borderColor: C.inputBorder, color: C.textPrimary }}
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
          <div>
            <label className="text-[10px] uppercase tracking-wide font-medium block mb-1" style={{ color: C.emerald }}>
              AFS Sold Unit Price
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
                {hasAfs ? `Original $${originalVal.toFixed(2)} → AFS $${afsTotal.toFixed(2)}` : `Original $${originalVal.toFixed(2)}`}
              </span>
              <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold" style={{ background: hasAfs ? C.amberBadgeBg : '#f1f5f9', color: hasAfs ? C.amberBadgeText : C.textSecondary }}>
                {hasAfs ? `${diff >= 0 ? '+' : '-'}$${Math.abs(diff).toFixed(2)}` : 'enter AFS price'}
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

  if (editing && !isAddon && row.is_custom) return parentCustomEditorRow;
  return editing ? editorRow : readOnlyRow;
}