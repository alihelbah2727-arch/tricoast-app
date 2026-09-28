import React, { useState, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Plus, Trash2, Loader2, Package, Wrench, Search, Pencil } from 'lucide-react';
import { generateQuoteNumber } from '@/lib/quoteUtils';
import { useServiceCatalog } from '@/lib/useServiceCatalog';
import { toast } from 'sonner';
import MaterialSearch from '@/components/quote/MaterialSearch';
import SkuInput from '@/components/quote/SkuInput';
import AttachmentsPanel from '@/components/quote/AttachmentsPanel';

const num = (v) => parseFloat(v) || 0;

const newServiceRow = () => ({
  _key: Date.now() + Math.random(),
  service_type: '',
  line_item_name: '',
  description: '',
  service_number: '',
  quantity: 1,
  unit_price: 0,
});

/**
 * Searchable line-item picker scoped to the row's selected service_type.
 * Mirrors the Quote Builder's line-item search but without dependency/permit logic.
 */
function LineItemSearch({ row, idx, items, onChange }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef(null);

  const filtered = items.filter(c => {
    if (!search) return true;
    const s = search.toLowerCase();
    return (c.line_item || '').toLowerCase().includes(s)
      || (c.description || '').toLowerCase().includes(s)
      || (c.service_number?.toString() || '').includes(s);
  });

  useEffect(() => {
    const handler = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false); setSearch('');
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const pick = (c) => {
    onChange(idx, {
      line_item_name: c.line_item,
      description: c.description || '',
      service_number: c.service_number ? String(c.service_number) : '',
      unit_price: c.unit_price || 0,
    });
    setOpen(false); setSearch('');
  };

  return (
    <div ref={containerRef} className="relative">
      <div
        className="h-8 min-w-0 flex items-center justify-between px-2 rounded-md border border-input bg-transparent text-xs cursor-pointer hover:bg-accent/10 transition-colors gap-1.5"
        onClick={() => { if (row.service_type) { setOpen(o => !o); setSearch(''); } }}
      >
        <span className={`truncate flex-1 ${row.line_item_name ? 'text-foreground' : 'text-muted-foreground'}`}>
          {row.line_item_name || (row.service_type ? 'Select line item' : 'Select service first')}
        </span>
        <Search className="w-3 h-3 text-muted-foreground shrink-0" />
      </div>
      {open && row.service_type && (
        <div className="fixed z-[100] bg-popover border border-border rounded-md shadow-lg min-w-[260px] max-w-[min(90vw,420px)]"
          style={{
            top: containerRef.current?.getBoundingClientRect().bottom + 4,
            left: containerRef.current?.getBoundingClientRect().left,
          }}>
          <div className="p-2 border-b">
            <Input
              autoFocus
              placeholder="Search line items..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              onClick={e => e.stopPropagation()}
              className="h-8 text-sm"
            />
          </div>
          <div className="max-h-52 overflow-y-auto" role="listbox">
            {filtered.length === 0 ? (
              <div className="px-3 py-2 text-sm text-muted-foreground">No items found</div>
            ) : filtered.map(c => (
              <div
                key={c.id}
                role="option"
                className={`px-3 py-2 text-sm cursor-pointer ${row.line_item_name === c.line_item ? 'bg-accent/50 font-medium' : 'hover:bg-accent hover:text-accent-foreground'}`}
                onMouseDown={e => { e.preventDefault(); pick(c); }}
              >
                <div className="font-medium">{c.line_item}</div>
                {c.service_number && <div className="text-xs text-muted-foreground">#{c.service_number}</div>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
const newMaterialRow = () => ({
  _key: Date.now() + Math.random(),
  material: '',
  sku: '',
  description: '',
  quantity: 1,
  qty_unit: 'Each',
  unit_price: 0,
  material_allowance: 0,
  store: '',
});

// Fields we must strip from the parent quote before cloning it as a child add-on
const STRIP_KEYS = new Set([
  'id', 'created_date', 'updated_date', 'created_by_id',
  'rep_signature', 'rep_signature_date',
  'customer_signature', 'customer_signature_date', 'customer_printed_name',
  'signed_contract_url', 'signed_contract_uploaded_by', 'signed_contract_uploaded_date',
  'approval_status', 'approval_notes', 'approved_by', 'approval_requested_at',
  'scheduling_notified', 'scheduling_ready', 'scheduling_ready_checked_at', 'scheduling_ready_missing',
  'trade_start_dates', 'materials_completion_notified',
]);

/**
 * Inline full editor for creating a customer Add-On from the Material AFS side panel.
 *
 * Reuses the existing Add-On creation pattern (child Quote with parent_quote_id,
 * started at $0) — the same relationship MaterialAddonCreditDialog establishes —
 * but lets the rep add service/labour + material items, notes, and attachments
 * inline without navigating to Quote Builder. The child quote is created on open
 * so attachments can upload against a real quote_id; cancelling deletes the
 * empty child so no orphans are left behind.
 */
export default function AddonInlineEditor({ open, parentQuote, onClose, onSaved, existingAddOn }) {
  const isEditMode = !!existingAddOn;
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newQuoteId, setNewQuoteId] = useState(null);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [serviceItems, setServiceItems] = useState([newServiceRow()]);
  const [materialItems, setMaterialItems] = useState([]);
  const createdRef = useRef(false);

  const renovationType = parentQuote?.renovation_type || '';
  const region = parentQuote?.region || '';
  const isTileInstallQuote = renovationType === 'Tile Install';

  const { serviceTypes, lineItemsFor } = useServiceCatalog(renovationType, region);

  const { data: materials = [] } = useQuery({
    queryKey: ['materials', renovationType],
    queryFn: () => base44.entities.Material.filter({ material_type: 'Finished' }),
    enabled: open,
  });
  const finishedMaterials = materials.filter(m => {
    if (m.material_type && m.material_type !== 'Finished') return false;
    if (isTileInstallQuote) return m.renovation_type === 'Tile Install';
    return !m.renovation_type || m.renovation_type !== 'Tile Install';
  });

  // On open: create a fresh child add-on (create mode) or load the existing
  // add-on's line items (edit mode).
  useEffect(() => {
    if (!open) return;
    if (!isEditMode && !parentQuote) return;
    if (createdRef.current) return;
    createdRef.current = true;
    let cancelled = false;
    (async () => {
      setCreating(true);
      try {
        if (isEditMode && existingAddOn) {
          const q = existingAddOn;
          const [svcs, mats] = await Promise.all([
            base44.entities.ServiceLineItem.filter({ quote_id: q.id }),
            base44.entities.MaterialLineItem.filter({ quote_id: q.id }),
          ]);
          if (cancelled) return;
          setNewQuoteId(q.id);
          setTitle(q.quote_label || '');
          setNotes(q.notes || '');
          setServiceItems(svcs.length ? svcs.map(s => ({
            _key: Date.now() + Math.random(),
            service_type: s.service_type || s.category || 'Custom',
            line_item_name: s.line_item_name || '',
            description: s.description || '',
            service_number: s.service_number || '',
            quantity: s.quantity ?? 1,
            unit_price: s.unit_price ?? 0,
          })) : [newServiceRow()]);
          setMaterialItems(mats.map(m => ({
            _key: Date.now() + Math.random(),
            material: m.material || '',
            sku: m.sku || '',
            description: m.description || '',
            quantity: m.quantity ?? 1,
            qty_unit: m.qty_unit || 'Each',
            unit_price: m.unit_price ?? 0,
            material_allowance: m.material_allowance ?? 0,
            store: m.store || '',
          })));
        } else {
          const rest = Object.fromEntries(
            Object.entries(parentQuote).filter(([k]) => !STRIP_KEYS.has(k))
          );
          const newQuote = await base44.entities.Quote.create({
            ...rest,
            quote_label: 'New Add-on',
            quote_number: generateQuoteNumber(),
            parent_quote_id: parentQuote.id,
            status: 'Pending',
            quote_date: new Date().toISOString().split('T')[0],
            approval_status: 'not_required',
            service_total: 0, material_total: 0, management_fee: 0,
            subtotal: 0, tax_amount: 0, total: 0, monthly_loan_estimate: 0, commission_amount: 0,
            notes: '',
          });
          if (!cancelled) {
            setNewQuoteId(newQuote.id);
            setTitle('');
            setNotes('');
            setServiceItems([newServiceRow()]);
            setMaterialItems([]);
          }
        }
      } catch (e) {
        toast.error(isEditMode ? 'Failed to load add-on: ' + (e?.message || 'Unknown error') : 'Failed to start add-on: ' + (e?.message || 'Unknown error'));
        onClose?.();
      } finally {
        if (!cancelled) setCreating(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, parentQuote?.id, isEditMode, existingAddOn?.id]);

  const resetAndClose = async () => {
    // In edit mode the add-on already exists — just close, nothing to clean up.
    if (!isEditMode && newQuoteId) {
      try {
        await base44.entities.ServiceLineItem.deleteMany({ quote_id: newQuoteId }).catch(() => {});
        await base44.entities.MaterialLineItem.deleteMany({ quote_id: newQuoteId }).catch(() => {});
        const atts = await base44.entities.QuoteAttachment.filter({ quote_id: newQuoteId });
        await Promise.all(atts.map(a => base44.entities.QuoteAttachment.delete(a.id).catch(() => {})));
        await base44.entities.Quote.delete(newQuoteId).catch(() => {});
        queryClient.invalidateQueries({ queryKey: ['childAddOnQuotes', parentQuote?.id] });
        queryClient.invalidateQueries({ queryKey: ['quotes'] });
      } catch { /* best-effort cleanup */ }
    }
    createdRef.current = false;
    setNewQuoteId(null);
    onClose?.();
  };

  const updateService = (idx, patch) => setServiceItems(prev => {
    const next = [...prev];
    next[idx] = { ...next[idx], ...patch };
    return next;
  });
  const changeServiceType = (idx, serviceType) => setServiceItems(prev => {
    const next = [...prev];
    // Switching service type resets the line item (price/desc come from the new pick).
    next[idx] = {
      ...next[idx],
      service_type: serviceType,
      line_item_name: '',
      description: '',
      service_number: '',
      unit_price: 0,
    };
    return next;
  });
  const updateMaterial = (idx, field, value) => setMaterialItems(prev => {
    const next = [...prev];
    next[idx] = { ...next[idx], [field]: value };
    if (field === 'material') {
      const sel = finishedMaterials.find(m => m.name === value);
      if (sel) {
        next[idx].sku = sel.sku || '';
        next[idx].store = sel.store || '';
        next[idx].description = sel.description || '';
        if (typeof sel.unit_price === 'number' && sel.unit_price > 0) next[idx].unit_price = sel.unit_price;
      }
    }
    return next;
  });

  const handleSave = async () => {
    if (!newQuoteId) return;
    if (!title.trim()) {
      toast.error('Add-on title is required');
      return;
    }
    const validServices = serviceItems.filter(s => (s.line_item_name || '').trim());
    const validMaterials = materialItems.filter(m => (m.material || '').trim());
    if (validServices.length === 0 && validMaterials.length === 0) {
      toast.error('Add at least one service or material item');
      return;
    }
    setSaving(true);
    try {
      // Replace any prior line items (safe — the child was just created empty).
      await base44.entities.ServiceLineItem.deleteMany({ quote_id: newQuoteId }).catch(() => {});
      await base44.entities.MaterialLineItem.deleteMany({ quote_id: newQuoteId }).catch(() => {});

      for (const s of validServices) {
        const qty = num(s.quantity) || 1;
        const up = num(s.unit_price);
        const isCustom = !s.service_type || s.service_type === 'Custom';
        await base44.entities.ServiceLineItem.create({
          quote_id: newQuoteId,
          category: s.service_type || 'Custom',
          service_type: s.service_type || 'Custom',
          line_item_name: s.line_item_name,
          description: s.description || '',
          quantity: qty,
          unit_price: up,
          total_price: qty * up,
          is_custom: isCustom,
          is_optional: false,
          approval_status: 'N/A',
          sort_order: 0,
          service_number: s.service_number || '',
        });
      }
      for (const m of validMaterials) {
        const qty = num(m.quantity) || 1;
        const up = num(m.unit_price);
        await base44.entities.MaterialLineItem.create({
          quote_id: newQuoteId,
          material: m.material,
          sku: m.sku || '',
          description: m.description || '',
          quantity: qty,
          qty_unit: m.qty_unit || 'Each',
          material_allowance: num(m.material_allowance),
          unit_price: up,
          retail: qty * up,
          total_allowance: qty * num(m.material_allowance),
          store: m.store || '',
          source: 'N/A',
        });
      }

      const serviceTotal = validServices.reduce((s, x) => s + (num(x.quantity) || 1) * num(x.unit_price), 0);
      const materialTotal = validMaterials.reduce((s, x) => s + (num(x.quantity) || 1) * num(x.unit_price), 0);
      const subtotal = serviceTotal + materialTotal;
      const rate = num(parentQuote?.tax_rate) || 13;
      const tax = subtotal * (rate / 100);
      await base44.entities.Quote.update(newQuoteId, {
        quote_label: title.trim(),
        notes: notes || '',
        service_total: serviceTotal,
        material_total: materialTotal,
        subtotal,
        tax_amount: tax,
        total: subtotal + tax,
      });

      queryClient.invalidateQueries({ queryKey: ['childAddOnQuotes', parentQuote?.id] });
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      toast.success(isEditMode ? 'Add-on updated' : 'Add-on created');
      createdRef.current = false;
      setNewQuoteId(null);
      onSaved?.(newQuoteId);
    } catch (e) {
      toast.error('Failed to save add-on: ' + (e?.message || 'Unknown error'));
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  const serviceTotal = serviceItems.reduce((s, x) => s + (num(x.quantity) || 1) * num(x.unit_price), 0);
  const materialTotal = materialItems.reduce((s, x) => s + (num(x.quantity) || 1) * num(x.unit_price), 0);
  const subtotal = serviceTotal + materialTotal;
  const rate = num(parentQuote?.tax_rate) || 13;

  return (
    <div className="border rounded-lg bg-muted/20 p-3 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-sm font-semibold flex items-center gap-2">
          {isEditMode ? <Pencil className="w-4 h-4 text-primary" /> : <Plus className="w-4 h-4 text-primary" />}
          {isEditMode ? 'Edit Add-On' : 'New Add-On'}
        </h4>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={resetAndClose} disabled={saving || creating}>Cancel</Button>
          <Button size="sm" onClick={handleSave} disabled={saving || creating || !newQuoteId} className="gap-1.5">
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            {saving ? 'Saving…' : 'Save Add-On'}
          </Button>
        </div>
      </div>

      {creating || !newQuoteId ? (
        <div className="flex items-center justify-center py-8 gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" /> Preparing add-on…
        </div>
      ) : (
        <>
          <div>
            <label className="text-xs text-muted-foreground font-medium mb-1 block">Add-On Title</label>
            <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Bathroom Upgrade" autoFocus />
          </div>

          {/* Service / labour items */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs text-muted-foreground font-medium flex items-center gap-1.5"><Wrench className="w-3.5 h-3.5" /> Service / Labour Items</label>
              <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={() => setServiceItems(p => [...p, newServiceRow()])}>
                <Plus className="w-3.5 h-3.5" /> Add
              </Button>
            </div>
            <div className="space-y-1.5">
              {serviceItems.map((s, idx) => {
                const isCustom = !s.service_type || s.service_type === 'Custom';
                const items = s.service_type ? lineItemsFor(s.service_type) : [];
                return (
                  <div key={s._key} className="grid grid-cols-[130px_minmax(0,1fr)_56px_90px_28px] gap-1.5 items-center">
                    <Select value={s.service_type || ''} onValueChange={v => changeServiceType(idx, v)}>
                      <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Service" /></SelectTrigger>
                      <SelectContent className="z-[100]">{serviceTypes.map(st => <SelectItem key={st} value={st}>{st}</SelectItem>)}</SelectContent>
                    </Select>
                    {isCustom ? (
                      <Input className="h-8 text-xs" value={s.line_item_name} onChange={e => updateService(idx, { line_item_name: e.target.value })} placeholder="Line item name" />
                    ) : (
                      <LineItemSearch row={s} idx={idx} items={items} onChange={(i, patch) => updateService(i, patch)} />
                    )}
                    <Input type="number" min="1" className="h-8 text-xs text-center" value={s.quantity} onChange={e => updateService(idx, { quantity: e.target.value })} />
                    <Input type="number" inputMode="decimal" className="h-8 text-xs text-right" value={s.unit_price} onChange={e => updateService(idx, { unit_price: e.target.value })} placeholder="Unit $" />
                    <button type="button" className="w-7 h-8 flex items-center justify-center rounded hover:bg-red-50 text-muted-foreground hover:text-destructive" onClick={() => setServiceItems(p => p.filter((_, i) => i !== idx))}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
              {serviceItems.length === 0 && <p className="text-xs text-muted-foreground">No service items.</p>}
            </div>
          </div>

          {/* Material items */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs text-muted-foreground font-medium flex items-center gap-1.5"><Package className="w-3.5 h-3.5" /> Material Items</label>
              <Button variant="ghost" size="sm" className="h-7 text-xs gap-1" onClick={() => setMaterialItems(p => [...p, newMaterialRow()])}>
                <Plus className="w-3.5 h-3.5" /> Add
              </Button>
            </div>
            <div className="space-y-2">
              {materialItems.map((m, idx) => (
                <div key={m._key} className="border rounded-md p-2 space-y-1.5 bg-background">
                  <div className="grid grid-cols-[minmax(0,1fr)_140px_28px] gap-1.5 items-center">
                    <MaterialSearch value={m.material} materials={finishedMaterials} onChange={v => updateMaterial(idx, 'material', v)} triggerClassName="h-8" />
                    <SkuInput value={m.sku || ''} onChange={v => updateMaterial(idx, 'sku', v)} className="h-8 text-xs" />
                    <button type="button" className="w-7 h-8 flex items-center justify-center rounded hover:bg-red-50 text-muted-foreground hover:text-destructive" onClick={() => setMaterialItems(p => p.filter((_, i) => i !== idx))}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <Input className="h-8 text-xs" value={m.description} onChange={e => updateMaterial(idx, 'description', e.target.value)} placeholder="Description" />
                  <div className="grid grid-cols-4 gap-1.5">
                    <div>
                      <label className="text-[10px] text-muted-foreground block mb-0.5">Qty</label>
                      <Input type="number" min="1" className="h-8 text-xs text-center" value={m.quantity} onChange={e => updateMaterial(idx, 'quantity', e.target.value)} />
                    </div>
                    <div>
                      <label className="text-[10px] text-muted-foreground block mb-0.5">Unit</label>
                      <Select value={m.qty_unit || 'Each'} onValueChange={v => updateMaterial(idx, 'qty_unit', v)}>
                        <SelectTrigger className="h-8 text-xs px-1"><SelectValue /></SelectTrigger>
                        <SelectContent className="z-[100]">
                          <SelectItem value="Each">Each</SelectItem>
                          <SelectItem value="SQFT">SQFT</SelectItem>
                          <SelectItem value="FT">FT</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="text-[10px] text-muted-foreground block mb-0.5">Unit $</label>
                      <Input type="number" inputMode="decimal" className="h-8 text-xs text-right" value={m.unit_price} onChange={e => updateMaterial(idx, 'unit_price', e.target.value)} />
                    </div>
                    <div>
                      <label className="text-[10px] text-muted-foreground block mb-0.5">Allowance</label>
                      <Input type="number" inputMode="decimal" className="h-8 text-xs text-right" value={m.material_allowance} onChange={e => updateMaterial(idx, 'material_allowance', e.target.value)} />
                    </div>
                  </div>
                </div>
              ))}
              {materialItems.length === 0 && <p className="text-xs text-muted-foreground">No material items.</p>}
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="text-xs text-muted-foreground font-medium mb-1 block">Notes</label>
            <Textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Add-on notes…" className="min-h-[60px] text-sm" />
          </div>

          {/* Attachments */}
          <div>
            <label className="text-xs text-muted-foreground font-medium mb-1 block">Attachments / Photos</label>
            <AttachmentsPanel quoteId={newQuoteId} />
          </div>

          {/* Running total */}
          <div className="flex items-center justify-end gap-4 text-xs border-t pt-2">
            <span className="text-muted-foreground">Subtotal <strong className="text-foreground">${subtotal.toFixed(2)}</strong></span>
            <span className="text-muted-foreground">Tax ({rate}%) <strong className="text-foreground">${(subtotal * rate / 100).toFixed(2)}</strong></span>
            <span className="font-semibold text-primary">Total ${(subtotal * (1 + rate / 100)).toFixed(2)}</span>
          </div>
        </>
      )}
    </div>
  );
}