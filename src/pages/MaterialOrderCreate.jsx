import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ArrowLeft, Plus, Trash2, Loader2, Save, Package, Building2 } from 'lucide-react';
import { toast } from 'sonner';
import { formatCurrency } from '@/lib/quoteUtils';
import ValidationErrorBanner from '@/components/ValidationErrorBanner';

const generatePONumber = () => {
  const prefix = 'PO';
  const timestamp = Date.now().toString().slice(-6);
  return `${prefix}-${timestamp}`;
};

const PO_TYPES = [
  { key: 'finished', label: 'Finished Materials', description: 'Customer-facing materials with allowances' },
  { key: 'rough', label: 'Rough Materials', description: 'Trade materials for plumbing, electrical, HVAC' },
];

export default function MaterialOrderCreate() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [poType, setPoType] = useState(null); // null = selection screen
  const [validationErrors, setValidationErrors] = useState([]);

  const [po, setPO] = useState({
    order_number: generatePONumber(),
    customer_name: '',
    customer_email: '',
    customer_phone: '',
    customer_address: '',
    status: 'Draft',
    order_date: new Date().toISOString().split('T')[0],
    notes: '',
  });

  const [materials, setMaterials] = useState([]);

  const { data: storeCatalog = [] } = useQuery({
    queryKey: ['storeCatalog'],
    queryFn: () => base44.entities.StoreCatalog.list('store_number', 500),
  });

  const { data: vendors = [] } = useQuery({
    queryKey: ['vendors'],
    queryFn: () => base44.entities.Vendor.list('name', 500),
  });

  const createMutation = useMutation({
    mutationFn: async (data) => {
      const created = await base44.entities.MaterialOrder.create(data);
      return created.id;
    },
    onSuccess: (poId) => {
      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      toast.success('Purchase order created');
      navigate('/material-orders');
    },
  });

  const handleSave = async () => {
    const errors = [];
    if (!po.customer_name) errors.push('Customer name is required');
    if (!po.order_date) errors.push('Order date is required');
    if (materials.length === 0) errors.push('At least one material is required');
    const blankMaterials = materials.filter(m => !m.material);
    if (blankMaterials.length > 0) errors.push(`${blankMaterials.length} material row(s) are missing a name`);

    if (errors.length > 0) {
      setValidationErrors(errors);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setValidationErrors([]);

    setSaving(true);
    try {
      const totalAmount = materials.reduce((sum, m) => sum + (m.total_allowance || 0), 0);
      const poData = { ...po, total_amount: totalAmount };
      const poId = await createMutation.mutateAsync(poData);

      // Create material line items
      for (const m of materials) {
        const { _key, ...mData } = m;
        await base44.entities.MaterialLineItem.create({
          ...mData,
          material_order_id: poId,
        });
      }

      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      queryClient.invalidateQueries({ queryKey: ['allMaterials'] });
    } catch (error) {
      toast.error('Failed to create purchase order');
      console.error(error);
    } finally {
      setSaving(false);
    }
  };

  const addMaterial = () => {
    setMaterials([
      ...materials,
      {
        _key: Date.now(),
        material: '',
        sku: '',
        store: '',
        quantity: 1,
        unit_price: 0,
        material_allowance: 0,
        total_allowance: 0,
        description: '',
      },
    ]);
  };

  const updateMaterial = (idx, field, value) => {
    const updated = [...materials];
    updated[idx] = { ...updated[idx], [field]: value };

    if (['quantity', 'unit_price', 'material_allowance'].includes(field)) {
      const qty = updated[idx].quantity || 1;
      const allow = updated[idx].material_allowance || 0;
      updated[idx].total_allowance = allow * qty;
    }

    setMaterials(updated);
  };

  const removeMaterial = (idx) => {
    setMaterials(materials.filter((_, i) => i !== idx));
  };

  const totalAmount = materials.reduce((sum, m) => sum + (m.total_allowance || 0), 0);

  // Type selection screen
  if (!poType) {
    return (
      <div>
        <div className="flex items-center gap-3 mb-8">
          <Button variant="ghost" size="icon" onClick={() => navigate('/material-orders')}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div>
            <h1 className="text-xl font-bold">Create Purchase Order</h1>
            <p className="text-sm text-muted-foreground">Select PO type</p>
          </div>
        </div>

        <div className="max-w-xl mx-auto mt-12">
          <p className="text-center text-muted-foreground mb-8 text-sm">Choose the type of purchase order:</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {PO_TYPES.map(pt => (
              <button
                key={pt.key}
                onClick={() => setPoType(pt.key)}
                className="p-6 rounded-xl border-2 border-border hover:border-primary hover:bg-primary/5 transition-all text-left group"
              >
                <div className="p-3 rounded-lg bg-muted inline-block mb-4 group-hover:bg-primary/10 transition-colors">
                  <Package className="w-6 h-6 text-muted-foreground group-hover:text-primary transition-colors" />
                </div>
                <h3 className="font-semibold text-sm mb-1">{pt.label}</h3>
                <p className="text-xs text-muted-foreground">{pt.description}</p>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 mb-8">
        <Button variant="ghost" size="icon" onClick={() => setPoType(null)}>
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold">Create {poType === 'finished' ? 'Finished' : 'Rough'} Materials PO</h1>
          <p className="text-sm text-muted-foreground">New standalone material order</p>
        </div>
      </div>

      {/* Validation Banner */}
      <ValidationErrorBanner errors={validationErrors} onDismiss={() => setValidationErrors([])} />

      {/* PO Details */}
      <Card className="p-6">
        <h3 className="text-sm font-semibold text-foreground mb-4">Order Details</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">PO Number</Label>
            <Input value={po.order_number} readOnly className="bg-muted/50 font-mono" />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Order Date</Label>
            <Input type="date" value={po.order_date} onChange={e => setPO(p => ({ ...p, order_date: e.target.value }))} />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Target Store</Label>
            <Select value={po.target_store_number || ''} onValueChange={val => {
              const store = storeCatalog.find(s => s.store_number === val);
              setPO(p => ({ ...p, target_store_number: val, target_store_name: store?.store_name || '' }));
            }}>
              <SelectTrigger>
                <SelectValue placeholder="Select store..." />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={null}>— None —</SelectItem>
                {storeCatalog.map(s => (
                  <SelectItem key={s.store_number} value={s.store_number}>
                    #{s.store_number} — {s.store_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <h3 className="text-sm font-semibold text-foreground mb-4 pt-4 border-t">Customer Information</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Customer Name *</Label>
            <Input value={po.customer_name} onChange={e => setPO(p => ({ ...p, customer_name: e.target.value }))} placeholder="Customer name" />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Email</Label>
            <Input type="email" value={po.customer_email} onChange={e => setPO(p => ({ ...p, customer_email: e.target.value }))} placeholder="customer@example.com" />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Phone</Label>
            <Input value={po.customer_phone} onChange={e => setPO(p => ({ ...p, customer_phone: e.target.value }))} placeholder="(555) 123-4567" />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Address</Label>
            <Input value={po.customer_address} onChange={e => setPO(p => ({ ...p, customer_address: e.target.value }))} placeholder="Street address" />
          </div>
        </div>

        <div className="mt-4">
          <Label className="text-xs text-muted-foreground mb-1.5 block">Notes</Label>
          <Textarea value={po.notes} onChange={e => setPO(p => ({ ...p, notes: e.target.value }))} placeholder="Any additional notes..." rows={3} />
        </div>
      </Card>

      {/* Materials */}
      <Card className="p-6">
        <h3 className="text-sm font-semibold text-foreground mb-4">Materials</h3>
        <div className="space-y-3">
          {materials.map((m, idx) => (
            <div key={m._key} className="bg-muted/30 rounded-xl p-4 border border-border/50">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Material</label>
                  <Input
                    value={m.material}
                    onChange={e => updateMaterial(idx, 'material', e.target.value)}
                    placeholder="Material name"
                    className="h-9 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">SKU</label>
                  <Input
                    value={m.sku}
                    onChange={e => updateMaterial(idx, 'sku', e.target.value)}
                    placeholder="SKU"
                    className="h-9 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Qty</label>
                  <Input
                    type="number"
                    min="1"
                    value={m.quantity}
                    onChange={e => updateMaterial(idx, 'quantity', parseInt(e.target.value) || 1)}
                    className="h-9 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Unit Price</label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={m.unit_price}
                    onChange={e => updateMaterial(idx, 'unit_price', parseFloat(e.target.value) || 0)}
                    className="h-9 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Allowance</label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={m.material_allowance}
                    onChange={e => updateMaterial(idx, 'material_allowance', parseFloat(e.target.value) || 0)}
                    className="h-9 text-sm"
                  />
                </div>
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <label className="text-xs text-muted-foreground mb-1 block">Total</label>
                    <div className="h-9 flex items-center text-sm font-semibold">{formatCurrency(m.total_allowance)}</div>
                  </div>
                  <Button variant="ghost" size="icon" className="h-9 w-9 text-destructive hover:text-destructive" onClick={() => removeMaterial(idx)}>
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-muted-foreground mb-1 block">Description</label>
                  <Input
                    value={m.description}
                    onChange={e => updateMaterial(idx, 'description', e.target.value)}
                    placeholder="Description (optional)"
                    className="h-9 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1 flex items-center gap-1"><Building2 className="w-3 h-3" />Vendor</label>
                  <Select
                    value={m.vendor_id || ''}
                    onValueChange={val => {
                      const vendor = vendors.find(v => v.id === val);
                      updateMaterial(idx, 'vendor_id', val || null);
                      updateMaterial(idx, 'vendor_name', vendor?.name || null);
                    }}
                  >
                    <SelectTrigger className="h-9 text-sm">
                      <SelectValue placeholder="— No vendor —" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={null}>— No vendor —</SelectItem>
                      {vendors.map(v => (
                        <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          ))}
        </div>

        <Button variant="outline" size="sm" onClick={addMaterial} className="gap-2 mt-4">
          <Plus className="w-4 h-4" /> Add Material
        </Button>
      </Card>

      {/* Summary */}
      <Card className="p-6">
        <div className="flex justify-end">
          <div className="text-sm">
            <span className="text-muted-foreground">Total Amount: </span>
            <span className="font-semibold text-lg">{formatCurrency(totalAmount)}</span>
          </div>
        </div>
      </Card>

      {/* Actions */}
      <div className="flex justify-end gap-3 pb-8">
        <Button variant="outline" onClick={() => navigate('/material-orders')}>Cancel</Button>
        <Button onClick={handleSave} disabled={saving} className="gap-2">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          {saving ? 'Creating...' : 'Create PO'}
        </Button>
      </div>
    </div>
  );
}