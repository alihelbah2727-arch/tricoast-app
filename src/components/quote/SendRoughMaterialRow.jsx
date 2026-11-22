import React from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/lib/quoteUtils';
import HdMaterialNameField from '@/components/materials/HdMaterialNameField';

/**
 * One row in the "Select Materials to Send" list for rough materials.
 * When selected, the row expands to editable override fields (Store Qty / Shop Qty / Unit Price / SKU / etc.)
 * whose values live in `overrides` (transient local state on the parent) and feed ONLY the outgoing PO.
 * The original RoughMaterialItem record is never mutated by these edits.
 */
export default function SendRoughMaterialRow({
  item,
  selected,
  highlighted,
  overrides,
  onToggle,
  onToggleHighlight,
  onOverrideChange,
}) {
  const o = overrides[item.id] || item;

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
            <p className="text-sm font-medium">{item.description}</p>
            <p className="text-xs text-muted-foreground">
              {item.sku || 'No SKU'} · Store: {item.store_qty ?? 0} · Shop: {item.shop_qty ?? 0}
              {item.unit_price ? ` · ${formatCurrency(item.unit_price)}` : ''}
            </p>
          </div>
        </div>

        <Button
          size="sm"
          variant={highlighted ? 'default' : 'outline'}
          className={highlighted ? 'bg-yellow-400 hover:bg-yellow-500 text-black' : ''}
          onClick={onToggleHighlight}
        >
          {highlighted ? '★' : '☆'}
        </Button>
      </div>

      {selected && (
        <div className="mt-3 pt-3 border-t border-primary/10 grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div>
            <label className="text-xs text-muted-foreground mb-0.5 block">Store Qty</label>
            <Input
              type="number"
              value={o.store_qty ?? 0}
              onChange={(e) => onOverrideChange('store_qty', e.target.value)}
              className="h-8 text-sm"
            />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-0.5 block">Shop Qty</label>
            <Input
              type="number"
              value={o.shop_qty ?? 0}
              onChange={(e) => onOverrideChange('shop_qty', e.target.value)}
              className="h-8 text-sm"
            />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-0.5 block">Unit Price</label>
            <Input
              type="number"
              value={o.unit_price ?? 0}
              onChange={(e) => onOverrideChange('unit_price', e.target.value)}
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
          <div className="sm:col-span-2">
            <label className="text-xs text-muted-foreground mb-0.5 block">Description</label>
            <HdMaterialNameField
              value={o.description || ''}
              onChange={(v) => onOverrideChange('description', v)}
              onPick={(product) => {
                if (product.name) onOverrideChange('description', product.name);
                if (product.sku) onOverrideChange('sku', product.sku);
                if (typeof product.unit_price === 'number' && product.unit_price > 0) onOverrideChange('unit_price', product.unit_price);
              }}
              placeholder="Description"
              className="h-8 text-sm"
            />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-0.5 block">Colour</label>
            <Input
              value={o.colour || ''}
              onChange={(e) => onOverrideChange('colour', e.target.value)}
              placeholder="Colour"
              className="h-8 text-sm"
            />
          </div>
          <div>
            <label className="text-xs text-muted-foreground mb-0.5 block">Unit</label>
            <Input
              value={o.unit || ''}
              onChange={(e) => onOverrideChange('unit', e.target.value)}
              placeholder="Unit"
              className="h-8 text-sm"
            />
          </div>
          <div className="sm:col-span-4">
            <label className="text-xs text-muted-foreground mb-0.5 block">Notes</label>
            <Input
              value={o.notes || ''}
              onChange={(e) => onOverrideChange('notes', e.target.value)}
              placeholder="Notes"
              className="h-8 text-sm"
            />
          </div>
          <p className="sm:col-span-4 text-[11px] text-muted-foreground">
            Edits apply to this PO only and won't change the original rough materials list.
          </p>
        </div>
      )}
    </div>
  );
}