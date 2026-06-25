import React, { useState, useRef, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Trash2, AlertCircle, Search, GitBranch } from 'lucide-react';
import { generateQuoteNumber } from '@/lib/quoteUtils';
import { toast } from 'sonner';

const isMaterialComplete = (item) =>
  item.material && item.material.trim() !== '' &&
  item.sku && item.sku.trim() !== '' &&
  item.unit_price > 0;

const hasDrawingOrPhoto = (attachments) =>
  attachments.some(a => a.attachment_type === 'Drawing' || a.attachment_type === 'Photo');

function MaterialSearch({ value, materials, onChange, disabled }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const containerRef = useRef(null);
  const listRef = useRef(null);

  const filtered = materials.filter(m => {
    if (!search) return true;
    const s = search.toLowerCase();
    return m.name.toLowerCase().includes(s)
      || (m.sku || '').toLowerCase().includes(s)
      || (m.description || '').toLowerCase().includes(s);
  });

  useEffect(() => {
    const handler = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
        setSearch('');
        setFocusedIndex(-1);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    setFocusedIndex(-1);
  }, [search, open]);

  useEffect(() => {
    if (focusedIndex >= 0 && listRef.current) {
      const el = listRef.current.children[focusedIndex];
      if (el) el.scrollIntoView({ block: 'nearest' });
    }
  }, [focusedIndex]);

  const selectItem = (m) => {
    onChange(m.name);
    setOpen(false);
    setSearch('');
    setFocusedIndex(-1);
  };

  return (
    <div ref={containerRef} className="relative flex-1">
      <div
        className={`h-9 flex items-center justify-between px-3 rounded-md border border-input bg-transparent text-sm gap-2 ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-accent/10 transition-colors'}`}
        onClick={() => { if (!disabled) { setOpen(o => !o); setSearch(''); } }}
      >
        <span className={`truncate flex-1 ${value ? 'text-foreground' : 'text-muted-foreground'}`}>
          {value || 'Select material'}
        </span>
        <Search className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
      </div>
      {open && (
        <div className="absolute z-50 top-full mt-1 left-0 bg-popover border border-border rounded-md shadow-lg w-max min-w-full max-w-[400px]">
          <div className="p-2 border-b">
            <Input
              autoFocus
              placeholder="Search by name, SKU..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setFocusedIndex(prev => Math.min(prev + 1, filtered.length - 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setFocusedIndex(prev => Math.max(prev - 1, 0));
                } else if (e.key === 'Enter' && focusedIndex >= 0) {
                  e.preventDefault();
                  if (filtered[focusedIndex]) selectItem(filtered[focusedIndex]);
                } else if (e.key === 'Escape') {
                  setOpen(false);
                  setSearch('');
                }
              }}
              className="h-8 text-sm"
              onClick={e => e.stopPropagation()}
            />
          </div>
          <div ref={listRef} className="max-h-52 overflow-y-auto" role="listbox">
            {filtered.length === 0 ? (
              <div className="px-3 py-2 text-sm text-muted-foreground">No materials found</div>
            ) : (
              filtered.map((m, index) => (
                <div
                  key={m.id}
                  role="option"
                  aria-selected={index === focusedIndex}
                  className={`px-3 py-2 text-sm cursor-pointer transition-colors ${value === m.name ? 'bg-accent/50 font-medium' : ''} ${index === focusedIndex ? 'bg-accent text-accent-foreground' : 'hover:bg-accent hover:text-accent-foreground'}`}
                  onMouseEnter={() => setFocusedIndex(index)}
                  onMouseDown={e => {
                    e.preventDefault();
                    selectItem(m);
                  }}
                >
                  <div className="font-medium">{m.name}</div>
                  {m.sku && <div className="text-xs text-muted-foreground">SKU: {m.sku}</div>}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function MaterialLines({ materialItems, setMaterialItems, hidePrices, quoteId, readOnly = false, parentQuote = null }) {
  const queryClient = useQueryClient();
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [newMaterialName, setNewMaterialName] = useState('');
  const [addingFor, setAddingFor] = useState(null); // idx of the row that triggered the add
  const [creatingAddon, setCreatingAddon] = useState(null); // material idx being processed

  const { data: materials = [] } = useQuery({
    queryKey: ['materials'],
    queryFn: () => base44.entities.Material.list('name', 500),
  });

  const { data: attachments = [] } = useQuery({
    queryKey: ['attachments', quoteId],
    queryFn: () => quoteId && quoteId !== 'new' ? base44.entities.QuoteAttachment.filter({ quote_id: quoteId }) : Promise.resolve([]),
    enabled: !!quoteId && quoteId !== 'new',
  });

  // Only show Finished materials in the quote builder
  const finishedMaterials = materials.filter(m => !m.material_type || m.material_type === 'Finished');

  const handleCreateMaterial = async () => {
    if (!newMaterialName.trim()) return;
    const created = await base44.entities.Material.create({ name: newMaterialName.trim(), material_type: 'Finished' });
    queryClient.invalidateQueries({ queryKey: ['materials'] });
    if (addingFor !== null) {
      updateRow(addingFor, 'material', created.name);
    }
    setNewMaterialName('');
    setShowAddDialog(false);
    setAddingFor(null);
  };

  const addRow = () => {
    setMaterialItems(prev => [...prev, {
      _key: Date.now(),
      material: '',
      sku: '',
      store: '',
      quantity: 1,
      unit_price: 0,
      material_allowance: 0,
      retail: 0,
      price_per_unit_sold: 0,
      total_allowance: 0,
      description: '',
    }]);
  };

  const updateRow = (idx, field, value) => {
    setMaterialItems(prev => {
      const updated = [...prev];
      updated[idx] = { ...updated[idx], [field]: value };
      // When material is selected from dropdown, auto-fill sku, store, and description
      if (field === 'material') {
        const selectedMaterial = finishedMaterials.find(m => m.name === value);
        if (selectedMaterial) {
          updated[idx].sku = selectedMaterial.sku || '';
          updated[idx].store = selectedMaterial.store || '';
          updated[idx].description = selectedMaterial.description || '';
        }
      }
      // Recalculate total allowance and retail
      updated[idx].total_allowance = (updated[idx].quantity || 0) * (updated[idx].material_allowance || 0);
      // Retail uses unit_price if present, otherwise falls back to material_allowance
      const effectivePrice = (updated[idx].unit_price || 0) > 0 ? (updated[idx].unit_price || 0) : (updated[idx].material_allowance || 0);
      updated[idx].retail = (updated[idx].quantity || 0) * effectivePrice;
      return updated;
    });
  };

  const removeRow = (idx) => {
    setMaterialItems(prev => prev.filter((_, i) => i !== idx));
  };

  const createAfsAddonQuote = async (idx, afsValue) => {
    const item = materialItems[idx];
    if (!afsValue || afsValue <= 0 || !parentQuote || !quoteId || quoteId === 'new') return;

    // Calculate the AFS difference for this item
    const qty = item.quantity || 1;
    const originalVal = (item.retail || 0) > 0 ? item.retail : (item.total_allowance || 0);
    const afsTotal = afsValue * qty;
    const diff = Math.abs(afsTotal - originalVal);
    if (diff <= 0) return;

    // Check if an add-on quote already exists for this parent quote with "AFS" in the renovation type
    const existingAddons = await base44.entities.Quote.filter({ parent_quote_id: quoteId });
    const alreadyExists = existingAddons.some(q =>
      q.renovation_type === 'AFS Add-on' &&
      q.notes?.includes(item.material)
    );
    if (alreadyExists) return;

    setCreatingAddon(idx);
    try {
      const taxRate = parentQuote.tax_rate || 13;
      const subtotal = diff;
      const taxAmount = subtotal * (taxRate / 100);
      const total = subtotal + taxAmount;

      const addonQuote = await base44.entities.Quote.create({
        quote_number: generateQuoteNumber(),
        parent_quote_id: quoteId,
        customer_id: parentQuote.customer_id || '',
        customer_name: parentQuote.customer_name || '',
        customer_email: parentQuote.customer_email || '',
        customer_phone: parentQuote.customer_phone || '',
        customer_address: parentQuote.customer_address || '',
        store_number: parentQuote.store_number || '',
        store_name: parentQuote.store_name || '',
        district: parentQuote.district || '',
        region: parentQuote.region || '',
        sales_rep_name: parentQuote.sales_rep_name || '',
        sales_rep_email: parentQuote.sales_rep_email || '',
        renovation_type: 'AFS Add-on',
        quote_date: new Date().toISOString().split('T')[0],
        status: 'Pending',
        tax_rate: taxRate,
        service_total: diff,
        material_total: 0,
        subtotal,
        tax_amount: taxAmount,
        total,
        notes: `AFS Add-on for material: ${item.material} (${item.sku || ''}). Original value: $${originalVal.toFixed(2)}, AFS price: $${afsTotal.toFixed(2)}, Difference: $${diff.toFixed(2)}.`,
      });

      // Create a service line item representing the AFS difference
      await base44.entities.ServiceLineItem.create({
        quote_id: addonQuote.id,
        category: 'AFS Adjustment',
        service_type: 'AFS Adjustment',
        line_item_name: `AFS Adjustment — ${item.material}`,
        description: `Price after signing adjustment for ${item.material} (SKU: ${item.sku || 'N/A'}). Original: $${originalVal.toFixed(2)}, AFS: $${afsTotal.toFixed(2)}.`,
        quantity: 1,
        unit_price: diff,
        total_price: diff,
        is_custom: false,
        is_optional: false,
        approval_status: 'N/A',
      });

      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      toast.success(`Add-on contract created for AFS adjustment on "${item.material}"`, {
        action: {
          label: 'View',
          onClick: () => window.open(`/quote/${addonQuote.id}`, '_blank'),
        },
      });
    } catch (e) {
      toast.error('Failed to create AFS add-on contract');
    } finally {
      setCreatingAddon(null);
    }
  };

  if (materialItems.length === 0) {
    if (readOnly) return <div className="text-sm text-muted-foreground py-4">No material lines.</div>;
    return (
      <div className="text-center py-6">
        <Button variant="outline" onClick={addRow} className="gap-2">
          <Plus className="w-4 h-4" /> Add Material Line
        </Button>
      </div>
    );
  }



  const incompleteCount = materialItems.filter(m => !isMaterialComplete(m)).length;
  const missingDrawing = !hasDrawingOrPhoto(attachments);

  return (
    <div>
      {incompleteCount > 0 && (
        <div className="flex items-center gap-2 mb-4 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-amber-700 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span><strong>{incompleteCount}</strong> material line{incompleteCount > 1 ? 's are' : ' is'} incomplete. Fill in material name, SKU, and unit price to enable scheduling.</span>
        </div>
      )}

      <div className="space-y-2">
        {materialItems.map((item, idx) => (
          <div key={item._key || item.id || idx} className={`bg-muted/30 rounded-lg p-2.5 border ${isMaterialComplete(item) ? 'border-border/50' : 'border-amber-300'}`}>
            {!isMaterialComplete(item) && (
              <div className="flex items-center gap-1.5 mb-3 text-amber-600 text-xs font-medium">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                Incomplete — requires material name, SKU, and unit price to be sent for scheduling
              </div>
            )}
            <div className="space-y-3">
              <div>
                <label className="text-xs text-muted-foreground mb-1.5 block">Material</label>
                <div className="flex gap-1.5">
                  <MaterialSearch
                    value={item.material}
                    materials={finishedMaterials}
                    onChange={v => updateRow(idx, 'material', v)}
                    disabled={readOnly}
                  />
                  {!readOnly && (
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-9 w-9 shrink-0"
                      title="Add new material"
                      onClick={() => { setAddingFor(idx); setShowAddDialog(true); }}
                    >
                      <Plus className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                <div>
                  <label className="text-xs text-muted-foreground mb-1.5 block">SKU</label>
                  <Input className="h-9 text-sm w-full" value={item.sku} onChange={e => updateRow(idx, 'sku', e.target.value)} placeholder="SKU" readOnly={readOnly} disabled={readOnly} />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1.5 block">Store</label>
                  <Input className="h-9 text-sm w-full" value={item.store} onChange={e => updateRow(idx, 'store', e.target.value)} placeholder="Store" readOnly={readOnly} disabled={readOnly} />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1.5 block">Qty</label>
                  <Input type="number" min="1" className="h-9 text-sm w-full" value={item.quantity} onChange={e => updateRow(idx, 'quantity', parseInt(e.target.value) || 1)} readOnly={readOnly} disabled={readOnly} />
                </div>
                {!hidePrices ? (
                  <>
                    <div>
                      <label className="text-xs text-muted-foreground mb-1.5 block">Allowance</label>
                      <Input className="h-9 text-sm w-full" inputMode="decimal" value={item.material_allowance} onChange={e => updateRow(idx, 'material_allowance', e.target.value)} onBlur={e => updateRow(idx, 'material_allowance', parseFloat(e.target.value) || 0)} readOnly={readOnly} disabled={readOnly} />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-1.5 block">Unit Price</label>
                      <Input className="h-9 text-sm w-full" inputMode="decimal" value={item.unit_price} onChange={e => updateRow(idx, 'unit_price', e.target.value)} onBlur={e => updateRow(idx, 'unit_price', parseFloat(e.target.value) || 0)} readOnly={readOnly} disabled={readOnly} />
                    </div>
                  </>
                ) : null}
              </div>
              <div className="mt-3">
                <label className="text-xs text-muted-foreground mb-1.5 block">Description</label>
                <Input className="h-9 text-sm w-full" value={item.description} onChange={e => updateRow(idx, 'description', e.target.value)} placeholder="Description" readOnly={readOnly} disabled={readOnly} />
              </div>
              <div className="grid grid-cols-2 gap-3 mt-3">
                <div>
                  <label className="text-xs text-muted-foreground mb-1.5 block">Source</label>
                  {readOnly ? (
                    <div className="h-9 flex items-center text-sm">{item.source || 'N/A'}</div>
                  ) : (
                    <Select value={item.source || 'N/A'} onValueChange={v => updateRow(idx, 'source', v)}>
                      <SelectTrigger className="h-9 text-sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="N/A">N/A</SelectItem>
                        <SelectItem value="Stock">Stock</SelectItem>
                        <SelectItem value="Online">Online</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                </div>
                {(item.source === 'Online') && (
                  <div>
                    <label className="text-xs text-muted-foreground mb-1.5 block">
                      Delivery ETA
                      <span className="ml-1 text-amber-600 font-medium">*</span>
                    </label>
                    <Input
                      type="date"
                      className={`h-9 text-sm w-full ${!item.eta ? 'border-amber-400 bg-amber-50' : ''}`}
                      value={item.eta || ''}
                      onChange={e => updateRow(idx, 'eta', e.target.value)}
                      readOnly={readOnly}
                      disabled={readOnly}
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 mt-3">
              {!hidePrices ? (
                <>
                  <div>
                    <label className="text-xs text-muted-foreground mb-1.5 block">Retail</label>
                    <div className="h-9 flex items-center text-sm font-semibold">${(item.retail || 0).toFixed(2)}</div>
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground mb-1.5 block">
                      AFS Unit Price
                      {creatingAddon === idx && <span className="ml-2 text-amber-600 text-xs font-normal">Creating add-on...</span>}
                    </label>
                    <Input
                      className="h-9 text-sm w-full"
                      inputMode="decimal"
                      value={item.price_per_unit_sold}
                      onChange={e => updateRow(idx, 'price_per_unit_sold', e.target.value)}
                      onBlur={e => {
                        const val = parseFloat(e.target.value) || 0;
                        updateRow(idx, 'price_per_unit_sold', val);
                        if (val > 0) createAfsAddonQuote(idx, val);
                      }}
                      readOnly={readOnly}
                      disabled={readOnly}
                    />
                  </div>
                  <div>
                    {(() => {
                      const hasAllowance = (item.material_allowance || 0) > 0;
                      const hasUnitPrice = (item.unit_price || 0) > 0;
                      if (hasUnitPrice) {
                        return <>
                          <label className="text-xs text-muted-foreground mb-1.5 block">Total Unit Price</label>
                          <div className="h-9 flex items-center text-sm font-semibold">${((item.quantity || 1) * item.unit_price).toFixed(2)}</div>
                        </>;
                      } else if (hasAllowance) {
                        return <>
                          <label className="text-xs text-muted-foreground mb-1.5 block">Total Allowance</label>
                          <div className="h-9 flex items-center text-sm font-semibold">${(item.total_allowance || 0).toFixed(2)}</div>
                        </>;
                      } else {
                        return <>
                          <label className="text-xs text-muted-foreground mb-1.5 block">Total Allow.</label>
                          <div className="h-9 flex items-center text-sm font-semibold">$0.00</div>
                        </>;
                      }
                    })()}
                  </div>
                </>
              ) : null}
              {!readOnly && (
                <div className="flex items-end justify-start">
                  <Button variant="ghost" size="icon" className="h-9 w-9 text-destructive hover:text-destructive" onClick={() => removeRow(idx)}>
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {!readOnly && (
        <div className="mt-4">
          <Button variant="outline" size="sm" onClick={addRow} className="gap-2">
            <Plus className="w-4 h-4" /> Add Material Line
          </Button>
        </div>
      )}

      <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Add New Material</DialogTitle>
          </DialogHeader>
          <Input
            placeholder="Material name"
            value={newMaterialName}
            onChange={e => setNewMaterialName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleCreateMaterial()}
            autoFocus
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddDialog(false)}>Cancel</Button>
            <Button onClick={handleCreateMaterial} disabled={!newMaterialName.trim()}>Add</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}