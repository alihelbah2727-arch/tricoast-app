import React, { useState, useRef, useEffect } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import ETAChangeDialog from '@/components/materialorders/ETAChangeDialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Plus, Trash2, AlertCircle, Search, ChevronDown, Check } from 'lucide-react';
import ConfirmDeleteDialog from '@/components/ui/ConfirmDeleteDialog';
import { generateQuoteNumber } from '@/lib/quoteUtils';
import { toast } from 'sonner';

const isMaterialComplete = (item) =>
  item.material && item.material.trim() !== '' &&
  item.sku && item.sku.trim() !== '' &&
  item.unit_price > 0;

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
        setOpen(false); setSearch(''); setFocusedIndex(-1);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => { setFocusedIndex(-1); }, [search, open]);

  useEffect(() => {
    if (focusedIndex >= 0 && listRef.current) {
      const el = listRef.current.children[focusedIndex];
      if (el) el.scrollIntoView({ block: 'nearest' });
    }
  }, [focusedIndex]);

  const selectItem = (m) => { onChange(m.name); setOpen(false); setSearch(''); setFocusedIndex(-1); };

  return (
    <div ref={containerRef} className="relative flex-1">
      <div
        className={`h-7 flex items-center justify-between px-2 rounded-md border border-input bg-transparent text-xs gap-1.5 ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-accent/10 transition-colors'}`}
        onClick={() => { if (!disabled) { setOpen(o => !o); setSearch(''); } }}
      >
        <span className={`truncate flex-1 ${value ? 'text-foreground' : 'text-muted-foreground'}`}>
          {value || 'Select material'}
        </span>
        <Search className="w-3 h-3 text-muted-foreground shrink-0" />
      </div>
      {open && (
        <div className="fixed z-50 bg-popover border border-border rounded-md shadow-lg min-w-[300px] max-w-[480px]"
          style={{
            top: containerRef.current?.getBoundingClientRect().bottom + 4,
            left: containerRef.current?.getBoundingClientRect().left,
          }}>
          <div className="p-2 border-b">
            <Input
              autoFocus
              placeholder="Search by name, SKU..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setFocusedIndex(prev => Math.min(prev + 1, filtered.length - 1)); }
                else if (e.key === 'ArrowUp') { e.preventDefault(); setFocusedIndex(prev => Math.max(prev - 1, 0)); }
                else if (e.key === 'Enter' && focusedIndex >= 0) { e.preventDefault(); if (filtered[focusedIndex]) selectItem(filtered[focusedIndex]); }
                else if (e.key === 'Escape') { setOpen(false); setSearch(''); }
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
                  className={`px-3 py-2 text-sm cursor-pointer transition-colors ${value === m.name ? 'bg-accent/50 font-medium' : ''} ${index === focusedIndex ? 'bg-accent text-accent-foreground' : 'hover:bg-accent hover:text-accent-foreground'}`}
                  onMouseEnter={() => setFocusedIndex(index)}
                  onMouseDown={e => { e.preventDefault(); selectItem(m); }}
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
  const isSold = parentQuote && ['Sold', 'Sold Paid in Full'].includes(parentQuote.status);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [newMaterialName, setNewMaterialName] = useState('');
  const [addingFor, setAddingFor] = useState(null);
  const [creatingAddon, setCreatingAddon] = useState(false);
  const afsCreatingRef = useRef(false);
  const [expandedRows, setExpandedRows] = useState(new Set());
  const [etaChangeDialog, setEtaChangeDialog] = useState(null); // { idx, oldEta, newEta, materialName }
  const [confirmDelete, setConfirmDelete] = useState(null); // idx to delete

  // Optimistic add/edit/delete: apply changes to local state instantly (onMutate)
  // and roll back to the snapshot if the mutation ever fails (onError). Row
  // persistence is bulk-handled by the parent Save, so the mutationFn is a
  // no-op; this wraps the row operations in react-query's optimistic pattern.
  const rowMutation = useMutation({
    mutationFn: async () => {},
    onMutate: ({ apply }) => apply(),
    onError: (_e, { snapshot }) => { if (snapshot) setMaterialItems(snapshot); },
  });

  const renovationType = parentQuote?.renovation_type || '';
  // Tile Install uses its own dedicated material pricing catalog (master CSV
  // → renovation_type = 'Tile Install'). list() caps at 500 rows, so we use
  // filter({ material_type: 'Finished' }) which returns the full set (every
  // finished material across all renovation types — general + Tile Install).
  const { data: materials = [] } = useQuery({
    queryKey: ['materials', renovationType],
    queryFn: () => base44.entities.Material.filter({ material_type: 'Finished' }),
  });

  const { data: stores = [] } = useQuery({
    queryKey: ['storeCatalog'],
    queryFn: () => base44.entities.StoreCatalog.list('store_name', 500),
  });

  // Detect an AFS add-on already linked to this parent quote so the user can
  // come back and update it in place (rather than recreating / going stale).
  const { data: childAddOns = [] } = useQuery({
    queryKey: ['childAddOnQuotes', quoteId],
    queryFn: () => base44.entities.Quote.filter({ parent_quote_id: quoteId }),
    enabled: !!quoteId && quoteId !== 'new',
  });
  // When multiple AFS add-ons exist, "Update" targets the most recently created
  // one so the rep iterates on the active add-on rather than the oldest.
  const afsAddOns = childAddOns.filter(a => a.renovation_type === 'AFS Add-on');
  const existingAfsAddOn = afsAddOns.length
    ? afsAddOns.reduce((latest, a) => (new Date(a.created_date) > new Date(latest.created_date) ? a : latest))
    : null;

  // Tile Install quotes show ONLY the Tile Install master-pricing catalog
  // rows; that catalog is hidden for every other renovation type.
  const isTileInstallQuote = renovationType === 'Tile Install';
  const finishedMaterials = materials.filter(m => {
    if (m.material_type && m.material_type !== 'Finished') return false;
    if (isTileInstallQuote) return m.renovation_type === 'Tile Install';
    return !m.renovation_type || m.renovation_type !== 'Tile Install';
  });

  const handleCreateMaterial = async () => {
    if (!newMaterialName.trim()) return;
    const created = await base44.entities.Material.create({ name: newMaterialName.trim(), material_type: 'Finished' });
    // Update the cache immediately so the new material appears in the dropdown
    queryClient.setQueryData(['materials'], (old = []) => [...old, created]);
    queryClient.invalidateQueries({ queryKey: ['materials'] });
    if (addingFor !== null) updateRow(addingFor, 'material', created.name);
    setNewMaterialName('');
    setShowAddDialog(false);
    setAddingFor(null);
  };

  const addRow = () => {
    rowMutation.mutate({
      snapshot: materialItems,
      apply: () => setMaterialItems(prev => [...prev, {
        _key: Date.now(), material: '', sku: '', store: '', quantity: 1,
        qty_unit: 'Each',
        unit_price: 0, material_allowance: 0, retail: 0, price_per_unit_sold: 0,
        total_allowance: 0, description: '',
      }]),
    });
  };

  const updateRow = (idx, field, value) => {
    rowMutation.mutate({
      snapshot: materialItems,
      apply: () => setMaterialItems(prev => {
      const updated = [...prev];
      updated[idx] = { ...updated[idx], [field]: value };
      if (field === 'material') {
        const selectedMaterial = finishedMaterials.find(m => m.name === value);
        if (selectedMaterial) {
          updated[idx].sku = selectedMaterial.sku || '';
          updated[idx].store = selectedMaterial.store || '';
          updated[idx].description = selectedMaterial.description || '';
          // Auto-fill the unit price from the catalog row when present (Tile
          // Install master pricing catalog rows carry unit_price).
          if (typeof selectedMaterial.unit_price === 'number' && selectedMaterial.unit_price > 0) {
            updated[idx].unit_price = selectedMaterial.unit_price;
          }
        }
      }
      updated[idx].total_allowance = (updated[idx].quantity || 0) * (updated[idx].material_allowance || 0);
      const effectivePrice = (updated[idx].unit_price || 0) > 0 ? (updated[idx].unit_price || 0) : (updated[idx].material_allowance || 0);
      updated[idx].retail = (updated[idx].quantity || 0) * effectivePrice;
      return updated;
    }),
    });
  };

  const removeRow = (idx) => rowMutation.mutate({
    snapshot: materialItems,
    apply: () => setMaterialItems(prev => prev.filter((_, i) => i !== idx)),
  });

  const createAfsAddonQuote = async (updatedItems, mode = 'update') => {
    if (!parentQuote || !quoteId || quoteId === 'new') return;

    // Items the user is attempting to mark as AFS (any stated AFS unit price)
    const candidateAfsItems = updatedItems.filter(item => {
      const afsVal = parseFloat(item.price_per_unit_sold) || 0;
      return afsVal > 0;
    });

    // Pre-flight: confirm every candidate has the pricing fields required to build the add-on
    const missingFieldErrors = [];
    candidateAfsItems.forEach((item, i) => {
      const label = item.material || `Row ${i + 1}`;
      const missing = [];
      const afsVal = parseFloat(item.price_per_unit_sold) || 0;
      if (!Number.isFinite(afsVal) || afsVal <= 0) missing.push('AFS unit price');
      const qty = parseFloat(item.quantity);
      if (!Number.isFinite(qty) || qty <= 0) missing.push('quantity');
      if (!String(item.material || '').trim()) missing.push('material name');
      // Note: an item with an AFS price but no original retail/allowance is a
      // brand-new post-signing charge — that's a valid full-amount adjustment,
      // not a missing field, so we don't block it here.
      if (missing.length > 0) missingFieldErrors.push(`${label}: ${missing.join(', ')}`);
    });

    if (missingFieldErrors.length > 0) {
      toast.error('Cannot create AFS add-on — missing pricing fields', {
        description: missingFieldErrors.join(' · '),
        duration: 8000,
      });
      return;
    }

    // Collect all items that have an AFS price set with a non-zero diff
    const afsItems = candidateAfsItems.filter(item => {
      const afsVal = parseFloat(item.price_per_unit_sold) || 0;
      if (afsVal <= 0) return false;
      const qty = item.quantity || 1;
      const originalVal = (item.retail || 0) > 0 ? item.retail : (item.total_allowance || 0);
      const diff = afsVal * qty - originalVal;
      return diff !== 0;
    });

    // 'create' always spawns a fresh add-on (requires at least one adjustment);
    // 'update' targets the existing add-on so edits/clears reflect in place.
    if (afsItems.length === 0 && (mode === 'create' || !existingAfsAddOn)) {
      toast.info('No AFS adjustments to capture — set an AFS unit price different from the original price.');
      return;
    }

    // Prevent re-entrant calls — rapid clicks race the async dedup check and can create duplicate AFS add-ons
    if (afsCreatingRef.current) return;
    afsCreatingRef.current = true;
    setCreatingAddon(mode);
    try {
      const result = await base44.functions.invoke('createAfsAddon', {
        quoteId,
        taxRate: parentQuote.tax_rate || 13,
        mode,
        addonId: mode === 'update' ? existingAfsAddOn?.id : undefined,
        afsItems: afsItems.map(it => ({
          material: it.material, sku: it.sku, quantity: it.quantity,
          retail: it.retail, total_allowance: it.total_allowance,
          price_per_unit_sold: it.price_per_unit_sold,
        })),
        parentQuote: {
          customer_id: parentQuote.customer_id, customer_name: parentQuote.customer_name,
          customer_email: parentQuote.customer_email, customer_phone: parentQuote.customer_phone,
          customer_address: parentQuote.customer_address, store_number: parentQuote.store_number,
          store_name: parentQuote.store_name, district: parentQuote.district, region: parentQuote.region,
        },
      });
      const data = result?.data || result;
      if (!data || data.error) throw new Error(data?.error || 'Failed');
      // Invalidate the parent quote, the add-on quote (so the UI reflects the
      // updated line items + totals immediately), and the child-add-on list.
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      queryClient.invalidateQueries({ queryKey: ['childAddOnQuotes', quoteId] });
      queryClient.invalidateQueries({ queryKey: ['quote', data.addonId] });
      queryClient.invalidateQueries({ queryKey: ['serviceLines', data.addonId] });
      const summary = data.action === 'cleared'
        ? 'AFS add-on contract cleared — all adjustments removed.'
        : `AFS add-on contract ${data.action} (${afsItems.length} item${afsItems.length > 1 ? 's' : ''}) · Net: $${(data.total || 0).toFixed(2)}`;
      toast.success(summary, {
        action: { label: 'View', onClick: () => window.open(`/quote/${data.addonId}`, '_blank') },
      });
    } catch (e) {
      toast.error('Failed to update AFS add-on contract');
    } finally {
      afsCreatingRef.current = false;
      setCreatingAddon(null);
    }
  };

  const toggleRow = (key) => setExpandedRows(prev => {
    const next = new Set(prev);
    next.has(key) ? next.delete(key) : next.add(key);
    return next;
  });

  const handleEtaChange = (idx, newEta) => {
    const item = materialItems[idx];
    const oldEta = item.eta;
    // Require a reason whenever changing an existing saved record's ETA, or when changing any existing ETA value
    if (oldEta && oldEta !== newEta && newEta) {
      setEtaChangeDialog({ idx, oldEta, newEta, materialName: item.material || 'this material' });
    } else if (item.id && newEta && !oldEta) {
      // First time setting ETA on a saved record — also trigger notification so scheduling knows
      setEtaChangeDialog({ idx, oldEta: null, newEta, materialName: item.material || 'this material' });
    } else {
      updateRow(idx, 'eta', newEta);
    }
  };

  const confirmEtaChange = async ({ reason }) => {
    if (!etaChangeDialog) return;
    const { idx, newEta, oldEta } = etaChangeDialog;
    const item = materialItems[idx];
    updateRow(idx, 'eta', newEta);
    updateRow(idx, 'eta_change_reason', reason);
    // If the item is already saved in the DB, persist the change immediately so the entity automation fires
    if (item.id) {
      await base44.entities.MaterialLineItem.update(item.id, { eta: newEta, eta_change_reason: reason, reason });
      // Manually invoke notification for first-time ETA set (oldEta was null, automation won't have old_data.eta)
      if (!oldEta) {
        base44.functions.invoke('notifyETAChange', {
          data: { ...item, eta: newEta, eta_change_reason: reason, reason },
          old_data: { ...item, eta: '' },
        }).catch(() => {});
      }
    }
    setEtaChangeDialog(null);
  };

  const incompleteCount = materialItems.filter(m => !isMaterialComplete(m)).length;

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

  return (
    <div>
      {incompleteCount > 0 && (
        <div className="flex items-center gap-2 mb-3 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-amber-700 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span><strong>{incompleteCount}</strong> material line{incompleteCount > 1 ? 's are' : ' is'} incomplete — requires material name, SKU, and unit price.</span>
        </div>
      )}

      {/* Table header — desktop only (lg+). On tablet we use the card layout below. */}
      <div className={`hidden lg:grid gap-x-2 text-xs font-medium text-muted-foreground uppercase tracking-wide px-2 pb-1 border-b ${!hidePrices ? 'grid-cols-[2fr_1fr_48px_64px_72px_72px_72px_28px_28px]' : 'grid-cols-[2fr_1fr_48px_64px_28px_28px]'}`}>
        <span>Material</span>
        <span>SKU</span>
        <span className="text-center">Qty</span>
        <span className="text-center">Unit</span>
        {!hidePrices && <span className="text-right">Allowance</span>}
        {!hidePrices && <span className="text-right">Unit $</span>}
        {!hidePrices && <span className="text-right">Retail</span>}
        <span />
        <span />
      </div>

      <div className="divide-y divide-border/40">
        {materialItems.map((item, idx) => {
          const rowKey = item._key || item.id || idx;
          const isExpanded = expandedRows.has(rowKey);
          const complete = isMaterialComplete(item);

          return (
            <div key={rowKey} className={!complete ? 'bg-amber-50/30' : ''}>
              {/* Desktop row (lg+). On tablet the card row below is used instead. */}
              <div className={`hidden lg:grid items-center gap-2 px-2 py-1.5 ${!hidePrices ? 'grid-cols-[2fr_1fr_48px_64px_72px_72px_72px_28px_28px]' : 'grid-cols-[2fr_1fr_48px_64px_28px_28px]'}`}>
                <div className="flex items-center gap-1 min-w-0">
                  <MaterialSearch value={item.material} materials={finishedMaterials} onChange={v => updateRow(idx, 'material', v)} disabled={readOnly} />
                  {!readOnly && (
                    <button type="button" className="w-6 h-7 flex items-center justify-center rounded border border-input hover:bg-accent/20 text-muted-foreground shrink-0" title="Add new material" onClick={() => { setAddingFor(idx); setShowAddDialog(true); }}>
                      <Plus className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <Input className="h-7 text-xs px-2" value={item.sku} onChange={e => updateRow(idx, 'sku', e.target.value)} placeholder="SKU" readOnly={readOnly} disabled={readOnly} />
                <Input type="number" min="1" className="h-7 text-xs text-center px-1" value={item.quantity} onChange={e => updateRow(idx, 'quantity', parseInt(e.target.value) || 1)} readOnly={readOnly} disabled={readOnly} />
                <Select value={item.qty_unit || 'Each'} onValueChange={v => updateRow(idx, 'qty_unit', v)} disabled={readOnly}>
                  <SelectTrigger className="h-7 text-xs px-1 py-0 gap-1 border-0 bg-transparent focus:ring-0"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Each">Each</SelectItem>
                    <SelectItem value="SQFT">SQFT</SelectItem>
                    <SelectItem value="FT">FT</SelectItem>
                  </SelectContent>
                </Select>
                {!hidePrices && <Input className="h-7 text-xs text-right px-2" inputMode="decimal" value={item.material_allowance} onChange={e => updateRow(idx, 'material_allowance', e.target.value)} onBlur={e => updateRow(idx, 'material_allowance', parseFloat(e.target.value) || 0)} readOnly={readOnly} disabled={readOnly} />}
                {!hidePrices && <Input className="h-7 text-xs text-right px-2" inputMode="decimal" value={item.unit_price} onChange={e => updateRow(idx, 'unit_price', e.target.value)} onBlur={e => updateRow(idx, 'unit_price', parseFloat(e.target.value) || 0)} readOnly={readOnly} disabled={readOnly} />}
                {!hidePrices && <div className="text-xs font-semibold text-right">${(item.retail || 0).toFixed(2)}</div>}
                <button type="button" className="w-7 h-7 flex items-center justify-center rounded hover:bg-muted text-muted-foreground transition-colors shrink-0" onClick={() => toggleRow(rowKey)}>
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                </button>
                {!readOnly && (
                  <button type="button" className="w-7 h-7 flex items-center justify-center rounded hover:bg-red-50 text-muted-foreground hover:text-destructive transition-colors shrink-0" onClick={() => setConfirmDelete(idx)}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Card row — used on everything below the lg breakpoint (tablet + mobile) */}
              <div className="lg:hidden px-3 py-2.5 space-y-2">
                <div className="flex items-center gap-2">
                  <div className="flex-1 min-w-0">
                    <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Material</label>
                    <div className="flex items-center gap-1">
                      <MaterialSearch value={item.material} materials={finishedMaterials} onChange={v => updateRow(idx, 'material', v)} disabled={readOnly} />
                      {!readOnly && (
                        <button type="button" className="w-6 h-7 flex items-center justify-center rounded border border-input hover:bg-accent/20 text-muted-foreground shrink-0" onClick={() => { setAddingFor(idx); setShowAddDialog(true); }}>
                          <Plus className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0 mt-4">
                    <button type="button" className="w-7 h-7 flex items-center justify-center rounded hover:bg-muted text-muted-foreground transition-colors" onClick={() => toggleRow(rowKey)}>
                      <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                    </button>
                    {!readOnly && (
                      <button type="button" className="w-7 h-7 flex items-center justify-center rounded hover:bg-red-50 text-muted-foreground hover:text-destructive transition-colors" onClick={() => setConfirmDelete(idx)}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <div className={`grid gap-2 ${!hidePrices ? 'grid-cols-4 md:grid-cols-2' : 'grid-cols-2'}`}>
                  <div>
                    <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">SKU</label>
                    <Input className="h-8 text-xs px-2" value={item.sku} onChange={e => updateRow(idx, 'sku', e.target.value)} placeholder="SKU" readOnly={readOnly} disabled={readOnly} />
                  </div>
                  <div>
                    <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Qty</label>
                    <Input type="number" min="1" className="h-8 text-xs text-center px-1" value={item.quantity} onChange={e => updateRow(idx, 'quantity', parseInt(e.target.value) || 1)} readOnly={readOnly} disabled={readOnly} />
                    <Select value={item.qty_unit || 'Each'} onValueChange={v => updateRow(idx, 'qty_unit', v)} disabled={readOnly}>
                      <SelectTrigger className="h-8 text-xs px-2 mt-1 w-full"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Each">Each</SelectItem>
                        <SelectItem value="SQFT">SQFT</SelectItem>
                        <SelectItem value="FT">FT</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {!hidePrices && (
                    <div>
                      <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Allowance</label>
                      <Input className="h-8 text-xs px-2" inputMode="decimal" value={item.material_allowance} onChange={e => updateRow(idx, 'material_allowance', e.target.value)} onBlur={e => updateRow(idx, 'material_allowance', parseFloat(e.target.value) || 0)} readOnly={readOnly} disabled={readOnly} />
                    </div>
                  )}
                  {!hidePrices && (
                    <div>
                      <label className="text-[10px] text-muted-foreground uppercase font-medium mb-0.5 block">Unit $</label>
                      <Input className="h-8 text-xs px-2" inputMode="decimal" value={item.unit_price} onChange={e => updateRow(idx, 'unit_price', e.target.value)} onBlur={e => updateRow(idx, 'unit_price', parseFloat(e.target.value) || 0)} readOnly={readOnly} disabled={readOnly} />
                    </div>
                  )}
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
                      <Input
                        className="h-8 text-xs"
                        value={item.description}
                        onChange={e => updateRow(idx, 'description', e.target.value)}
                        placeholder="Description"
                        readOnly={readOnly} disabled={readOnly}
                      />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">Source</label>
                      <Select
                        value={item.source || 'N/A'}
                        onValueChange={v => updateRow(idx, 'source', v)}
                        disabled={readOnly}
                      >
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
                        <Input
                          type="date"
                          className="h-8 text-xs"
                          value={item.eta || ''}
                          onChange={e => handleEtaChange(idx, e.target.value)}
                          disabled={readOnly}
                        />
                      </div>
                    )}
                    {item.source === 'Online' && item.eta_change_reason && (
                      <div>
                        <label className="text-xs text-muted-foreground mb-1 block">Last ETA Change Reason</label>
                        <div className="h-8 flex items-center text-xs text-amber-700 bg-amber-50 rounded px-2 border border-amber-200 truncate">
                          {item.eta_change_reason}
                        </div>
                      </div>
                    )}
                    {!hidePrices && (
                      <div>
                        <label className="text-xs text-muted-foreground mb-1 block">Store</label>
                        <Popover>
                          <PopoverTrigger asChild disabled={readOnly}>
                            <Button
                              variant="outline"
                              className="h-8 w-full justify-between text-xs font-normal"
                              disabled={readOnly}
                            >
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
                                    <CommandItem
                                      key={store.id}
                                      value={store.store_name || store.store_number}
                                      onSelect={(value) => {
                                        updateRow(idx, 'store', value);
                                      }}
                                    >
                                      <Check
                                        className={`mr-2 h-3 w-3 ${
                                          item.store === (store.store_name || store.store_number)
                                            ? 'opacity-100'
                                            : 'opacity-0'
                                        }`}
                                      />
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
                        <label className="text-xs text-muted-foreground mb-1 block">AFS Unit Price</label>
                        <Input
                          className="h-8 text-xs"
                          inputMode="decimal"
                          value={item.price_per_unit_sold}
                          onChange={e => updateRow(idx, 'price_per_unit_sold', e.target.value)}
                          onBlur={e => {
                           const val = parseFloat(e.target.value) || 0;
                           updateRow(idx, 'price_per_unit_sold', val);
                          }}
                          readOnly={readOnly} disabled={readOnly}
                        />
                      </div>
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
                </div>
              )}
            </div>
          );
        })}
      </div>

      {!readOnly && (
        <div className="mt-4 flex items-center gap-3 flex-wrap">
          <Button variant="outline" size="sm" onClick={addRow} className="gap-2">
            <Plus className="w-4 h-4" /> Add Material Line
          </Button>
          {parentQuote && quoteId && quoteId !== 'new' && isSold && (() => {
            const hasAfsDiffs = materialItems.some(m => {
              const afs = parseFloat(m.price_per_unit_sold) || 0;
              if (afs <= 0) return false;
              const qty = m.quantity || 1;
              const originalVal = (m.retail || 0) > 0 ? m.retail : (m.total_allowance || 0);
              return Math.abs(afs * qty - originalVal) > 0;
            });
            // Update reflects staged edits/clears on the latest existing add-on;
            // Create spawns an additional add-on (kept available even after one exists).
            const showUpdate = !!existingAfsAddOn;
            const showCreate = hasAfsDiffs;
            if (!showUpdate && !showCreate) return false;
            return (
              <div className="flex items-center gap-2 flex-wrap">
                {showUpdate && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!!creatingAddon}
                    onClick={() => createAfsAddonQuote(materialItems, 'update')}
                    className="gap-2 border-amber-400 text-amber-700 hover:bg-amber-50"
                  >
                    {creatingAddon === 'update' ? 'Updating AFS Add-on...' : 'Update AFS Add-on'}
                  </Button>
                )}
                {showCreate && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!!creatingAddon}
                    onClick={() => createAfsAddonQuote(materialItems, 'create')}
                    className="gap-2 border-emerald-400 text-emerald-700 hover:bg-emerald-50"
                  >
                    {creatingAddon === 'create' ? 'Creating AFS Add-on...' : existingAfsAddOn ? 'Create New AFS Add-on' : 'Create AFS Add-on Contract'}
                  </Button>
                )}
              </div>
            );
          })()}
        </div>
      )}

      <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Add New Material</DialogTitle></DialogHeader>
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

      <ConfirmDeleteDialog
        open={confirmDelete !== null}
        onConfirm={() => { removeRow(confirmDelete); setConfirmDelete(null); }}
        onCancel={() => setConfirmDelete(null)}
        itemName="this material line"
      />

      {etaChangeDialog && (
        <ETAChangeDialog
          open={!!etaChangeDialog}
          onOpenChange={(v) => { if (!v) setEtaChangeDialog(null); }}
          oldEta={etaChangeDialog.oldEta}
          newEta={etaChangeDialog.newEta}
          materialName={etaChangeDialog.materialName}
          onConfirm={confirmEtaChange}
        />
      )}
    </div>
  );
}