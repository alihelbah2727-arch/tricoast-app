import React from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import OnlineFieldsEditor from '@/components/materialorders/OnlineFieldsEditor';
import HdMaterialNameField from '@/components/materials/HdMaterialNameField';
import MaterialOriginTag from '@/components/materialorders/MaterialOriginTag';
import { summarizeAfsChanges } from '@/lib/afsInlineChanges';

/**
 * One row in the "Select Materials to Send" list.
 * When selected, the row expands to editable fields (Material / SKU / Store / Qty / Unit Price / Description)
 * whose values live in `overrides` (transient local state on the parent) and feed ONLY the outgoing PO.
 * The original MaterialLineItem record is never mutated by these edits.
 */
export default function SendMaterialRow({
  material,
  selected,
  highlighted,
  overrides,
  afsChange,
  onToggle,
  onToggleHighlight,
  onOverrideChange,
  onSourceChange,
  onEtaChange,
  onOrderDateChange,
  onOnlineStatusChange,
  onMarkReceived,
}) {
  const o = overrides[material.id] || material;
  // Online materials carry an ETA / order date / order status. Those fields are
  // shown as soon as the row is marked Online, even before it is selected, so
  // purchasing can enter the online ETA right after choosing the source.
  const showOnlineFields = material.source === 'Online' && !material._afs;

  return (
    <div className={`p-3 rounded-lg border gap-4 ${selected ? 'border-primary/40 bg-primary/5' : 'hover:bg-muted/50'}`}>
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 flex-1">
          <input
            type="checkbox"
            checked={selected}
            onChange={onToggle}
            className="w-4 h-4 rounded border-gray-300 text-primary focus:ring-primary"
          />
          <div className="flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <p className="text-sm font-medium">{material.material}</p>
              <MaterialOriginTag
                afs={!!material._afs || !!afsChange}
                label={material._afs ? (material._afsType === 'added' ? 'Added by AFS' : 'Changed by AFS') : undefined}
              />
            </div>
            <p className="text-xs text-muted-foreground">{material.sku || 'No SKU'}</p>
            {afsChange && (
              <p className="text-[10px] text-[#B4460F] leading-snug mt-0.5">
                {summarizeAfsChanges(afsChange.changes)}
              </p>
            )}
          </div>
        </div>

        {!material._afs && (
          <Select
            value={material.source === 'Stock' || material.source === 'Online' ? material.source : 'N/A'}
            onValueChange={(value) => onSourceChange?.(value)}
          >
            <SelectTrigger
              className={`h-8 w-28 text-xs ${
                material.source === 'Online' ? 'border-blue-300 bg-blue-50 text-blue-700'
                : material.source === 'Stock' ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                : ''
              }`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="N/A">N/A</SelectItem>
              <SelectItem value="Stock">Stock</SelectItem>
              <SelectItem value="Online">Online</SelectItem>
            </SelectContent>
          </Select>
        )}

        <Button
          size="sm"
          variant={highlighted ? 'default' : 'outline'}
          className={highlighted ? 'bg-yellow-400 hover:bg-yellow-500 text-black' : ''}
          onClick={onToggleHighlight}
        >
          {highlighted ? '★' : '☆'}
        </Button>
      </div>

      {!selected && showOnlineFields && (
        <div className="mt-3">
          <OnlineFieldsEditor
            material={material}
            onEta={onEtaChange}
            onOrderDate={onOrderDateChange}
            onOrderStatus={onOnlineStatusChange}
            onMarkReceived={onMarkReceived}
          />
        </div>
      )}

      {selected && (
        <div className="mt-3 pt-3 border-t border-primary/10 grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div>
            <label className="text-xs text-muted-foreground mb-0.5 block">Qty</label>
            <div className="flex gap-2">
              <Input
                type="number"
                value={o.quantity ?? 1}
                onChange={(e) => onOverrideChange('quantity', e.target.value)}
                onBlur={(e) => onOverrideChange('quantity', parseFloat(e.target.value) || 1)}
                className="h-8 text-sm flex-1"
              />
              <Select
                value={o.qty_unit || 'Each'}
                onValueChange={(value) => onOverrideChange('qty_unit', value)}
              >
                <SelectTrigger className="h-8 w-24 text-xs shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Each">Each</SelectItem>
                  <SelectItem value="FT">FT</SelectItem>
                  <SelectItem value="SQFT">SQFT</SelectItem>
                  <SelectItem value="CZ">CZ</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-0.5 block">Unit Price</label>
            <Input
              type="number"
              value={o.unit_price ?? 0}
              onChange={(e) => onOverrideChange('unit_price', e.target.value)}
              onBlur={(e) => onOverrideChange('unit_price', parseFloat(e.target.value) || 0)}
              className="h-8 text-sm"
            />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-0.5 block">SKU</label>
            <Input
              value={o.sku || ''}
              onChange={(e) => onOverrideChange('sku', e.target.value)}
              placeholder="SKU"
              className="h-8 text-sm"
            />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-0.5 block">Store</label>
            <Input
              value={o.store || ''}
              onChange={(e) => onOverrideChange('store', e.target.value)}
              placeholder="Store"
              className="h-8 text-sm"
            />
          </div>
          <div className="sm:col-span-4">
            <label className="text-xs text-muted-foreground mb-0.5 block">Material Name</label>
            <HdMaterialNameField
              value={o.material || ''}
              onChange={(v) => onOverrideChange('material', v)}
              onPick={(product) => {
                if (product.name) onOverrideChange('material', product.name);
                if (product.sku) onOverrideChange('sku', product.sku);
                if (typeof product.unit_price === 'number' && product.unit_price > 0) onOverrideChange('unit_price', product.unit_price);
                if (product.description) onOverrideChange('description', product.description);
              }}
              className="h-8 text-sm"
            />
          </div>
          <div className="sm:col-span-4">
            <label className="text-xs text-muted-foreground mb-0.5 block">Description</label>
            <Input
              value={o.description || ''}
              onChange={(e) => onOverrideChange('description', e.target.value)}
              placeholder="Description"
              className="h-8 text-sm"
            />
          </div>
          <p className="sm:col-span-4 text-[11px] text-muted-foreground">
            Edits apply to this PO only and won't change the original material order.
          </p>
          {showOnlineFields && (
            <OnlineFieldsEditor
              material={material}
              onEta={onEtaChange}
              onOrderDate={onOrderDateChange}
              onOrderStatus={onOnlineStatusChange}
              onMarkReceived={onMarkReceived}
            />
          )}
        </div>
      )}
    </div>
  );
}