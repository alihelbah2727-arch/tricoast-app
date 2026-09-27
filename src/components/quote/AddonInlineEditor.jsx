import React, { useState, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Plus, Trash2, Loader2, Package, Wrench } from 'lucide-react';
import { generateQuoteNumber } from '@/lib/quoteUtils';
import { toast } from 'sonner';
import MaterialSearch from '@/components/quote/MaterialSearch';
import SkuInput from '@/components/quote/SkuInput';
import AttachmentsPanel from '@/components/quote/AttachmentsPanel';

const SERVICE_CATEGORIES = ['Labour', 'Plumbing', 'Electrical', 'HVAC', 'Custom'];
const num = (v) => parseFloat(v) || 0;

const newServiceRow = () => ({
  _key: Date.now() + Math.random(),
  category: 'Labour',
  line_item_name: '',
  description: '',
  quantity: 1,
  unit_price: 0,
});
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
export default function AddonInlineEditor({ open, parentQuote, onClose, onSaved }) {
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
  const isTileInstallQuote = renovationType === 'Tile Install';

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

  // Create the child add-on quote immediately on open so attachments can upload
  // against a real quote_id, mirroring MaterialAddonCreditDialog's pattern.
  useEffect(() => {
    if (!open || !parentQuote) return;
    if (createdRef.current) return;
    createdRef.current = true;
    let cancelled = false;
    (async () => {
      setCreating(true);
      try {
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
      } catch (e) {
        toast.error('Failed to start add-on: ' + (e?.message || 'Unknown error'));
        onClose?.();
      } finally {
        if (!cancelled) setCreating(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, parentQuote?.id]);

  const resetAndClose = async () => {
    // Delete the empty child quote + anything attached to it so we leave no orphans.
    if (newQuoteId) {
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

  const updateService = (idx, field, value) => setServiceItems(prev => {
    const next = [...prev];
    next[idx] = { ...next[idx], [field]: value };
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
        await base44.entities.ServiceLineItem.create({
          quote_id: newQuoteId,
          category: s.category || 'Custom',
          service_type: s.category || 'Custom',
          line_item_name: s.line_item_name,
          description: s.description || '',
          quantity: qty,
          unit_price: up,
          total_price: qty * up,
          is_custom: true,
          is_optional: false,
          approval_status: 'N/A',
          sort_order: 0,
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
      toast.success('Add-on created');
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
          <Plus className="w-4 h-4 text-primary" /> New Add-On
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
              {serviceItems.map((s, idx) => (
                <div key={s._key} className="grid grid-cols-[110px_1fr_56px_90px_28px] gap-1.5 items-center">
                  <Select value={s.category} onValueChange={v => updateService(idx, 'category', v)}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent className="z-[100]">{SERVICE_CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                  </Select>
                  <Input className="h-8 text-xs" value={s.line_item_name} onChange={e => updateService(idx, 'line_item_name', e.target.value)} placeholder="Line item name" />
                  <Input type="number" min="1" className="h-8 text-xs text-center" value={s.quantity} onChange={e => updateService(idx, 'quantity', e.target.value)} />
                  <Input type="number" inputMode="decimal" className="h-8 text-xs text-right" value={s.unit_price} onChange={e => updateService(idx, 'unit_price', e.target.value)} placeholder="Unit $" />
                  <button type="button" className="w-7 h-8 flex items-center justify-center rounded hover:bg-red-50 text-muted-foreground hover:text-destructive" onClick={() => setServiceItems(p => p.filter((_, i) => i !== idx))}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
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
                  <div className="grid grid-cols-[1fr_140px_28px] gap-1.5 items-center">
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