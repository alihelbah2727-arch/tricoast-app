import React, { useState, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Plus, Trash2, Loader2, Save, CheckCircle2, PackageCheck, FileText, ShoppingCart } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/lib/AuthContext';
import { formatCurrency } from '@/lib/quoteUtils';
import ValidationErrorBanner from '@/components/ValidationErrorBanner';
import ETAChangeDialog from '@/components/materialorders/ETAChangeDialog';
import HDOrderAttachments from '@/components/materialorders/HDOrderAttachments';

/**
 * Inline "Edit Materials" tab for the Purchase Order page.
 * Edits the quote's MaterialLineItem records (finished + rough) directly,
 * and manages HD Order Info on a MaterialOrder linked to the quote.
 * Uses the same Materials / HD Order Info tabbed layout as MaterialOrderEdit.
 */
export default function MaterialOrderEditTab({ quote, materials: existingMaterials = [], storeCatalog = [] }) {
  const { id: quoteId } = quote;
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { user } = useAuth();

  const [materials, setMaterials] = useState([]);
  const [hdPo, setHdPo] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [validationErrors, setValidationErrors] = useState([]);
  const [etaChangeDialog, setEtaChangeDialog] = useState(null);

  // Find a MaterialOrder linked to this quote to hold HD Order Info.
  const { data: linkedPOs = [] } = useQuery({
    queryKey: ['poByQuote', quoteId],
    queryFn: () => base44.entities.MaterialOrder.filter({ quote_id: quoteId }),
  });

  useEffect(() => {
    setMaterials(existingMaterials.map(m => ({ ...m, _key: m.id })));
  }, [existingMaterials]);

  useEffect(() => {
    if (linkedPOs.length > 0) {
      setHdPo(linkedPOs[0]);
    } else {
      setHdPo(null);
    }
  }, [linkedPOs]);

  const totalAmount = useMemo(
    () => materials.reduce((sum, m) => sum + (m.total_allowance || 0), 0),
    [materials]
  );
  const finishedMats = materials.filter(m => m.material_type !== 'Rough');
  const roughMats = materials.filter(m => m.material_type === 'Rough');

  const addMaterial = (type = 'Finished') => {
    setMaterials([
      ...materials,
      {
        _key: Date.now() + Math.random(),
        material_type: type,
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
    if (field === 'eta') {
      const item = materials[idx];
      const oldEta = item.eta;
      if (oldEta && oldEta !== value && value) {
        setEtaChangeDialog({ idx, oldEta, newEta: value, materialName: item.material || 'this material' });
        return;
      }
    }
    const updated = [...materials];
    updated[idx] = { ...updated[idx], [field]: value };
    if (['quantity', 'material_allowance'].includes(field)) {
      const qty = updated[idx].quantity || 1;
      const allow = updated[idx].material_allowance || 0;
      updated[idx].total_allowance = allow * qty;
    }
    setMaterials(updated);
  };

  const confirmEtaChange = async ({ reason }) => {
    if (!etaChangeDialog) return;
    const { idx, newEta } = etaChangeDialog;
    const item = materials[idx];
    const updated = [...materials];
    updated[idx] = { ...updated[idx], eta: newEta, eta_change_reason: reason };
    setMaterials(updated);
    if (item.id) {
      await base44.entities.MaterialLineItem.update(item.id, { eta: newEta, eta_change_reason: reason });
      queryClient.invalidateQueries({ queryKey: ['materialLines', quoteId] });
    }
    setEtaChangeDialog(null);
  };

  const removeMaterial = (idx) => {
    setMaterials(materials.filter((_, i) => i !== idx));
  };

  // ── HD Order Info helpers ──
  const updateSubOrder = (section, idx, field, value) => {
    const key = section === 'finished' ? 'finished_sub_orders' : 'rough_sub_orders';
    const updated = [...(hdPo[key] || [])];
    updated[idx] = { ...updated[idx], [field]: value };
    setHdPo(p => ({ ...p, [key]: updated }));
  };

  const addSubOrder = (section) => {
    const key = section === 'finished' ? 'finished_sub_orders' : 'rough_sub_orders';
    setHdPo(p => ({ ...p, [key]: [...(p[key] || []), { order_number: '', confirmed_date: '', notes: '' }] }));
  };

  const removeSubOrder = (section, idx) => {
    const key = section === 'finished' ? 'finished_sub_orders' : 'rough_sub_orders';
    setHdPo(p => ({ ...p, [key]: (p[key] || []).filter((_, i) => i !== idx) }));
  };

  const ensureHdPo = async () => {
    if (hdPo?.id) return hdPo;
    const created = await base44.entities.MaterialOrder.create({
      order_number: `${quote.quote_number || quoteId}-PO`,
      quote_id: quoteId,
      lead_id: quote.lead_id || '',
      customer_name: quote.customer_name || '',
      customer_email: quote.customer_email || '',
      customer_phone: quote.customer_phone || '',
      customer_address: quote.customer_address || '',
      total_amount: 0,
    });
    setHdPo(created);
    queryClient.invalidateQueries({ queryKey: ['poByQuote', quoteId] });
    return created;
  };

  const attachToPO = async (section, url, name) => {
    const po = await ensureHdPo();
    const entry = {
      url,
      name,
      section,
      uploaded_by: user?.email || user?.full_name || '',
      uploaded_at: new Date().toISOString(),
    };
    const next = [...(po.hd_order_attachments || []), entry];
    setHdPo(p => ({ ...p, hd_order_attachments: next }));
    try {
      await base44.entities.MaterialOrder.update(po.id, { hd_order_attachments: next });
      queryClient.invalidateQueries({ queryKey: ['poByQuote', quoteId] });
      toast({ title: 'Attachment added', description: name });
    } catch (e) {
      toast({ title: 'Attachment save failed', description: e?.message, variant: 'destructive' });
    }
  };

  const removeAttachment = async (idx) => {
    if (!hdPo) return;
    const target = (hdPo.hd_order_attachments || [])[idx];
    if (!target) return;
    if (!window.confirm(`Remove attachment "${target.name || 'attachment'}"?`)) return;
    const next = (hdPo.hd_order_attachments || []).filter((_, i) => i !== idx);
    setHdPo(p => ({ ...p, hd_order_attachments: next }));
    await base44.entities.MaterialOrder.update(hdPo.id, { hd_order_attachments: next })
      .then(() => queryClient.invalidateQueries({ queryKey: ['poByQuote', quoteId] }))
      .catch(e => toast({ title: 'Remove failed', description: e?.message, variant: 'destructive' }));
  };

  const handleSave = async () => {
    const errors = [];
    if (!quote.customer_name) errors.push('Customer name is required on the quote');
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
      const originalsById = Object.fromEntries((existingMaterials || []).map(m => [m.id, m]));
      const keptIds = new Set(materials.filter(m => m.id).map(m => m.id));

      for (const m of materials) {
        const { _key, id: mid, created_date, updated_date, created_by, quote_id, ...mData } = m;
        const payload = { ...mData, quote_id: quoteId };
        if (mid) {
          await base44.entities.MaterialLineItem.update(mid, payload);
        } else {
          await base44.entities.MaterialLineItem.create(payload);
        }
      }
      for (const existing of existingMaterials) {
        if (!keptIds.has(existing.id)) {
          await base44.entities.MaterialLineItem.delete(existing.id);
        }
      }

      // Persist HD Order Info if any HD field is set
      const hdFields = [
        'quotes_received_date', 'final_order_sent_date', 'order_confirmation_received_date',
        'finished_vendor_order_number', 'finished_online_order_number', 'finished_vendor_order_date', 'finished_vendor_order_details',
        'rough_vendor_order_number', 'rough_online_order_number', 'rough_vendor_order_date', 'rough_vendor_order_details',
        'finished_sub_orders', 'rough_sub_orders', 'hd_order_attachments', 'brand',
      ];
      const hasHdData = hdPo && hdFields.some(f => hdPo[f] != null && hdPo[f] !== '' && !(Array.isArray(hdPo[f]) && hdPo[f].length === 0));
      if (hasHdData) {
        const po = await ensureHdPo();
        const { id: poId, created_date, updated_date, created_by, order_number, ...poData } = hdPo;
        await base44.entities.MaterialOrder.update(po.id, poData);
      }

      queryClient.invalidateQueries({ queryKey: ['materialLines', quoteId] });
      queryClient.invalidateQueries({ queryKey: ['poByQuote', quoteId] });
      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      toast({ title: 'Changes saved', description: 'Materials and order info updated.' });
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 4000);
    } catch (error) {
      console.error('Save failed:', error);
      toast({ title: 'Save failed', description: error?.message || 'Failed to save changes.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const SubOrderList = ({ section, accentClass }) => {
    const key = section === 'finished' ? 'finished_sub_orders' : 'rough_sub_orders';
    const subOrders = (hdPo?.[key] || []);
    return (
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <Label className="text-xs text-muted-foreground">Sub-Orders</Label>
          <button type="button" onClick={() => addSubOrder(section)} className="flex items-center gap-1 text-xs text-primary hover:text-primary/80">
            <Plus className="w-3.5 h-3.5" /> Add Sub-Order
          </button>
        </div>
        <div className="space-y-2">
          {subOrders.map((sub, idx) => (
            <div key={idx} className={`rounded-lg border p-2.5 space-y-2 ${accentClass}`}>
              <div className="flex gap-2 items-center">
                <Input
                  value={sub.order_number || ''}
                  onChange={e => updateSubOrder(section, idx, 'order_number', e.target.value)}
                  placeholder="Sub-order number"
                  className="h-8 text-sm flex-1"
                />
                <input
                  type="date"
                  value={sub.confirmed_date || ''}
                  onChange={e => updateSubOrder(section, idx, 'confirmed_date', e.target.value)}
                  title="Order confirmed date"
                  className="h-8 text-sm border border-input rounded-md px-2 bg-transparent flex-1"
                />
                <button type="button" onClick={() => removeSubOrder(section, idx)} className="text-destructive hover:text-destructive/80">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <Input
                value={sub.notes || ''}
                onChange={e => updateSubOrder(section, idx, 'notes', e.target.value)}
                placeholder="Notes (optional)"
                className="h-8 text-sm"
              />
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <ValidationErrorBanner errors={validationErrors} onDismiss={() => setValidationErrors([])} />

      <Tabs defaultValue="materials">
        <TabsList>
          <TabsTrigger value="materials" className="gap-2">
            <FileText className="w-4 h-4" /> Materials
          </TabsTrigger>
          <TabsTrigger value="hd" className="gap-2">
            <ShoppingCart className="w-4 h-4" /> HD Order Info
          </TabsTrigger>
        </TabsList>

        {/* ── Tab: Materials ── */}
        <TabsContent value="materials" className="space-y-6 mt-4">
          <Card className="p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-semibold text-foreground">Materials</h3>
                <p className="text-xs text-muted-foreground mt-0.5">Edit finished & rough line items for this quote</p>
              </div>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-muted border border-border/50 inline-block" /> Finished: {finishedMats.length}</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-blue-100 border border-blue-200 inline-block" /> Rough: {roughMats.length}</span>
              </div>
            </div>

            <div className="space-y-3">
              {materials.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-8">No materials yet. Add a finished or rough material below.</p>
              )}
              {materials.map((m, idx) => (
                <div key={m._key || m.id} className={`rounded-xl p-4 border ${m.material_type === 'Rough' ? 'bg-blue-50/40 border-blue-200' : 'bg-muted/30 border-border/50'}`}>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-8 gap-3">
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
                      <Input value={m.material} onChange={e => updateMaterial(idx, 'material', e.target.value)} placeholder="Material name" className="h-9 text-sm" />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">SKU</label>
                      <Input value={m.sku} onChange={e => updateMaterial(idx, 'sku', e.target.value)} placeholder="SKU" className="h-9 text-sm" />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">Store</label>
                      <Select value={m.store || ''} onValueChange={val => updateMaterial(idx, 'store', val)}>
                        <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Select store..." /></SelectTrigger>
                        <SelectContent>
                          {storeCatalog.map(s => (
                            <SelectItem key={s.store_number} value={s.store_number}>#{s.store_number} — {s.store_name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">Qty</label>
                      <div className="flex h-9 gap-1">
                        <Input
                          type="number"
                          min="1"
                          value={m.quantity}
                          onChange={e => updateMaterial(idx, 'quantity', parseInt(e.target.value) || 1)}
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
                      <Input type="number" min="0" step="0.01" value={m.unit_price} onChange={e => updateMaterial(idx, 'unit_price', e.target.value)} onBlur={e => updateMaterial(idx, 'unit_price', parseFloat(e.target.value) || 0)} className="h-9 text-sm" />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">Allowance</label>
                      <Input type="number" min="0" step="0.01" value={m.material_allowance} onChange={e => updateMaterial(idx, 'material_allowance', e.target.value)} onBlur={e => updateMaterial(idx, 'material_allowance', parseFloat(e.target.value) || 0)} className="h-9 text-sm" />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">Source</label>
                      <Select value={m.source || 'N/A'} onValueChange={v => updateMaterial(idx, 'source', v)}>
                        <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="N/A">N/A</SelectItem>
                          <SelectItem value="Stock">Stock</SelectItem>
                          <SelectItem value="Online">Online</SelectItem>
                        </SelectContent>
                      </Select>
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
                      <Input value={m.description} onChange={e => updateMaterial(idx, 'description', e.target.value)} placeholder="Description (optional)" className="h-9 text-sm" />
                    </div>
                    {m.source === 'Online' && (
                      <div>
                        <label className="text-xs text-muted-foreground mb-1 block">
                          ETA Date {m.eta && <span className="text-amber-600">(changing requires a reason)</span>}
                        </label>
                        <Input type="date" value={m.eta || ''} onChange={e => updateMaterial(idx, 'eta', e.target.value)} className="h-9 text-sm" />
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex gap-2 mt-4">
              <Button variant="outline" size="sm" onClick={() => addMaterial('Finished')} className="gap-2">
                <Plus className="w-4 h-4" /> Add Finished Material
              </Button>
              <Button variant="outline" size="sm" onClick={() => addMaterial('Rough')} className="gap-2 text-blue-700 border-blue-300 hover:bg-blue-50">
                <Plus className="w-4 h-4" /> Add Rough Material
              </Button>
            </div>

            <div className="flex justify-end mt-4 pt-4 border-t">
              <div className="text-sm">
                <span className="text-muted-foreground">Total Amount: </span>
                <span className="font-semibold text-lg">{formatCurrency(totalAmount)}</span>
              </div>
            </div>
          </Card>
        </TabsContent>

        {/* ── Tab: HD Order Info ── */}
        <TabsContent value="hd" className="mt-4">
          <Card className="p-6">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2">
                <PackageCheck className="w-4 h-4 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">Home Depot Order Info</h3>
                <span className="text-xs text-muted-foreground ml-1">— Record order details received from Home Depot</span>
              </div>
              {savedBanner && (
                <div className="flex items-center gap-1.5 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5">
                  <CheckCircle2 className="w-4 h-4" /> Saved successfully
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6 pb-6 border-b">
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Quotes Received Date</Label>
                <Input type="date" value={hdPo?.quotes_received_date || ''} onChange={e => setHdPo(p => ({ ...p, quotes_received_date: e.target.value }))} />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Final Order Sent Date</Label>
                <Input type="date" value={hdPo?.final_order_sent_date || ''} onChange={e => setHdPo(p => ({ ...p, final_order_sent_date: e.target.value }))} />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Order Confirmation Received</Label>
                <Input type="date" value={hdPo?.order_confirmation_received_date || ''} onChange={e => setHdPo(p => ({ ...p, order_confirmation_received_date: e.target.value }))} />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Finished */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 pb-2 border-b">
                  <span className="w-2.5 h-2.5 rounded-sm bg-muted border border-border inline-block" />
                  <h4 className="text-xs font-semibold text-foreground uppercase tracking-wide">Finished Materials Order</h4>
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">HD Order Number</Label>
                  <Input value={hdPo?.finished_vendor_order_number || ''} onChange={e => setHdPo(p => ({ ...p, finished_vendor_order_number: e.target.value }))} placeholder="e.g. HD-123456789" />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">HD Online Order</Label>
                  <Input value={hdPo?.finished_online_order_number || ''} onChange={e => setHdPo(p => ({ ...p, finished_online_order_number: e.target.value }))} placeholder="e.g. W123456789" />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Order Confirmed Date</Label>
                  <Input type="date" value={hdPo?.finished_vendor_order_date || ''} onChange={e => setHdPo(p => ({ ...p, finished_vendor_order_date: e.target.value }))} />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Order Details / Notes</Label>
                  <Textarea value={hdPo?.finished_vendor_order_details || ''} onChange={e => setHdPo(p => ({ ...p, finished_vendor_order_details: e.target.value }))} placeholder="Paste or type any details from Home Depot..." rows={3} />
                </div>
                {hdPo && <SubOrderList section="finished" accentClass="border-border/60 bg-muted/20" />}
                {hdPo && (
                  <HDOrderAttachments
                    section="finished"
                    attachments={hdPo.hd_order_attachments || []}
                    onAdd={(url, name) => attachToPO('finished', url, name)}
                    onRemove={removeAttachment}
                  />
                )}
              </div>

              {/* Rough */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 pb-2 border-b">
                  <span className="w-2.5 h-2.5 rounded-sm bg-blue-100 border border-blue-300 inline-block" />
                  <h4 className="text-xs font-semibold text-foreground uppercase tracking-wide">Rough Materials Order</h4>
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">HD Order Number</Label>
                  <Input value={hdPo?.rough_vendor_order_number || ''} onChange={e => setHdPo(p => ({ ...p, rough_vendor_order_number: e.target.value }))} placeholder="e.g. HD-987654321" />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">HD Online Order</Label>
                  <Input value={hdPo?.rough_online_order_number || ''} onChange={e => setHdPo(p => ({ ...p, rough_online_order_number: e.target.value }))} placeholder="e.g. W123456789" />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Order Confirmed Date</Label>
                  <Input type="date" value={hdPo?.rough_vendor_order_date || ''} onChange={e => setHdPo(p => ({ ...p, rough_vendor_order_date: e.target.value }))} />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Order Details / Notes</Label>
                  <Textarea value={hdPo?.rough_vendor_order_details || ''} onChange={e => setHdPo(p => ({ ...p, rough_vendor_order_details: e.target.value }))} placeholder="Paste or type any details from Home Depot..." rows={3} />
                </div>
                {hdPo && <SubOrderList section="rough" accentClass="border-blue-200/60 bg-blue-50/20" />}
                {hdPo && (
                  <HDOrderAttachments
                    section="rough"
                    attachments={hdPo.hd_order_attachments || []}
                    onAdd={(url, name) => attachToPO('rough', url, name)}
                    onRemove={removeAttachment}
                  />
                )}
              </div>
            </div>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Footer actions */}
      <div className="flex justify-end gap-3 pb-8">
        <Button onClick={handleSave} disabled={saving} className="gap-2">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          {saving ? 'Saving...' : 'Save Changes'}
        </Button>
      </div>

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