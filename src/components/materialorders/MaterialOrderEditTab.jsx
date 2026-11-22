import React, { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { fetchAllVendors } from '@/lib/vendorList';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Loader2, Save, CheckCircle2, PackageCheck, Plus, Trash2, ClipboardList, ShoppingCart } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/lib/AuthContext';
import { PO_BRANDS } from '@/lib/poBrands';
import HDOrderAttachments from '@/components/materialorders/HDOrderAttachments';

/**
 * "HD Quotes" tab for the Purchase Order page.
 * Two sub-tabs: Order Info (PO-level details) + HD Order Info
 * (Home Depot order numbers, dates, sub-orders & attachments).
 * All data lives on a MaterialOrder linked to the quote. No materials editing.
 */
export default function MaterialOrderEditTab({ quote }) {
  const { id: quoteId } = quote;
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { user } = useAuth();

  const [hdPo, setHdPo] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  // Find a MaterialOrder linked to this quote to hold HD Order Info.
  const { data: linkedPOs = [] } = useQuery({
    queryKey: ['poByQuote', quoteId],
    queryFn: () => base44.entities.MaterialOrder.filter({ quote_id: quoteId }),
  });

  const { data: storeCatalog = [] } = useQuery({
    queryKey: ['storeCatalog'],
    queryFn: () => base44.entities.StoreCatalog.list('store_number', 500),
  });

  const { data: vendors = [] } = useQuery({
    queryKey: ['vendors'],
    queryFn: fetchAllVendors,
  });

  useEffect(() => {
    if (linkedPOs.length > 0) {
      setHdPo(linkedPOs[0]);
    } else {
      setHdPo(null);
    }
  }, [linkedPOs]);

  // ── HD Order Info helpers ──
  const updateSubOrder = (section, idx, field, value) => {
    const key = section === 'finished' ? 'finished_sub_orders' : 'rough_sub_orders';
    const updated = [...(hdPo[key] || [])];
    updated[idx] = { ...updated[idx], [field]: value };
    setHdPo(p => ({ ...p, [key]: updated }));
  };

  const addSubOrder = async (section) => {
    const po = hdPo?.id ? hdPo : await ensureHdPo();
    const key = section === 'finished' ? 'finished_sub_orders' : 'rough_sub_orders';
    const next = [...(po[key] || []), { order_number: '', online_order: '', confirmed_date: '', notes: '' }];
    setHdPo({ ...po, [key]: next });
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
    setSaving(true);
    try {
      const hdFields = [
        'quotes_received_date', 'final_order_sent_date', 'order_confirmation_received_date',
        'finished_vendor_order_number', 'finished_online_order_number', 'finished_vendor_order_date', 'finished_vendor_order_details',
        'rough_vendor_order_number', 'rough_online_order_number', 'rough_vendor_order_date', 'rough_vendor_order_details',
        'finished_sub_orders', 'rough_sub_orders', 'hd_order_attachments', 'brand',
        'order_date', 'delivery_date', 'delivery_time', 'buzz_code', 'materials_arrived_date',
        'po_status', 'target_store_number', 'target_store_name', 'vendor_name', 'vendor_email', 'notes',
      ];
      const hasHdData = hdPo && hdFields.some(f => hdPo[f] != null && hdPo[f] !== '' && !(Array.isArray(hdPo[f]) && hdPo[f].length === 0));
      if (hasHdData) {
        const po = await ensureHdPo();
        const { id: poId, created_date, updated_date, created_by, order_number, ...poData } = hdPo;
        await base44.entities.MaterialOrder.update(po.id, poData);
      }

      queryClient.invalidateQueries({ queryKey: ['poByQuote', quoteId] });
      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      toast({ title: 'Changes saved', description: 'Order info updated.' });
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
                <Input
                  value={sub.online_order || ''}
                  onChange={e => updateSubOrder(section, idx, 'online_order', e.target.value)}
                  placeholder="Online order #"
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
      <Tabs defaultValue="order-info">
        <TabsList>
          <TabsTrigger value="order-info" className="gap-2">
            <ClipboardList className="w-4 h-4" /> Order Info
          </TabsTrigger>
          <TabsTrigger value="hd" className="gap-2">
            <ShoppingCart className="w-4 h-4" /> HD Order Info
          </TabsTrigger>
        </TabsList>

        {/* ── Tab: Order Info ── */}
        <TabsContent value="order-info" className="mt-4">
          <Card className="p-6">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">Order Details</h3>
                <span className="text-xs text-muted-foreground ml-1">— PO-level info for this order</span>
              </div>
              {savedBanner && (
                <div className="flex items-center gap-1.5 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5">
                  <CheckCircle2 className="w-4 h-4" /> Saved successfully
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">PO Number</Label>
                <Input value={hdPo?.order_number || ''} readOnly className="bg-muted/50 font-mono" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Order Date</Label>
                <Input type="date" value={hdPo?.order_date || ''} onChange={e => setHdPo(p => ({ ...p, order_date: e.target.value }))} />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Delivery Date</Label>
                <Input type="date" value={hdPo?.delivery_date || ''} onChange={e => setHdPo(p => ({ ...p, delivery_date: e.target.value }))} />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Delivery Time</Label>
                <Input value={hdPo?.delivery_time || ''} onChange={e => setHdPo(p => ({ ...p, delivery_time: e.target.value }))} placeholder="e.g. 9am–12pm" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Buzz Code</Label>
                <Input value={hdPo?.buzz_code || ''} onChange={e => setHdPo(p => ({ ...p, buzz_code: e.target.value }))} placeholder="Building access code" />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Materials Arrived Date</Label>
                <Input type="date" value={hdPo?.materials_arrived_date || ''} onChange={e => setHdPo(p => ({ ...p, materials_arrived_date: e.target.value }))} />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">PO Status</Label>
                <Select value={hdPo?.po_status || 'Pending'} onValueChange={val => setHdPo(p => ({ ...p, po_status: val }))}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select status..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Pending">🟡 Pending</SelectItem>
                    <SelectItem value="Ordered">🔵 Ordered</SelectItem>
                    <SelectItem value="Received">🟢 Received</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Target Store</Label>
                <Select
                  value={hdPo?.target_store_number || ''}
                  onValueChange={val => {
                    const store = storeCatalog.find(s => s.store_number === val);
                    setHdPo(p => ({ ...p, target_store_number: val, target_store_name: store?.store_name || '' }));
                  }}
                >
                  <SelectTrigger><SelectValue placeholder="Select store..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={null}>— None —</SelectItem>
                    {storeCatalog.map(s => (
                      <SelectItem key={s.store_number} value={s.store_number}>#{s.store_number} — {s.store_name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Vendor (existing)</Label>
                <Select
                  value={vendors.find(v => v.name === hdPo?.vendor_name)?.id || ''}
                  onValueChange={val => {
                    const v = vendors.find(vn => vn.id === val);
                    setHdPo(p => ({ ...p, vendor_name: v?.name || '', vendor_email: v?.email || '' }));
                  }}
                >
                  <SelectTrigger><SelectValue placeholder="Choose existing vendor..." /></SelectTrigger>
                  <SelectContent>
                    {vendors.map(v => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.name}{v.email ? ` — ${v.email}` : ''}{v.trade ? ` (${v.trade})` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Custom Vendor Name</Label>
                <Input
                  value={hdPo?.vendor_name || ''}
                  onChange={e => setHdPo(p => ({ ...p, vendor_name: e.target.value }))}
                  placeholder="Type a custom vendor name"
                />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Vendor Email</Label>
                <Input type="email" value={hdPo?.vendor_email || ''} onChange={e => setHdPo(p => ({ ...p, vendor_email: e.target.value }))} placeholder="vendor@example.com" />
              </div>
            </div>

            <div className="pt-4 border-t">
              <Label className="text-xs text-muted-foreground mb-1.5 block">Brand Logo on PO</Label>
              <div className="flex items-center gap-3">
                {Object.values(PO_BRANDS).map(br => (
                  <button key={br.id} type="button" onClick={() => setHdPo(p => ({ ...p, brand: br.id }))}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border transition-all ${(hdPo?.brand || 'TriCoast') === br.id ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/40'}`}>
                    <img src={br.logoUrl} alt={br.label} className="h-7 w-auto" />
                    <span className="text-xs font-medium">{br.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t mt-4">
              <Label className="text-xs text-muted-foreground mb-1.5 block">Notes</Label>
              <Textarea value={hdPo?.notes || ''} onChange={e => setHdPo(p => ({ ...p, notes: e.target.value }))} placeholder="Order-level notes..." rows={3} />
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
                <SubOrderList section="finished" accentClass="border-border/60 bg-muted/20" />
                <HDOrderAttachments
                  section="finished"
                  attachments={hdPo?.hd_order_attachments || []}
                  onAdd={(url, name) => attachToPO('finished', url, name)}
                  onRemove={removeAttachment}
                />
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
                <SubOrderList section="rough" accentClass="border-blue-200/60 bg-blue-50/20" />
                <HDOrderAttachments
                  section="rough"
                  attachments={hdPo?.hd_order_attachments || []}
                  onAdd={(url, name) => attachToPO('rough', url, name)}
                  onRemove={removeAttachment}
                />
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
    </div>
  );
}