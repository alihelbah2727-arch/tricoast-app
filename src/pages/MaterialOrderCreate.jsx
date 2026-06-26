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
import { ArrowLeft, Plus, Trash2, Loader2, Save, Package, Copy } from 'lucide-react';
import { toast } from 'sonner';
import { formatCurrency } from '@/lib/quoteUtils';
import ValidationErrorBanner from '@/components/ValidationErrorBanner';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';

const generatePONumber = () => {
  const prefix = 'PO';
  const timestamp = Date.now().toString().slice(-6);
  return `${prefix}-${timestamp}`;
};

export default function MaterialOrderCreate() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [validationErrors, setValidationErrors] = useState([]);

  const [po, setPO] = useState({
    order_number: generatePONumber(),
    customer_name: '',
    customer_email: '',
    customer_phone: '',
    customer_address: '',
    status: 'Incomplete',
    order_date: new Date().toISOString().split('T')[0],
    delivery_date: '',
    delivery_time: '',
    buzz_code: '',
    notes: '',
  });

  const [materials, setMaterials] = useState([]);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [searchOrder, setSearchOrder] = useState('');

  const { data: storeCatalog = [] } = useQuery({
    queryKey: ['storeCatalog'],
    queryFn: () => base44.entities.StoreCatalog.list('store_number', 500),
  });

  const { data: existingOrders = [] } = useQuery({
    queryKey: ['existingMaterialOrders'],
    queryFn: () => base44.entities.MaterialOrder.filter({ status: { $ne: 'Cancelled' } }, null, 100),
  });

  const filteredOrders = existingOrders.filter(order => {
    const s = searchOrder.toLowerCase();
    return !s || 
      order.customer_name?.toLowerCase().includes(s) || 
      order.order_number?.toLowerCase().includes(s);
  });

  const importFromOrder = async (orderId) => {
    const order = existingOrders.find(o => o.id === orderId);
    if (!order) return;

    const orderMaterials = await base44.entities.MaterialLineItem.filter({ material_order_id: orderId });
    
    const newMaterials = orderMaterials.map(m => ({
      _key: Date.now() + Math.random(),
      material_type: m.material_type || 'Finished',
      material: m.material,
      sku: m.sku,
      store: m.store,
      quantity: m.quantity || 1,
      unit_price: m.unit_price || 0,
      material_allowance: m.material_allowance || 0,
      total_allowance: (m.material_allowance || 0) * (m.quantity || 1),
      description: m.description || '',
    }));

    setMaterials(newMaterials);
    setImportDialogOpen(false);
    toast.success(`Imported ${newMaterials.length} materials from ${order.order_number}`);
  };

  const createMutation = useMutation({
    mutationFn: async (data) => {
      const created = await base44.entities.MaterialOrder.create(data);
      return created.id;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      toast.success('Purchase order created');
      navigate('/material-orders');
    },
  });

  const handleSave = async () => {
    const errors = [];
    if (!po.customer_name) errors.push('Customer name is required');
    if (!po.customer_phone) errors.push('Customer phone is required');
    if (!po.customer_address) errors.push('Customer address is required');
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
    } finally {
      setSaving(false);
    }
  };

  const addMaterial = (type) => {
    setMaterials([
      ...materials,
      {
        _key: Date.now(),
        material_type: type || 'Finished',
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
    if (['quantity', 'material_allowance'].includes(field)) {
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
  const finishedMats = materials.filter(m => m.material_type !== 'Rough');
  const roughMats = materials.filter(m => m.material_type === 'Rough');

  const MaterialRow = ({ m, idx }) => (
    <div key={m._key} className={`rounded-xl p-4 border ${m.material_type === 'Rough' ? 'bg-blue-50/40 border-blue-200' : 'bg-muted/30 border-border/50'}`}>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Type</label>
          <Select value={m.material_type || 'Finished'} onValueChange={v => updateMaterial(idx, 'material_type', v)}>
            <SelectTrigger className="h-9 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Finished">Finished</SelectItem>
              <SelectItem value="Rough">Rough</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Material</label>
          <Input value={m.material} onChange={e => updateMaterial(idx, 'material', e.target.value)} placeholder="Material name" className="h-9 text-sm" />
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">SKU</label>
          <Input value={m.sku} onChange={e => updateMaterial(idx, 'sku', e.target.value)} placeholder="SKU" className="h-9 text-sm" />
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Qty</label>
          <Input type="number" min="1" value={m.quantity} onChange={e => updateMaterial(idx, 'quantity', parseInt(e.target.value) || 1)} className="h-9 text-sm" />
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Unit Price</label>
          <Input type="number" min="0" step="0.01" value={m.unit_price} onChange={e => updateMaterial(idx, 'unit_price', parseFloat(e.target.value) || 0)} className="h-9 text-sm" />
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Allowance</label>
          <Input type="number" min="0" step="0.01" value={m.material_allowance} onChange={e => updateMaterial(idx, 'material_allowance', parseFloat(e.target.value) || 0)} className="h-9 text-sm" />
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
      <div className="mt-3">
        <label className="text-xs text-muted-foreground mb-1 block">Description</label>
        <Input value={m.description} onChange={e => updateMaterial(idx, 'description', e.target.value)} placeholder="Description (optional)" className="h-9 text-sm" />
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 mb-8">
        <Button variant="ghost" size="icon" onClick={() => navigate('/material-orders')}>
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold">Create Purchase Order</h1>
          <p className="text-sm text-muted-foreground">New standalone material order</p>
        </div>
      </div>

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
            <Label className="text-xs text-muted-foreground mb-1.5 block">Delivery Date</Label>
            <Input type="date" value={po.delivery_date || ''} onChange={e => setPO(p => ({ ...p, delivery_date: e.target.value }))} />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Delivery Time</Label>
            <Input value={po.delivery_time || ''} onChange={e => setPO(p => ({ ...p, delivery_time: e.target.value }))} placeholder="e.g. 9am–12pm" />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Buzz Code</Label>
            <Input value={po.buzz_code || ''} onChange={e => setPO(p => ({ ...p, buzz_code: e.target.value }))} placeholder="Building access code" />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Target Store</Label>
            <Select value={po.target_store_number || ''} onValueChange={val => {
              const store = storeCatalog.find(s => s.store_number === val);
              setPO(p => ({ ...p, target_store_number: val, target_store_name: store?.store_name || '' }));
            }}>
              <SelectTrigger><SelectValue placeholder="Select store..." /></SelectTrigger>
              <SelectContent>
                {storeCatalog.map(s => (
                  <SelectItem key={s.store_number} value={s.store_number}>#{s.store_number} — {s.store_name}</SelectItem>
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
            <Label className="text-xs text-muted-foreground mb-1.5 block">Phone <span className="text-destructive">*</span></Label>
            <Input value={po.customer_phone} onChange={e => setPO(p => ({ ...p, customer_phone: e.target.value }))} placeholder="(555) 123-4567" />
          </div>
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Address <span className="text-destructive">*</span></Label>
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
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-foreground">Materials</h3>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-muted border border-border/50 inline-block" /> Finished: {finishedMats.length}</span>
            <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-blue-100 border border-blue-200 inline-block" /> Rough: {roughMats.length}</span>
          </div>
        </div>
        <div className="space-y-3">
          {materials.map((m, idx) => <MaterialRow key={m._key} m={m} idx={idx} />)}
        </div>
        <div className="flex gap-2 mt-4">
          <Button variant="outline" size="sm" onClick={() => setImportDialogOpen(true)} className="gap-2">
            <Copy className="w-4 h-4" /> Import from Order
          </Button>
          <Button variant="outline" size="sm" onClick={() => addMaterial('Finished')} className="gap-2">
            <Plus className="w-4 h-4" /> Add Finished Material
          </Button>
          <Button variant="outline" size="sm" onClick={() => addMaterial('Rough')} className="gap-2 text-blue-700 border-blue-300 hover:bg-blue-50">
            <Plus className="w-4 h-4" /> Add Rough Material
          </Button>
        </div>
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

      {/* Import Dialog */}
      <Dialog open={importDialogOpen} onOpenChange={setImportDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Copy className="w-5 h-5 text-primary" />
              Import Materials from Existing Order
            </DialogTitle>
          </DialogHeader>

          <div className="mb-4">
            <Input
              placeholder="Search by customer or order number..."
              value={searchOrder}
              onChange={e => setSearchOrder(e.target.value)}
              className="h-9"
            />
          </div>

          <div className="flex-1 overflow-y-auto border rounded-lg divide-y min-h-0">
            {filteredOrders.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">No orders found</p>
            ) : (
              filteredOrders.map(order => (
                <button
                  key={order.id}
                  className="w-full flex items-center justify-between px-4 py-3 hover:bg-muted/40 transition-colors text-left"
                  onClick={() => importFromOrder(order.id)}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-mono font-medium text-primary">{order.order_number}</span>
                      <span className="text-sm font-medium">{order.customer_name}</span>
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                      {order.status} • Created {new Date(order.created_date).toLocaleDateString()}
                    </div>
                  </div>
                  <Badge variant="outline" className="text-xs">{order.status}</Badge>
                </button>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}