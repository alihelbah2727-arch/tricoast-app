import React, { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Trash2, Loader2, FileText, Package, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { formatCurrency } from '@/lib/quoteUtils';
import HdMaterialNameField from '@/components/materials/HdMaterialNameField';
import { withHdProduct } from '@/lib/applyHdProductToRow';

const generatePONumber = () => `PO-${Date.now().toString().slice(-6)}`;

export default function GeneratePODialog({ open, onClose, vendor }) {
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);

  const [po, setPO] = useState({
    order_number: generatePONumber(),
    customer_name: '',
    customer_email: '',
    customer_phone: '',
    customer_address: '',
    status: 'Incomplete',
    order_date: new Date().toISOString().split('T')[0],
    delivery_date: '',
    notes: '',
  });

  const [materials, setMaterials] = useState([]);

  // Reset on open
  useEffect(() => {
    if (open) {
      setPO(prev => ({ ...prev, order_number: generatePONumber() }));
      setMaterials([]);
    }
  }, [open]);

  // Fetch existing material line items linked to this vendor
  const { data: existingMaterials = [], isLoading: loadingMaterials } = useQuery({
    queryKey: ['vendor-materials', vendor?.id],
    queryFn: () => base44.entities.MaterialLineItem.filter({ vendor_id: vendor?.id }),
    enabled: !!vendor?.id && open,
  });

  // Auto-populate materials when loaded
  useEffect(() => {
    if (existingMaterials.length > 0 && open) {
      const rows = existingMaterials.map(m => ({
        _key: m.id || Date.now() + Math.random(),
        material: m.material || '',
        sku: m.sku || '',
        store: m.store || '',
        quantity: m.quantity || 1,
        unit_price: m.unit_price || 0,
        material_allowance: m.material_allowance || 0,
        total_allowance: m.total_allowance || (m.material_allowance || 0) * (m.quantity || 1),
        description: m.description || '',
        material_type: m.material_type || 'Finished',
        source: m.source || 'N/A',
        vendor_id: vendor?.id,
        vendor_name: vendor?.name,
      }));
      setMaterials(rows);
    }
  }, [existingMaterials, open]);

  const addMaterial = () => {
    setMaterials(prev => [...prev, {
      _key: Date.now(),
      material: '',
      sku: '',
      store: '',
      quantity: 1,
      unit_price: 0,
      material_allowance: 0,
      total_allowance: 0,
      description: '',
      material_type: 'Finished',
      source: 'N/A',
      vendor_id: vendor?.id,
      vendor_name: vendor?.name,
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

  const removeMaterial = (idx) => {
    setMaterials(prev => prev.filter((_, i) => i !== idx));
  };

  const totalAmount = materials.reduce((sum, m) => sum + (m.total_allowance || 0), 0);

  const handleSave = async () => {
    if (!po.customer_name.trim()) { toast.error('Customer name is required'); return; }
    if (materials.length === 0) { toast.error('Add at least one material'); return; }
    const blank = materials.filter(m => !m.material.trim());
    if (blank.length > 0) { toast.error(`${blank.length} material row(s) missing a name`); return; }

    setSaving(true);
    try {
      const createdPO = await base44.entities.MaterialOrder.create({
        ...po,
        total_amount: totalAmount,
        target_store_name: vendor?.name,
      });

      for (const m of materials) {
        const { _key, ...mData } = m;
        await base44.entities.MaterialLineItem.create({
          ...mData,
          material_order_id: createdPO.id,
          vendor_id: vendor?.id,
          vendor_name: vendor?.name,
        });
      }

      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      queryClient.invalidateQueries({ queryKey: ['allMaterials'] });
      toast.success(`Purchase Order ${po.order_number} created`);
      onClose();
    } catch (e) {
      toast.error('Failed to create purchase order');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-primary" />
            Generate Purchase Order — {vendor?.name}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-5 py-1">
          {/* PO Header */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <Label className="text-xs text-muted-foreground mb-1 block">PO Number</Label>
              <Input value={po.order_number} readOnly className="bg-muted/50 font-mono text-sm" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1 block">Order Date</Label>
              <Input type="date" value={po.order_date} onChange={e => setPO(p => ({ ...p, order_date: e.target.value }))} className="text-sm" />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1 block">Delivery Date</Label>
              <Input type="date" value={po.delivery_date} onChange={e => setPO(p => ({ ...p, delivery_date: e.target.value }))} className="text-sm" />
            </div>
            <div className="flex items-end">
              <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 self-end mb-1">
                {vendor?.trade || 'Vendor'}
              </Badge>
            </div>
          </div>

          {/* Customer Info */}
          <div>
            <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Customer / Delivery Info</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">Customer Name *</Label>
                <Input value={po.customer_name} onChange={e => setPO(p => ({ ...p, customer_name: e.target.value }))} placeholder="Customer name" className="text-sm" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">Phone</Label>
                <Input value={po.customer_phone} onChange={e => setPO(p => ({ ...p, customer_phone: e.target.value }))} placeholder="(555) 123-4567" className="text-sm" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">Email</Label>
                <Input type="email" value={po.customer_email} onChange={e => setPO(p => ({ ...p, customer_email: e.target.value }))} placeholder="customer@example.com" className="text-sm" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1 block">Address</Label>
                <Input value={po.customer_address} onChange={e => setPO(p => ({ ...p, customer_address: e.target.value }))} placeholder="Delivery address" className="text-sm" />
              </div>
            </div>
            <div className="mt-3">
              <Label className="text-xs text-muted-foreground mb-1 block">Notes</Label>
              <Textarea value={po.notes} onChange={e => setPO(p => ({ ...p, notes: e.target.value }))} placeholder="Additional notes..." rows={2} className="text-sm" />
            </div>
          </div>

          {/* Materials */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Materials</h4>
              {loadingMaterials && (
                <span className="text-xs text-muted-foreground flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" /> Loading vendor materials...
                </span>
              )}
              {!loadingMaterials && existingMaterials.length > 0 && (
                <Badge className="bg-blue-50 text-blue-700 border-blue-200 text-xs">
                  {existingMaterials.length} item{existingMaterials.length !== 1 ? 's' : ''} auto-populated
                </Badge>
              )}
              {!loadingMaterials && existingMaterials.length === 0 && (
                <span className="text-xs text-amber-600 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" /> No prior materials found for this vendor
                </span>
              )}
            </div>

            <div className="space-y-2">
              {materials.map((m, idx) => (
                <div key={m._key} className="rounded-lg border bg-muted/20 p-3">
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                    <div className="sm:col-span-2">
                      <label className="text-xs text-muted-foreground mb-0.5 block">Material *</label>
                      <HdMaterialNameField
                        value={m.material}
                        onChange={v => updateMaterial(idx, 'material', v)}
                        onPick={p => setMaterials(prev => prev.map((row, i) => (i === idx ? withHdProduct(row, p) : row)))}
                        className="h-8 text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-0.5 block">SKU</label>
                      <Input value={m.sku} onChange={e => updateMaterial(idx, 'sku', e.target.value)} placeholder="SKU" className="h-8 text-sm" />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-0.5 block">Qty</label>
                      <Input
                        value={m.quantity}
                        onChange={e => updateMaterial(idx, 'quantity', e.target.value)}
                        onBlur={e => updateMaterial(idx, 'quantity', parseInt(e.target.value) || 1)}
                        placeholder="1"
                        className="h-8 text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-0.5 block">Allowance</label>
                      <Input
                        value={m.material_allowance}
                        onChange={e => updateMaterial(idx, 'material_allowance', e.target.value)}
                        onBlur={e => updateMaterial(idx, 'material_allowance', parseFloat(e.target.value) || 0)}
                        placeholder="0.00"
                        className="h-8 text-sm"
                      />
                    </div>
                    <div className="flex items-end gap-1">
                      <div className="flex-1">
                        <label className="text-xs text-muted-foreground mb-0.5 block">Total</label>
                        <div className="h-8 flex items-center text-sm font-semibold">{formatCurrency(m.total_allowance)}</div>
                      </div>
                      <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive shrink-0" onClick={() => removeMaterial(idx)}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs text-muted-foreground mb-0.5 block">Description</label>
                      <Input value={m.description} onChange={e => updateMaterial(idx, 'description', e.target.value)} placeholder="Optional description" className="h-8 text-sm" />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-0.5 block">Type</label>
                      <Select value={m.material_type || 'Finished'} onValueChange={v => updateMaterial(idx, 'material_type', v)}>
                        <SelectTrigger className="h-8 text-sm"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Finished">Finished</SelectItem>
                          <SelectItem value="Rough">Rough</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <Button variant="outline" size="sm" onClick={addMaterial} className="mt-3 gap-2 text-xs">
              <Plus className="w-3.5 h-3.5" /> Add Material
            </Button>
          </div>

          {/* Total + Actions */}
          <div className="flex items-center justify-between pt-3 border-t">
            <div className="flex items-center gap-2">
              <Package className="w-4 h-4 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">{materials.length} item{materials.length !== 1 ? 's' : ''}</span>
            </div>
            <div className="flex items-center gap-4">
              <div className="text-sm">
                <span className="text-muted-foreground">Total: </span>
                <span className="font-bold text-base">{formatCurrency(totalAmount)}</span>
              </div>
              <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
              <Button onClick={handleSave} disabled={saving} className="gap-2">
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                {saving ? 'Creating...' : 'Create PO'}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}