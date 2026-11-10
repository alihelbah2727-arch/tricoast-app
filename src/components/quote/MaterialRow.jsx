import React, { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Trash2, ChevronDown, Check, Plus, ArrowUpCircle, Store } from 'lucide-react';
import MaterialSearch from '@/components/quote/MaterialSearch';
import SkuInput from '@/components/quote/SkuInput';
import HdMaterialPanel from '@/components/quote/HdMaterialPanel';

/**
 * Shared single material line row (desktop grid + tablet/mobile card + expandable details).
 * Used for both required and optional material items.
 */
export default function MaterialRow({
  item,
  idx,
  rowKey,
  isExpanded,
  hidePrices,
  readOnly,
  isSold,
  isOptional,
  finishedMaterials,
  stores,
  onUpdate,
  onRemove,
  onToggle,
  onEtaChange,
  onAddNewMaterial,
  onConfirmDelete,
  onMakeRequired,
}) {
  const editable = !readOnly && !isSold;
  const [hdOpen, setHdOpen] = useState(false);

  // A Home Depot product fills the whole line, exactly as the catalog picker does.
  const applyHdProduct = (product) => onUpdate(idx, 'material', product.name, {
    name: product.name,
    sku: product.sku || '',
    description: product.description || '',
    unit_price: typeof product.unit_price === 'number' ? product.unit_price : 0,
    store: 'Home Depot Canada',
  });

  const gridCols = !hidePrices
    ? 'grid-cols-[2fr_1fr_48px_64px_72px_72px_72px_28px_28px]'
    : 'grid-cols-[2fr_1fr_48px_64px_72px_72px_28px_28px]';
  const cardGrid = 'grid-cols-4 md:grid-cols-2';

  return (
    <div className={isOptional ? 'bg-amber-50/40' : (!item._complete ? 'bg-amber-50/30' : '')}>
      {/* Desktop row */}
      <div className={`hidden lg:grid items-center gap-2 px-2 py-1 transition-colors hover:bg-[#faf8f3] ${gridCols}`}>
        <div className="flex items-center gap-1 min-w-0">
          <MaterialSearch value={item.material} materials={finishedMaterials} onChange={(v, picked) => onUpdate(idx, 'material', v, picked)} disabled={readOnly || isSold} hdSearch={false} />
          {editable && (
            <button type="button" className="w-6 h-7 flex items-center justify-center rounded border border-orange-300 bg-orange-50 text-orange-700 hover:bg-orange-100 shrink-0" title="Search Home Depot" onClick={() => setHdOpen(true)}>
              <Store className="w-3 h-3" />
            </button>
          )}
          {editable && (
            <button type="button" className="w-6 h-7 flex items-center justify-center rounded border border-input hover:bg-accent/20 text-muted-foreground shrink-0" title="Add new material" onClick={() => onAddNewMaterial(idx)}>
              <Plus className="w-3 h-3" />
            </button>
          )}
        </div>
        <SkuInput value={item.sku || ''} onChange={v => onUpdate(idx, 'sku', v)} disabled={readOnly || isSold} className="h-7 text-xs px-2" />
        <Input type="number" min="1" className="h-7 text-xs text-center px-1" value={item.quantity} onChange={e => onUpdate(idx, 'quantity', e.target.value === '' ? '' : (parseInt(e.target.value) || 1))} onBlur={e => onUpdate(idx, 'quantity', parseInt(e.target.value) || 1)} readOnly={readOnly} disabled={readOnly || isSold} />
        <Select value={item.qty_unit || 'Each'} onValueChange={v => onUpdate(idx, 'qty_unit', v)} disabled={readOnly || isSold}>
          <SelectTrigger className="h-7 text-xs px-1 py-0 gap-1 border-0 bg-transparent focus:ring-0"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="Each">Each</SelectItem>
            <SelectItem value="SQFT">SQFT</SelectItem>
            <SelectItem value="FT">FT</SelectItem>
            <SelectItem value="CZ">CZ</SelectItem>
          </SelectContent>
        </Select>
        <Input className="h-7 text-xs text-right px-2" inputMode="decimal" value={item.material_allowance} onChange={e => onUpdate(idx, 'material_allowance', e.target.value)} onBlur={e => onUpdate(idx, 'material_allowance', parseFloat(e.target.value) || 0)} readOnly={readOnly} disabled={readOnly || isSold} />
        <Input className="h-7 text-xs text-right px-2" inputMode="decimal" value={item.unit_price} onChange={e => onUpdate(idx, 'unit_price', e.target.value)} onBlur={e => onUpdate(idx, 'unit_price', parseFloat(e.target.value) || 0)} readOnly={readOnly} disabled={readOnly || isSold} />
        {!hidePrices && <div className="text-xs font-semibold text-right">${(item.retail || 0).toFixed(2)}</div>}
        <button type="button" className="w-7 h-7 flex items-center justify-center rounded hover:bg-muted text-muted-foreground transition-colors shrink-0" onClick={() => onToggle(rowKey)}>
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
        </button>
        {editable && (
          <button type="button" className="w-7 h-7 flex items-center justify-center rounded hover:bg-red-50 text-muted-foreground hover:text-destructive transition-colors shrink-0" onClick={() => onConfirmDelete(idx)}>
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Card row — tablet/mobile */}
      <div className="lg:hidden px-3 py-2.5 space-y-2">
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0">
            <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Material</label>
            <div className="flex items-center gap-1">
              <MaterialSearch value={item.material} materials={finishedMaterials} onChange={(v, picked) => onUpdate(idx, 'material', v, picked)} disabled={readOnly || isSold} triggerClassName="h-11" hdSearch={false} />
              {editable && (
                <button type="button" className="w-11 h-11 flex items-center justify-center rounded border border-orange-300 bg-orange-50 text-orange-700 shrink-0" title="Search Home Depot" onClick={() => setHdOpen(true)}>
                  <Store className="w-4 h-4" />
                </button>
              )}
              {editable && (
                <button type="button" className="w-11 h-11 flex items-center justify-center rounded border border-input hover:bg-accent/20 text-muted-foreground shrink-0" onClick={() => onAddNewMaterial(idx)}>
                  <Plus className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0 mt-4">
            <button type="button" className="w-11 h-11 flex items-center justify-center rounded hover:bg-muted text-muted-foreground transition-colors" onClick={() => onToggle(rowKey)}>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
            </button>
            {editable && (
              <button type="button" className="w-11 h-11 flex items-center justify-center rounded hover:bg-red-50 text-muted-foreground hover:text-destructive transition-colors" onClick={() => onConfirmDelete(idx)}>
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
        <div className={`grid gap-2 ${cardGrid}`}>
          <div>
            <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">SKU</label>
            <SkuInput value={item.sku || ''} onChange={v => onUpdate(idx, 'sku', v)} disabled={readOnly || isSold} className="h-11 text-xs px-2" />
          </div>
          <div>
            <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Qty</label>
            <Input type="number" min="1" className="h-11 text-xs text-center px-1" value={item.quantity} onChange={e => onUpdate(idx, 'quantity', e.target.value === '' ? '' : (parseInt(e.target.value) || 1))} onBlur={e => onUpdate(idx, 'quantity', parseInt(e.target.value) || 1)} readOnly={readOnly} disabled={readOnly || isSold} />
            <Select value={item.qty_unit || 'Each'} onValueChange={v => onUpdate(idx, 'qty_unit', v)} disabled={readOnly || isSold}>
              <SelectTrigger className="h-11 text-xs px-2 mt-1 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Each">Each</SelectItem>
                <SelectItem value="SQFT">SQFT</SelectItem>
                <SelectItem value="FT">FT</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Allowance</label>
            <Input className="h-11 text-xs px-2" inputMode="decimal" value={item.material_allowance} onChange={e => onUpdate(idx, 'material_allowance', e.target.value)} onBlur={e => onUpdate(idx, 'material_allowance', parseFloat(e.target.value) || 0)} readOnly={readOnly} disabled={readOnly || isSold} />
          </div>
          <div>
            <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Unit $</label>
            <Input className="h-11 text-xs px-2" inputMode="decimal" value={item.unit_price} onChange={e => onUpdate(idx, 'unit_price', e.target.value)} onBlur={e => onUpdate(idx, 'unit_price', parseFloat(e.target.value) || 0)} readOnly={readOnly} disabled={readOnly || isSold} />
          </div>
        </div>
        {!hidePrices && (
          <div className="flex justify-end text-xs font-semibold text-foreground">
            Retail: ${(item.retail || 0).toFixed(2)}
          </div>
        )}
      </div>

      {/* Expandable detail row */}
      {isExpanded && (
        <div className="px-3 pb-3 pt-2 bg-muted/20 border-t border-border/30 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Description</label>
              <Input className="h-8 text-xs" value={item.description} onChange={e => onUpdate(idx, 'description', e.target.value)} placeholder="Description" readOnly={readOnly} disabled={readOnly} />
            </div>
            <div>
              <label className="text-xs text-muted-foreground mb-1 block">Source</label>
              <Select value={item.source || 'N/A'} onValueChange={v => onUpdate(idx, 'source', v)} disabled={readOnly || isSold}>
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="N/A">N/A</SelectItem>
                  <SelectItem value="Stock">Stock</SelectItem>
                  <SelectItem value="Online">Online</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {item.source === 'Online' && (
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">
                  ETA Date {item.eta && <span className="text-amber-600">(changing requires a reason)</span>}
                </label>
                <Input type="date" className="h-8 text-xs" value={item.eta || ''} onChange={e => onEtaChange(idx, e.target.value)} disabled={readOnly || isSold} />
              </div>
            )}
            {item.source === 'Online' && item.eta_change_reason && (
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Last ETA Change Reason</label>
                <div className="h-8 flex items-center text-xs text-amber-700 bg-amber-50 rounded px-2 border border-amber-200 truncate">{item.eta_change_reason}</div>
              </div>
            )}
            {!hidePrices && (
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Store</label>
                <Popover>
                  <PopoverTrigger asChild disabled={readOnly || isSold}>
                    <Button variant="outline" className="h-8 w-full justify-between text-xs font-normal" disabled={readOnly || isSold}>
                      <span className="truncate">{item.store || 'Select store'}</span>
                      <ChevronDown className="h-3 w-3 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="p-0" align="start">
                    <Command>
                      <CommandInput placeholder="Search stores..." className="h-9" />
                      <CommandList>
                        <CommandEmpty>No store found.</CommandEmpty>
                        <CommandGroup>
                          {stores.map(store => (
                            <CommandItem key={store.id} value={store.store_name || store.store_number} onSelect={(value) => onUpdate(idx, 'store', value)}>
                              <Check className={`mr-2 h-3 w-3 ${item.store === (store.store_name || store.store_number) ? 'opacity-100' : 'opacity-0'}`} />
                              {store.store_name} ({store.store_number})
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              </div>
            )}
          </div>
          {!hidePrices && isSold && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1 block">Total Allowance</label>
                <div className="h-8 flex items-center text-xs font-semibold px-2">${(item.total_allowance || 0).toFixed(2)}</div>
              </div>
              {(item.unit_price || 0) > 0 && (
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Total Unit Price</label>
                  <div className="h-8 flex items-center text-xs font-semibold px-2">${((item.quantity || 1) * item.unit_price).toFixed(2)}</div>
                </div>
              )}
            </div>
          )}
          {isOptional && editable && (
            <div className="flex justify-end">
              <Button type="button" variant="outline" size="sm" className="gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-50" onClick={() => onMakeRequired(idx)}>
                <ArrowUpCircle className="w-4 h-4" /> Make Required
              </Button>
            </div>
          )}
        </div>
      )}

      <HdMaterialPanel open={hdOpen} onOpenChange={setHdOpen} onSelect={applyHdProduct} />
    </div>
  );
}