import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { fetchAllVendors } from '@/lib/vendorList';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Combobox } from '@/components/ui/combobox';
import { ArrowLeft, Plus, Trash2, Loader2, Save, Package, User, ClipboardList, FileText, ExternalLink, Clock, Building2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { formatCurrency } from '@/lib/quoteUtils';
import ValidationErrorBanner from '@/components/ValidationErrorBanner';
import VendorFormDialog from '@/components/vendors/VendorFormDialog';
import { PO_BRANDS } from '@/lib/poBrands';
import HdMaterialNameField from '@/components/materials/HdMaterialNameField';
import { withHdProduct } from '@/lib/applyHdProductToRow';

function MaterialRow({ m, idx, updateMaterial, removeMaterial, onPickHd }) {
  return (
    <div className={`rounded-xl p-4 border ${m.material_type === 'Rough' ? 'bg-blue-50/40 border-blue-200' : 'bg-muted/30 border-border/50'}`}>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Type</label>
          <Select value={m.material_type || 'Finished'} onValueChange={v => updateMaterial(idx, 'material_type', v)}>
            <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="Finished">Finished</SelectItem>
              <SelectItem value="Rough">Rough</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Material</label>
          <HdMaterialNameField
            value={m.material}
            onChange={v => updateMaterial(idx, 'material', v)}
            onPick={p => onPickHd(idx, p)}
            className="h-9 text-sm"
          />
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">SKU</label>
          <Input value={m.sku} onChange={e => updateMaterial(idx, 'sku', e.target.value)} placeholder="SKU" className="h-9 text-sm" />
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Qty</label>
          <div className="flex h-9 gap-1">
            <Input
              value={m.quantity}
              onChange={e => updateMaterial(idx, 'quantity', e.target.value)}
              onBlur={e => updateMaterial(idx, 'quantity', parseInt(e.target.value) || 1)}
              placeholder="1"
              className="h-9 text-sm flex-1 min-w-0"
            />
            <Select value={m.qty_unit || 'Each'} onValueChange={v => updateMaterial(idx, 'qty_unit', v)}>
              <SelectTrigger className="h-9 w-20 text-xs px-2"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Each">Each</SelectItem>
                <SelectItem value="FT">FT</SelectItem>
                <SelectItem value="SQFT">SQFT</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Unit Price</label>
          <Input
            value={m.unit_price}
            onChange={e => updateMaterial(idx, 'unit_price', e.target.value)}
            onBlur={e => updateMaterial(idx, 'unit_price', parseFloat(e.target.value) || 0)}
            placeholder="0.00"
            className="h-9 text-sm"
          />
        </div>
        <div>
          <label className="text-xs text-muted-foreground mb-1 block">Allowance</label>
          <Input
            value={m.material_allowance}
            onChange={e => updateMaterial(idx, 'material_allowance', e.target.value)}
            onBlur={e => updateMaterial(idx, 'material_allowance', parseFloat(e.target.value) || 0)}
            placeholder="0.00"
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
      <div className="mt-3">
        <label className="text-xs text-muted-foreground mb-1 block">Description</label>
        <Input value={m.description} onChange={e => updateMaterial(idx, 'description', e.target.value)} placeholder="Description (optional)" className="h-9 text-sm" />
      </div>
    </div>
  );
}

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
  const [searchParams] = useSearchParams();
  const prefillQuoteId = searchParams.get('quoteId');
  const fromJobId = searchParams.get('fromJob');
  const [linkedQuote, setLinkedQuote] = useState(null);

  const [deliveryType, setDeliveryType] = useState('Delivery');

  const [po, setPO] = useState({
    order_number: generatePONumber(),
    customer_name: '',
    customer_email: '',
    customer_phone: '',
    customer_address: '',
    brand: 'TriCoast',
    status: 'Incomplete',
    order_date: new Date().toISOString().split('T')[0],
    delivery_date: '',
    delivery_time: '',
    buzz_code: '',
    notes: '',
    lead_id: '',
    quote_id: '',
    });

    const [selectedLead, setSelectedLead] = useState(null);
    const [selectedRelatedPO, setSelectedRelatedPO] = useState(null);

  const { data: materialOrders = [] } = useQuery({
    queryKey: ['materialOrders'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 200),
  });

  // Prefill from a linked quote (used by Purchasing "Set Up Materials" action for new add-ons)
  useEffect(() => {
    if (!prefillQuoteId) return;
    let active = true;
    (async () => {
      try {
        const q = await base44.entities.Quote.get(prefillQuoteId);
        if (!active) return;
        setLinkedQuote(q);
        // When prefilled quote is an add-on / AFS, auto-link this new PO to the
        // parent quote's primary MaterialOrder so it folds under the parent job.
        let parentMaterialOrderId = '';
        if (q.parent_quote_id) {
          const parentOrders = materialOrders
            .filter((o) => o.quote_id === q.parent_quote_id)
            .sort((a, b) => new Date(a.created_date || 0) - new Date(b.created_date || 0));
          if (parentOrders[0]) {
            parentMaterialOrderId = parentOrders[0].id;
            setSelectedRelatedPO(parentOrders[0]);
          }
        }
        setPO(p => ({
          ...p,
          quote_id: q.id,
          lead_id: q.lead_id || '',
          customer_id: q.customer_id || '',
          customer_name: q.customer_name || '',
          customer_email: q.customer_email || '',
          customer_phone: q.customer_phone || '',
          customer_address: q.customer_address || '',
          store_number: q.store_number || '',
          store_name: q.store_name || '',
          parent_material_order_id: parentMaterialOrderId,
        }));
      } catch {
        toast.error('Failed to load linked quote');
      }
    })();
    return () => { active = false; };
  }, [prefillQuoteId, materialOrders]);

  // Prefill from a job (Purchasing "Create Standalone PO" action): carry the
  // job's customer/store/lead details into a NEW standalone PO, but deliberately
  // leave quote_id empty so the PO is unlinked and lands in Standalone POs.
  useEffect(() => {
    if (!fromJobId) return;
    let active = true;
    (async () => {
      try {
        const q = await base44.entities.Quote.get(fromJobId);
        if (!active) return;
        setLinkedQuote(q);
        const addressParts = [q.customer_address, q.customer_city, q.customer_postal_code].filter(Boolean).join(', ');
        setPO(p => ({
          ...p,
          customer_name: q.customer_name || '',
          customer_email: q.customer_email || '',
          customer_phone: q.customer_phone || '',
          customer_address: addressParts || '',
          buzz_code: q.buzz_code || '',
          lead_id: q.lead_id || '',
          store_number: q.store_number || '',
          store_name: q.store_name || '',
        }));
      } catch {
        toast.error('Failed to load job details');
      }
    })();
    return () => { active = false; };
  }, [fromJobId]);

  const [materials, setMaterials] = useState([]);

  const { data: storeCatalog = [] } = useQuery({
    queryKey: ['storeCatalog'],
    queryFn: () => base44.entities.StoreCatalog.list('store_number', 500),
  });

  const { data: leads = [] } = useQuery({
    queryKey: ['leads'],
    queryFn: () => base44.entities.Lead.list('-created_date', 200),
  });

  const { data: vendors = [], refetch: refetchVendors } = useQuery({
    queryKey: ['vendors'],
    queryFn: fetchAllVendors,
  });

  const [selectedVendorId, setSelectedVendorId] = useState('');
  const [vendorDialogOpen, setVendorDialogOpen] = useState(false);
  const [savingVendor, setSavingVendor] = useState(false);

  const selectedVendor = vendors.find(v => v.id === selectedVendorId) || null;

  const handleSaveVendor = async (form) => {
    setSavingVendor(true);
    try {
      const created = await base44.entities.Vendor.create({ ...form, is_active: true });
      await refetchVendors();
      setSelectedVendorId(created.id);
      setVendorDialogOpen(false);
      toast.success('Vendor added');
    } catch (e) {
      toast.error('Failed to add vendor');
    } finally {
      setSavingVendor(false);
    }
  };

  const handleLeadSelect = (lead) => {
    if (!lead) {
      setSelectedLead(null);
      setPO(p => ({ ...p, lead_id: '', customer_id: '', customer_name: '', customer_email: '', customer_phone: '', customer_address: '' }));
      return;
    }
    setSelectedLead(lead);
    setPO(p => ({
      ...p,
      lead_id: lead.id,
      customer_id: lead.customer_id || '',
      customer_name: lead.customer_name || '',
      customer_email: lead.email || '',
      customer_phone: lead.phone || '',
      customer_address: lead.address || '',
    }));
  };

  const handleRelatedPOSelect = (po) => {
    if (!po) {
      setSelectedRelatedPO(null);
      setPO(p => ({ ...p, parent_material_order_id: '' }));
      return;
    }
    setSelectedRelatedPO(po);
    setPO(p => ({ ...p, parent_material_order_id: po.id }));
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
    const hasLinkedContext = !!po.lead_id || !!po.parent_material_order_id;
    if (!hasLinkedContext && !po.customer_name) errors.push('Customer name is required');
    if (!hasLinkedContext && deliveryType === 'Delivery' && !po.customer_address) errors.push('Customer address is required');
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
      // Stamp the selected vendor on the PO itself (not just the line items) so
      // the "Vendor (existing)" dropdown in edit retains it and the printed PO
      // reflects it. Without this the PO saves with no vendor_name.
      const vendorFields = selectedVendor ? { vendor_name: selectedVendor.name, vendor_email: selectedVendor.email || '' } : {};
      const poData = { ...po, ...vendorFields, total_amount: totalAmount };
      const poId = await createMutation.mutateAsync(poData);

      const vendorStamp = selectedVendor ? { vendor_id: selectedVendor.id, vendor_name: selectedVendor.name } : {};
      const quoteLink = po.quote_id ? { quote_id: po.quote_id } : {};
      for (const m of materials) {
        const { _key, ...mData } = m;
        await base44.entities.MaterialLineItem.create({
          ...mData,
          ...vendorStamp,
          ...quoteLink,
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
    const qty = parseFloat(updated[idx].quantity) || 1;
    const allow = parseFloat(updated[idx].material_allowance) || 0;
    updated[idx].total_allowance = allow * qty;
    setMaterials(updated);
  };

  const removeMaterial = (idx) => {
    setMaterials(materials.filter((_, i) => i !== idx));
  };

  const pickHdProduct = (idx, product) => {
    setMaterials(prev => prev.map((row, i) => (i === idx ? withHdProduct(row, product) : row)));
  };

  const totalAmount = materials.reduce((sum, m) => sum + (m.total_allowance || 0), 0);
  const finishedMats = materials.filter(m => m.material_type !== 'Rough');
  const roughMats = materials.filter(m => m.material_type === 'Rough');

  const now = new Date();
  const hour = now.getHours();
  const isBusinessHours = hour >= 8 && hour < 17;
  const isWeekend = now.getDay() === 0 || now.getDay() === 6;



  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 mb-8">
        <div>
          <h1 className="text-2xl font-bold">Create Purchase Order</h1>
          <p className="text-sm text-muted-foreground">New standalone material order</p>
        </div>
      </div>

      {linkedQuote && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg border border-orange-200 bg-orange-50 text-orange-800 text-xs">
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          {fromJobId ? (
            <span>Standalone PO pre-filled from job <strong className="font-semibold">{linkedQuote.quote_number || '—'}</strong> — {linkedQuote.customer_name}. This PO will <strong>not</strong> be linked to the quote and will appear in Standalone POs.</span>
          ) : (
            <span>Setting up materials for <strong className="font-semibold">{linkedQuote.quote_number || 'Add-on'}</strong> — {linkedQuote.customer_name}. Saving will link this PO and its line items back to the quote.</span>
          )}
        </div>
      )}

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
            <Label className="text-xs text-muted-foreground mb-1.5 block">Delivery Type</Label>
            <div className="flex rounded-md overflow-hidden border border-input">
              {['Delivery', 'Pickup'].map(opt => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setDeliveryType(opt)}
                  className={`flex-1 py-2 text-sm font-medium transition-colors ${deliveryType === opt ? 'bg-primary text-primary-foreground' : 'bg-background text-muted-foreground hover:bg-muted'}`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>
          {deliveryType === 'Delivery' && (
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Delivery Date</Label>
            <Input type="date" value={po.delivery_date || ''} onChange={e => setPO(p => ({ ...p, delivery_date: e.target.value }))} />
          </div>
          )}
          {deliveryType === 'Delivery' && (
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Delivery Time</Label>
            <Input value={po.delivery_time || ''} onChange={e => setPO(p => ({ ...p, delivery_time: e.target.value }))} placeholder="e.g. 9am–12pm" />
          </div>
          )}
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

        <div className="pt-4 border-t">
          <Label className="text-xs text-muted-foreground mb-1.5 block">Brand Logo on PO</Label>
          <div className="flex items-center gap-3">
            {Object.values(PO_BRANDS).map(br => (
              <button key={br.id} type="button" onClick={() => setPO(p => ({ ...p, brand: br.id }))}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg border transition-all ${po.brand === br.id ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/40'}`}>
                <img src={br.logoUrl} alt={br.label} className="h-7 w-auto"/>
                <span className="text-xs font-medium">{br.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="pt-4 border-t">
          <Label className="text-xs text-muted-foreground mb-1.5 block">Vendor (Optional)</Label>
          <div className="flex gap-2">
            <Select value={selectedVendorId} onValueChange={setSelectedVendorId}>
              <SelectTrigger><SelectValue placeholder="Choose a vendor..." /></SelectTrigger>
              <SelectContent>
                {vendors.map(v => (
                  <SelectItem key={v.id} value={v.id}>
                    {v.name}{v.trade ? ` (${v.trade})` : ''}{v.email ? ` — ${v.email}` : ' — no email on file'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="button" variant="outline" size="sm" className="gap-2 shrink-0" onClick={() => setVendorDialogOpen(true)}>
              <Plus className="w-4 h-4" /> New Vendor
            </Button>
          </div>
          {selectedVendor && (
            <p className="text-xs text-muted-foreground mt-1.5 flex items-center gap-1">
              <Building2 className="w-3 h-3" />
              {selectedVendor.contact_person ? `${selectedVendor.contact_person} · ` : ''}{selectedVendor.phone || selectedVendor.email || 'No contact info'}
            </p>
          )}
        </div>

        <h3 className="text-sm font-semibold text-foreground mb-4 pt-4 border-t">Customer Information</h3>
        <div className="mb-4">
          <Label className="text-xs text-muted-foreground mb-1.5 block">Link to Lead (Optional)</Label>
          <Combobox
            options={leads.map(lead => ({
              value: lead.id,
              label: `${lead.customer_name} — ${lead.renovation_type || 'Lead'} (${lead.store_number || 'N/A'})`,
              data: lead,
            }))}
            value={selectedLead?.id || ''}
            onChange={(value) => {
              const lead = leads.find(l => l.id === value);
              handleLeadSelect(lead);
            }}
            placeholder="Search leads..."
            className="w-full"
          />
          {selectedLead && (
            <p className="text-xs text-muted-foreground mt-1.5 flex items-center gap-1">
              <ClipboardList className="w-3 h-3" />
              Linked to lead #{selectedLead.lead_number} — {selectedLead.renovation_type}
            </p>
          )}
        </div>

        <div className="mb-4">
          <Label className="text-xs text-muted-foreground mb-1.5 block">Link to Existing Material Order (Optional)</Label>
          <Combobox
            options={materialOrders.map(mo => ({
              value: mo.id,
              label: `${mo.order_number} — ${mo.customer_name}`,
              data: mo,
            }))}
            value={selectedRelatedPO?.id || ''}
            onChange={(value) => {
              const mo = materialOrders.find(m => m.id === value);
              handleRelatedPOSelect(mo || null);
            }}
            placeholder="Search material orders..."
            className="w-full"
          />
          {selectedRelatedPO && (
            <p className="text-xs text-muted-foreground mt-1.5 flex items-center gap-1">
              <Package className="w-3 h-3" />
              Linked to PO {selectedRelatedPO.order_number}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Customer Name {!selectedLead && !selectedRelatedPO && <span className="text-destructive">*</span>}</Label>
            <Input value={po.customer_name} onChange={e => setPO(p => ({ ...p, customer_name: e.target.value }))} placeholder="Customer name" />
          </div>
          {deliveryType === 'Delivery' && (
          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Address {!selectedLead && !selectedRelatedPO && <span className="text-destructive">*</span>}</Label>
            <Input value={po.customer_address} onChange={e => setPO(p => ({ ...p, customer_address: e.target.value }))} placeholder="Street address" />
          </div>
          )}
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
          {materials.map((m, idx) => <MaterialRow key={m._key} m={m} idx={idx} updateMaterial={updateMaterial} removeMaterial={removeMaterial} onPickHd={pickHdProduct} />)}
        </div>
        <div className="flex gap-2 mt-4">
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

      {/* Business Hours Warning */}
      {(!isBusinessHours || isWeekend) && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-sm">
          <Clock className="w-4 h-4 shrink-0" />
          <span>
            Purchase Orders can only be created during business hours <strong>(Monday–Friday, 8:00 AM–5:00 PM)</strong>.
            {isWeekend ? ' Today is a weekend.' : ` Current time is ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`}
          </span>
        </div>
      )}

      {/* Actions */}
      <div className="flex justify-end gap-3 pb-8">
        <Button variant="outline" onClick={() => navigate('/material-orders')}>Cancel</Button>
        <Button onClick={handleSave} disabled={saving || !isBusinessHours || isWeekend} title={(!isBusinessHours || isWeekend) ? 'PO creation is only allowed Monday–Friday, 8:00 AM–5:00 PM' : undefined} className="gap-2">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          {saving ? 'Creating...' : 'Create PO'}
        </Button>
      </div>

      <VendorFormDialog
        open={vendorDialogOpen}
        onClose={() => setVendorDialogOpen(false)}
        onSave={handleSaveVendor}
        isSaving={savingVendor}
      />
    </div>
  );
}