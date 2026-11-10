import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Trash2, Loader2, Save, Building2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { formatCurrency } from '@/lib/quoteUtils';
import { PO_BRANDS } from '@/lib/poBrands';
import HdMaterialNameField from '@/components/materials/HdMaterialNameField';
import { withHdProduct } from '@/lib/applyHdProductToRow';

const generatePONumber = () => `PO-${Date.now().toString().slice(-6)}`;

function MaterialRow({ m, idx, updateMaterial, removeMaterial, onPickHd }) {
  return (
    <div className={`rounded-xl p-3 border ${m.material_type === 'Rough' ? 'bg-blue-50/40 border-blue-200' : 'bg-muted/30 border-border/50'}`}>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-[96px_minmax(0,2.8fr)_minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
        <div>
          <label className="text-[10px] text-muted-foreground mb-0.5 block">Type</label>
          <Select value={m.material_type || 'Finished'} onValueChange={v => updateMaterial(idx, 'material_type', v)}>
            <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="Finished">Finished</SelectItem>
              <SelectItem value="Rough">Rough</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="text-[10px] text-muted-foreground mb-0.5 block">Material</label>
          <HdMaterialNameField
            value={m.material}
            onChange={v => updateMaterial(idx, 'material', v)}
            onPick={p => onPickHd(idx, p)}
            className="h-8 text-xs"
          />
        </div>
        <div>
          <label className="text-[10px] text-muted-foreground mb-0.5 block">SKU</label>
          <Input value={m.sku} onChange={e => updateMaterial(idx, 'sku', e.target.value)} placeholder="SKU" className="h-8 text-xs" />
        </div>
        <div>
          <label className="text-[10px] text-muted-foreground mb-0.5 block">Qty</label>
          <div className="flex h-8 gap-1">
            <Input
              value={m.quantity}
              onChange={e => updateMaterial(idx, 'quantity', e.target.value)}
              onBlur={e => updateMaterial(idx, 'quantity', parseInt(e.target.value) || 1)}
              placeholder="1"
              className="h-8 text-xs flex-1 min-w-0"
            />
            <Select value={m.qty_unit || 'Each'} onValueChange={v => updateMaterial(idx, 'qty_unit', v)}>
              <SelectTrigger className="h-8 w-16 text-[10px] px-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Each">Each</SelectItem>
                <SelectItem value="FT">FT</SelectItem>
                <SelectItem value="SQFT">SQFT</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div>
          <label className="text-[10px] text-muted-foreground mb-0.5 block">Unit Price</label>
          <Input
            value={m.unit_price}
            onChange={e => updateMaterial(idx, 'unit_price', e.target.value)}
            onBlur={e => updateMaterial(idx, 'unit_price', parseFloat(e.target.value) || 0)}
            placeholder="0.00"
            className="h-8 text-xs"
          />
        </div>
        <div>
          <label className="text-[10px] text-muted-foreground mb-0.5 block">Allowance</label>
          <Input
            value={m.material_allowance}
            onChange={e => updateMaterial(idx, 'material_allowance', e.target.value)}
            onBlur={e => updateMaterial(idx, 'material_allowance', parseFloat(e.target.value) || 0)}
            placeholder="0.00"
            className="h-8 text-xs"
          />
        </div>
        <div className="flex items-end gap-1">
          <div className="flex-1">
            <label className="text-[10px] text-muted-foreground mb-0.5 block">Total</label>
            <div className="h-8 flex items-center text-xs font-semibold">{formatCurrency(m.total_allowance)}</div>
          </div>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive shrink-0" onClick={() => removeMaterial(idx)}>
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>
      <Input value={m.description} onChange={e => updateMaterial(idx, 'description', e.target.value)} placeholder="Description (optional)" className="h-8 text-xs mt-2" />
    </div>
  );
}

export default function CreateStandalonePODialog({ open, onClose, job, vendors = [], stores = [], onCreated }) {
  const queryClient = useQueryClient();
  const q = job?.quote;

  const [po, setPO] = useState(() => ({
    order_number: generatePONumber(),
    customer_name: q?.customer_name || '',
    customer_email: q?.customer_email || '',
    customer_phone: q?.customer_phone || '',
    customer_address: [q?.customer_address, q?.customer_city, q?.customer_postal_code].filter(Boolean).join(', '),
    brand: 'TriCoast',
    status: 'Incomplete',
    order_date: new Date().toISOString().split('T')[0],
    delivery_date: '',
    delivery_time: '',
    buzz_code: q?.buzz_code || '',
    notes: '',
    lead_id: q?.lead_id || '',
    quote_id: '',
    store_number: q?.store_number || '',
    store_name: q?.store_name || '',
  }));
  const [materials, setMaterials] = useState([]);
  const [selectedVendorId, setSelectedVendorId] = useState('');
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState([]);

  // Re-seed the form when opened for a different job.
  React.useEffect(() => {
    if (!open || !q) return;
    setPO({
      order_number: generatePONumber(),
      customer_name: q?.customer_name || '',
      customer_email: q?.customer_email || '',
      customer_phone: q?.customer_phone || '',
      customer_address: [q?.customer_address, q?.customer_city, q?.customer_postal_code].filter(Boolean).join(', '),
      brand: 'TriCoast',
      status: 'Incomplete',
      order_date: new Date().toISOString().split('T')[0],
      delivery_date: '',
      delivery_time: '',
      buzz_code: q?.buzz_code || '',
      notes: '',
      lead_id: q?.lead_id || '',
      quote_id: '',
      store_number: q?.store_number || '',
      store_name: q?.store_name || '',
    });
    setMaterials([]);
    setSelectedVendorId('');
    setErrors([]);
  }, [open, q?.id]);

  const selectedVendor = vendors.find(v => v.id === selectedVendorId) || null;

  const addMaterial = (type) => {
    setMaterials(prev => [...prev, {
      _key: Date.now() + Math.random(),
      material_type: type || 'Finished',
      material: '', sku: '', store: '',
      quantity: 1, unit_price: 0, material_allowance: 0,
      total_allowance: 0, description: '',
    }]);
  };

  const updateMaterial = (idx, field, value) => {
    setMaterials(prev => {
      const updated = [...prev];
      updated[idx] = { ...updated[idx], [field]: value };
      const qty = parseFloat(updated[idx].quantity) || 1;
      const allow = parseFloat(updated[idx].material_allowance) || 0;
      updated[idx].total_allowance = allow * qty;
      return updated;
    });
  };

  const removeMaterial = (idx) => setMaterials(prev => prev.filter((_, i) => i !== idx));

  const pickHdProduct = (idx, product) => {
    setMaterials(prev => prev.map((row, i) => (i === idx ? withHdProduct(row, product) : row)));
  };

  const totalAmount = materials.reduce((sum, m) => sum + (m.total_allowance || 0), 0);

  const handleSave = async () => {
    const errs = [];
    if (!po.customer_name) errs.push('Customer name is required');
    if (!po.order_date) errs.push('Order date is required');
    if (materials.length === 0) errs.push('At least one material is required');
    const blank = materials.filter(m => !m.material);
    if (blank.length > 0) errs.push(`${blank.length} material row(s) are missing a name`);
    if (errs.length > 0) { setErrors(errs); return; }
    setErrors([]);

    setSaving(true);
    try {
      const totalAmountVal = materials.reduce((sum, m) => sum + (m.total_allowance || 0), 0);
      const vendorFields = selectedVendor ? { vendor_name: selectedVendor.name, vendor_email: selectedVendor.email || '' } : {};
      const poData = { ...po, ...vendorFields, total_amount: totalAmountVal };
      const created = await base44.entities.MaterialOrder.create(poData);
      const poId = created.id;

      const vendorStamp = selectedVendor ? { vendor_id: selectedVendor.id, vendor_name: selectedVendor.name } : {};
      for (const m of materials) {
        const { _key, ...mData } = m;
        await base44.entities.MaterialLineItem.create({ ...mData, ...vendorStamp, material_order_id: poId });
      }

      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      queryClient.invalidateQueries({ queryKey: ['allMaterials'] });
      toast.success('Standalone PO created');
      const savedMaterials = materials.map(({ _key, ...m }) => ({ ...m, material_order_id: poId, ...vendorStamp }));
      onCreated?.({ ...created, ...vendorFields, total_amount: totalAmountVal }, savedMaterials);
      onClose?.();
    } catch (e) {
      toast.error('Failed to create purchase order');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={o => { if (!o) onClose?.(); }}>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-primary" />
            Create Standalone PO
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-orange-200 bg-orange-50 text-orange-800 text-xs">
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>Pre-filled from job <strong>{q?.quote_number || '—'}</strong> — {q?.customer_name}. This PO will <strong>not</strong> be linked to the quote.</span>
          </div>

          {errors.length > 0 && (
            <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive space-y-0.5">
              {errors.map((e, i) => <div key={i}>• {e}</div>)}
            </div>
          )}

          {/* Order details */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <Label className="text-[10px] text-muted-foreground mb-1 block">PO Number</Label>
              <Input value={po.order_number} readOnly className="bg-muted/50 font-mono h-8 text-xs" />
            </div>
            <div>
              <Label className="text-[10px] text-muted-foreground mb-1 block">Order Date</Label>
              <Input type="date" value={po.order_date} onChange={e => setPO(p => ({ ...p, order_date: e.target.value }))} className="h-8 text-xs" />
            </div>
            <div>
              <Label className="text-[10px] text-muted-foreground mb-1 block">Delivery Date</Label>
              <Input type="date" value={po.delivery_date || ''} onChange={e => setPO(p => ({ ...p, delivery_date: e.target.value }))} className="h-8 text-xs" />
            </div>
            <div>
              <Label className="text-[10px] text-muted-foreground mb-1 block">Buzz Code</Label>
              <Input value={po.buzz_code || ''} onChange={e => setPO(p => ({ ...p, buzz_code: e.target.value }))} placeholder="Access code" className="h-8 text-xs" />
            </div>
            <div>
              <Label className="text-[10px] text-muted-foreground mb-1 block">Target Store</Label>
              <Select value={po.target_store_number || ''} onValueChange={val => {
                const store = stores.find(s => s.store_number === val);
                setPO(p => ({ ...p, target_store_number: val, target_store_name: store?.store_name || '' }));
              }}>
                <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Select..." /></SelectTrigger>
                <SelectContent>
                  {stores.map(s => <SelectItem key={s.store_number} value={s.store_number}>#{s.store_number} — {s.store_name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-[10px] text-muted-foreground mb-1 block">Brand</Label>
              <Select value={po.brand} onValueChange={v => setPO(p => ({ ...p, brand: v }))}>
                <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.values(PO_BRANDS).map(br => <SelectItem key={br.id} value={br.id}>{br.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Customer */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label className="text-[10px] text-muted-foreground mb-1 block">Customer Name <span className="text-destructive">*</span></Label>
              <Input value={po.customer_name} onChange={e => setPO(p => ({ ...p, customer_name: e.target.value }))} className="h-8 text-xs" />
            </div>
            <div>
              <Label className="text-[10px] text-muted-foreground mb-1 block">Address</Label>
              <Input value={po.customer_address} onChange={e => setPO(p => ({ ...p, customer_address: e.target.value }))} className="h-8 text-xs" />
            </div>
          </div>

          {/* Vendor */}
          <div>
            <Label className="text-[10px] text-muted-foreground mb-1 block">Vendor (optional)</Label>
            <Select value={selectedVendorId} onValueChange={setSelectedVendorId}>
              <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Choose a vendor..." /></SelectTrigger>
              <SelectContent>
                {vendors.map(v => (
                  <SelectItem key={v.id} value={v.id}>
                    {v.name}{v.trade ? ` (${v.trade})` : ''}{v.email ? ` — ${v.email}` : ' — no email'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selectedVendor && (
              <p className="text-[10px] text-muted-foreground mt-1 flex items-center gap-1">
                <Building2 className="w-3 h-3" />
                {selectedVendor.contact_person ? `${selectedVendor.contact_person} · ` : ''}{selectedVendor.phone || selectedVendor.email || 'No contact info'}
              </p>
            )}
          </div>

          {/* Materials */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <Label className="text-xs font-semibold">Materials</Label>
              <span className="text-xs text-muted-foreground">{materials.length} item(s) · {formatCurrency(totalAmount)}</span>
            </div>
            <div className="space-y-2">
              {materials.map((m, idx) => (
                <MaterialRow key={m._key} m={m} idx={idx} updateMaterial={updateMaterial} removeMaterial={removeMaterial} onPickHd={pickHdProduct} />
              ))}
            </div>
            <div className="flex gap-2 mt-2">
              <Button variant="outline" size="sm" onClick={() => addMaterial('Finished')} className="gap-1.5 h-7 text-xs">
                <Plus className="w-3.5 h-3.5" /> Finished
              </Button>
              <Button variant="outline" size="sm" onClick={() => addMaterial('Rough')} className="gap-1.5 h-7 text-xs text-blue-700 border-blue-300 hover:bg-blue-50">
                <Plus className="w-3.5 h-3.5" /> Rough
              </Button>
            </div>
          </div>

          <div>
            <Label className="text-[10px] text-muted-foreground mb-1 block">Notes</Label>
            <Textarea value={po.notes} onChange={e => setPO(p => ({ ...p, notes: e.target.value }))} placeholder="Additional notes..." rows={2} className="text-xs" />
          </div>
        </div>

        <DialogFooter className="mt-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving} className="gap-1.5">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {saving ? 'Creating...' : 'Create PO'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}