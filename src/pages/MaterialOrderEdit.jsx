import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { fetchAllVendors } from '@/lib/vendorList';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Link } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2, Loader2, Save, PackageCheck, ClipboardList, FileText, ExternalLink, PlusCircle, ShoppingCart, CheckCircle2, AlertTriangle, Send } from 'lucide-react';
import { Combobox } from '@/components/ui/combobox';
import { useToast } from '@/components/ui/use-toast';
import { toast as sonnerToast } from 'sonner';
import { formatCurrency } from '@/lib/quoteUtils';
import ValidationErrorBanner from '@/components/ValidationErrorBanner';
import ETAChangeDialog from '@/components/materialorders/ETAChangeDialog';
import POApprovalBanner from '@/components/materialorders/POApprovalBanner';
import HdMaterialNameField from '@/components/materials/HdMaterialNameField';
import { withHdProduct } from '@/lib/applyHdProductToRow';
import MaterialsNotReceivedDialog from '@/components/materialorders/MaterialsNotReceivedDialog';
import POAuditLogPanel from '@/components/materialorders/POAuditLog';
import HDOrderAttachments from '@/components/materialorders/HDOrderAttachments';
import SendPODialog from '@/components/materialorders/SendPODialog';
import { useAuth } from '@/lib/AuthContext';
import { PO_BRANDS } from '@/lib/poBrands';
import { buildPOHtml, resolvePOVendor } from '@/lib/buildPOHtml';

export default function MaterialOrderEdit({ id: propId, onExit }) {
  const params = useParams();
  const id = propId || params.id;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { user } = useAuth();

  const logAuditEntry = async (action, description, changes = null, metadata = null) => {
    try {
      await base44.entities.POAuditLog.create({
        po_id: id,
        order_number: po?.order_number,
        actor_email: user?.email || '',
        actor_name: user?.full_name || user?.email || '',
        action,
        description,
        ...(changes ? { changes: JSON.stringify(changes) } : {}),
        ...(metadata ? { metadata: JSON.stringify(metadata) } : {}),
      });
      queryClient.invalidateQueries({ queryKey: ['poAuditLog', id] });
    } catch (e) {
      console.error('Audit log failed:', e);
    }
  };
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [validationErrors, setValidationErrors] = useState([]);
  const [etaChangeDialog, setEtaChangeDialog] = useState(null);
  const [showNotReceivedDialog, setShowNotReceivedDialog] = useState(false);
  const [sendDialogOpen, setSendDialogOpen] = useState(false);
  const [sendingPO, setSendingPO] = useState(false);

  const [po, setPO] = useState(null);
  const [materials, setMaterials] = useState([]);

  const { data: existingPO = [], isFetched: poFetched } = useQuery({
    queryKey: ['materialOrder', id],
    queryFn: () => base44.entities.MaterialOrder.filter({ id }),
  });

  const { data: existingMaterials = [] } = useQuery({
    queryKey: ['poMaterials', id],
    queryFn: () => base44.entities.MaterialLineItem.filter({ material_order_id: id }),
  });

  const { data: storeCatalog = [] } = useQuery({
    queryKey: ['storeCatalog'],
    queryFn: () => base44.entities.StoreCatalog.list('store_number', 500),
  });

  const { data: quotes = [] } = useQuery({
    queryKey: ['quotesForPO'],
    queryFn: () => base44.entities.Quote.list('-created_date', 500),
  });

  const { data: leads = [] } = useQuery({
    queryKey: ['leads'],
    queryFn: () => base44.entities.Lead.list('-created_date', 200),
  });

  const { data: allMaterialOrders = [] } = useQuery({
    queryKey: ['materialOrdersList'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 2000),
  });

  const { data: vendors = [] } = useQuery({
    queryKey: ['vendors'],
    queryFn: fetchAllVendors,
  });

  useEffect(() => {
    if (existingPO.length > 0) {
      setPO(existingPO[0]);
    }
  }, [existingPO]);

  useEffect(() => {
    if (existingMaterials.length > 0) {
      setMaterials(existingMaterials.map(m => ({ ...m, _key: m.id })));
    }
  }, [existingMaterials]);

  // Auto-populate the PO delivery date from the linked quote's customer delivery date
  // (set by scheduling) when this PO doesn't already have one.
  useEffect(() => {
    if (!po || !po.quote_id || po.delivery_date) return;
    const linkedQuote = quotes.find(q => q.id === po.quote_id);
    if (linkedQuote?.customer_delivery_date) {
      setPO(p => ({ ...p, delivery_date: linkedQuote.customer_delivery_date }));
    }
  }, [po?.id, po?.quote_id, po?.delivery_date, quotes]);

  const updateMutation = useMutation({
    mutationFn: (data) => base44.entities.MaterialOrder.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      queryClient.invalidateQueries({ queryKey: ['materialOrder', id] });
    },
  });

  const handleSave = async () => {
    const errors = [];
    if (!po.customer_name) errors.push('Customer name is required');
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

      // Compute field-level diffs against the persisted snapshot
      const original = existingPO[0] || {};
      const TRACKED_FIELDS = ['brand', 'po_status', 'customer_name', 'customer_email', 'customer_phone',
        'customer_address', 'delivery_date', 'delivery_time', 'buzz_code', 'notes',
        'total_amount', 'target_store_number', 'materials_arrived_date',
        'vendor_name', 'vendor_email'];
      const fieldChanges = {};
      for (const field of TRACKED_FIELDS) {
        const oldVal = original[field] ?? '';
        const newVal = (field === 'total_amount' ? totalAmount : poData[field]) ?? '';
        if (String(oldVal) !== String(newVal)) {
          fieldChanges[field] = { old: oldVal, new: newVal };
        }
      }

      delete poData.id;
      delete poData.created_date;
      delete poData.updated_date;
      delete poData.created_by;

      await updateMutation.mutateAsync(poData);

      // Detect material changes
      const prevCount = existingMaterials.length;
      const newCount = materials.length;
      const originalsById = Object.fromEntries((existingMaterials || []).map(m => [m.id, m]));
      const keptIds = new Set(materials.filter(m => m.id).map(m => m.id));

      // Update kept materials in place (preserving their ids) so field-level
      // changes — incl. SKU / unit_price — fire `update` events and surface as
      // edits in the Material Edits tab, instead of churning delete+create
      // pairs. Individual update() calls (not bulkUpdate) so the per-record
      // entity trigger that logs the change fires for each line.
      for (const m of materials) {
        const { _key, id: mid, created_date, updated_date, created_by, ...mData } = m;
        if (mid) {
          await base44.entities.MaterialLineItem.update(mid, { ...mData, material_order_id: id });
        } else {
          await base44.entities.MaterialLineItem.create({ ...mData, material_order_id: id });
        }
      }

      // Delete only the materials that were actually removed from the list.
      for (const existing of existingMaterials) {
        if (!keptIds.has(existing.id)) {
          await base44.entities.MaterialLineItem.delete(existing.id);
        }
      }

      // Write audit entries
      const hasFieldChanges = Object.keys(fieldChanges).length > 0;
      if (hasFieldChanges) {
        const changedFieldNames = Object.keys(fieldChanges).join(', ');
        await logAuditEntry('updated', `PO updated — fields changed: ${changedFieldNames}`, fieldChanges);
      }

      // Detect per-line price changes vs the persisted snapshot
      const PRICE_FIELDS = ['unit_price', 'material_allowance', 'total_allowance', 'quantity', 'retail', 'price_per_unit_sold'];
      const priceChanges = [];
      for (const m of materials) {
        if (!m.id) continue;
        const orig = originalsById[m.id];
        if (!orig) continue;
        for (const f of PRICE_FIELDS) {
          const ov = orig[f] ?? 0;
          const nv = m[f] ?? 0;
          if (Number(ov) !== Number(nv)) {
            priceChanges.push({ material: m.material || m.description || '(unnamed)', field: f, old: ov, new: nv });
          }
        }
      }
      if (priceChanges.length > 0) {
        await logAuditEntry('materials_updated', `Prices changed on ${priceChanges.length} item${priceChanges.length !== 1 ? 's' : ''}`, priceChanges);
      }

      if (newCount > prevCount) {
        await logAuditEntry('materials_added',
          `Materials added (${newCount - prevCount} new item${(newCount - prevCount) !== 1 ? 's' : ''})`,
          null,
          { prev_count: prevCount, new_count: newCount }
        );
      } else if (newCount < prevCount) {
        await logAuditEntry('materials_removed',
          `Materials removed (${prevCount - newCount} item${(prevCount - newCount) !== 1 ? 's' : ''})`,
          null,
          { prev_count: prevCount, new_count: newCount }
        );
      } else if (newCount > 0 && priceChanges.length === 0 && !hasFieldChanges) {
        await logAuditEntry('materials_updated',
          `Materials updated (${newCount} item${newCount !== 1 ? 's' : ''})`,
          null,
          { prev_count: prevCount, new_count: newCount }
        );
      }
      if (!hasFieldChanges && newCount === 0 && prevCount === 0) {
        await logAuditEntry('updated', 'PO saved (no field changes detected)');
      }

      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      queryClient.invalidateQueries({ queryKey: ['materialOrder', id] });
      queryClient.invalidateQueries({ queryKey: ['allMaterials'] });
      queryClient.invalidateQueries({ queryKey: ['poMaterials', id] });
      queryClient.invalidateQueries({ queryKey: ['scheduling-online-material-line-items'] });
      queryClient.invalidateQueries({ queryKey: ['scheduling-material-line-items'] });
      // Standalone POs feed their own list view (totals + generated PO HTML) from a
      // separate query key — invalidate it so edits here surface there without a
      // manual refresh.
      queryClient.invalidateQueries({ queryKey: ['standalonePOLineItems'] });
      toast({ title: 'Changes saved', description: 'Purchase order updated successfully.', variant: 'default' });
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 4000);
    } catch (error) {
      console.error('Save failed:', error, JSON.stringify(error?.response || error?.message || error));
      toast({ title: 'Save failed', description: error?.message || 'Failed to update purchase order.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const addMaterial = (type = 'Finished') => {
    setMaterials([
      ...materials,
      {
        _key: Date.now(),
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

    if (['quantity', 'unit_price', 'material_allowance'].includes(field)) {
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
      await base44.entities.MaterialLineItem.update(item.id, { eta: newEta, eta_change_reason: reason, reason });
      queryClient.invalidateQueries({ queryKey: ['scheduling-online-material-line-items'] });
      queryClient.invalidateQueries({ queryKey: ['scheduling-material-line-items'] });
    }
    setEtaChangeDialog(null);
  };

  const removeMaterial = (idx) => {
    setMaterials(materials.filter((_, i) => i !== idx));
  };

  const updateSubOrder = (section, idx, field, value) => {
    const key = section === 'finished' ? 'finished_sub_orders' : 'rough_sub_orders';
    const updated = [...(po[key] || [])];
    updated[idx] = { ...updated[idx], [field]: value };
    setPO(p => ({ ...p, [key]: updated }));
  };

  const addSubOrder = (section) => {
    const key = section === 'finished' ? 'finished_sub_orders' : 'rough_sub_orders';
    setPO(p => ({ ...p, [key]: [...(p[key] || []), { order_number: '', confirmed_date: '', notes: '' }] }));
  };

  const removeSubOrder = (section, idx) => {
    const key = section === 'finished' ? 'finished_sub_orders' : 'rough_sub_orders';
    setPO(p => ({ ...p, [key]: (p[key] || []).filter((_, i) => i !== idx) }));
  };

  // Home Depot order attachments (HD Order Info tab) — persisted on upload.
  const attachToPO = async (section, url, name) => {
    const entry = {
      url,
      name,
      section,
      uploaded_by: user?.email || user?.full_name || '',
      uploaded_at: new Date().toISOString(),
    };
    const next = [...(po.hd_order_attachments || []), entry];
    setPO(p => ({ ...p, hd_order_attachments: next }));
    try {
      await base44.entities.MaterialOrder.update(id, { hd_order_attachments: next });
      await logAuditEntry('updated', `Uploaded HD order attachment to ${section} section — "${name}"`);
      queryClient.invalidateQueries({ queryKey: ['materialOrder', id] });
      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      toast({ title: 'Attachment added', description: name, variant: 'default' });
    } catch (e) {
      setPO(p => ({ ...p, hd_order_attachments: (po.hd_order_attachments || []) })); // revert optimistic write on failure
      toast({ title: 'Attachment save failed', description: e?.message || 'Please click Save to persist attachments.', variant: 'destructive' });
    }
  };

  const removeAttachment = async (idx) => {
    const target = (po.hd_order_attachments || [])[idx];
    if (!target) return;
    if (!window.confirm(`Remove attachment "${target.name || 'attachment'}"?`)) return;
    const next = (po.hd_order_attachments || []).filter((_, i) => i !== idx);
    setPO(p => ({ ...p, hd_order_attachments: next }));
    await base44.entities.MaterialOrder.update(id, { hd_order_attachments: next })
      .then(() => logAuditEntry('updated', `Removed HD order attachment — "${target.name || 'attachment'}"`))
      .then(() => queryClient.invalidateQueries({ queryKey: ['materialOrder', id] }))
      .then(() => queryClient.invalidateQueries({ queryKey: ['materialOrders'] }))
      .catch(e => toast({ title: 'Remove failed', description: e?.message || 'Failed to remove attachment.', variant: 'destructive' }));
  };

  const updatePOApproval = async (updatedFields) => {
    setPO(p => ({ ...p, ...updatedFields }));
    // Log approval workflow transitions
    if (updatedFields.approval_status) {
      const actionMap = {
        pending_approval: 'approval_requested',
        approved: 'approved',
        rejected: 'rejected',
        not_required: 'updated',
      };
      const descMap = {
        pending_approval: 'Approval requested',
        approved: `PO approved${updatedFields.approval_notes ? ` — "${updatedFields.approval_notes}"` : ''}`,
        rejected: `PO rejected${updatedFields.approval_notes ? ` — "${updatedFields.approval_notes}"` : ''}`,
        not_required: 'Approval requirement removed',
      };
      const action = actionMap[updatedFields.approval_status] || 'updated';
      const description = descMap[updatedFields.approval_status] || 'Approval status updated';
      await logAuditEntry(action, description, null,
        updatedFields.approval_notes ? { notes: updatedFields.approval_notes } : null
      );
    }
  };

  if (!po) {
    if (poFetched) {
      return (
        <div className="flex flex-col items-center justify-center gap-2 py-20 text-center">
          <AlertTriangle className="w-8 h-8 text-amber-500" />
          <p className="text-sm font-semibold">Purchase order not available</p>
          <p className="text-xs text-muted-foreground max-w-sm">
            This PO may have been deleted, or you no longer have access to it.
          </p>
          {onExit && (
            <Button variant="outline" size="sm" className="mt-2" onClick={onExit}>Close</Button>
          )}
        </div>
      );
    }
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  const totalAmount = materials.reduce((sum, m) => sum + (m.total_allowance || 0), 0);
  const finishedMats = materials.filter(m => m.material_type !== 'Rough');
  const roughMats = materials.filter(m => m.material_type === 'Rough');

  // Vendor lookup map (by id and name) for the send-PO vendor resolver.
  const vendorMap = {};
  vendors.forEach(v => { vendorMap[v.id] = v; if (v.name) vendorMap[v.name] = v; });

  // Send PO to vendor — reuses the same sendPOEmail backend flow + branded PO
  // HTML builder as the Material Orders / Standalone POs tabs so the vendor
  // receives an identical document and email regardless of where it's sent.
  const sendPOEmail = async (toEmail, ccEmails, message, selectedStore, selectedVendor, customerAddress, brand) => {
    setSendDialogOpen(false);
    setSendingPO(true);
    try {
      const effectiveVendor = resolvePOVendor(po, materials, selectedVendor, vendorMap);
      const storeLabel = selectedStore ? ` — Store #${selectedStore.store_number} ${selectedStore.store_name}` : '';
      const messageBlock = message ? `<p style="background:#f8f9fa;border-left:3px solid #F26522;padding:10px 14px;margin:16px 0;font-style:italic;color:#444">${message}</p>` : '';
      const storeBlock = selectedStore ? `<p><strong>Store:</strong> #${selectedStore.store_number} — ${selectedStore.store_name}${selectedStore.district ? ` (${selectedStore.district})` : ''}</p>` : '';
      const vendorBlock = effectiveVendor ? `<p><strong>Vendor:</strong> ${effectiveVendor.name}${effectiveVendor.contact_person ? ` — ${effectiveVendor.contact_person}` : ''}${effectiveVendor.phone ? ` &middot; ${effectiveVendor.phone}` : ''}${effectiveVendor.email ? ` &middot; ${effectiveVendor.email}` : ''}</p>` : '';
      const brandLabel = (brand || po.brand) === 'Cerastone' ? 'Cera Stone' : 'Tri Coast Renovations';
      const body = `<p>Please find the attached Purchase Order <strong>${po.order_number}</strong> for <strong>${po.customer_name}</strong>.</p>${vendorBlock}${storeBlock}${messageBlock}<p>Best regards,<br/>${brandLabel}<br/>+1 (888) 510-7366</p>`;
      const effectiveStoreNumber = selectedStore?.store_number || po.target_store_number;
      const poHtml = buildPOHtml(
        { quote_number: po.order_number, customer_name: po.customer_name, customer_address: customerAddress != null ? customerAddress : po.customer_address, order_date: po.order_date, store_number: effectiveStoreNumber },
        materials,
        selectedStore,
        effectiveVendor,
        brand || po.brand || 'TriCoast'
      );
      const recipients = [toEmail, ...ccEmails].filter(Boolean);
      // Persist the selected/resolved vendor on the PO so its name shows on the
      // record — done BEFORE sending so a send failure won't lose it.
      if (effectiveVendor) {
        try {
          await base44.entities.MaterialOrder.update(id, { vendor_name: effectiveVendor.name, vendor_email: effectiveVendor.email || '' });
          queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
          queryClient.invalidateQueries({ queryKey: ['materialOrder', id] });
        } catch { /* non-fatal */ }
      }
      // The PO waits out its undo window: the backend stamps the lines and the order
      // as sent when the email genuinely leaves, so an undo leaves them untouched.
      const res = await base44.functions.invoke('sendPOEmail', {
        to: recipients,
        subject: `Purchase Order ${po.order_number} — ${po.customer_name}${storeLabel} from ${brandLabel}`,
        body,
        po_html: poHtml,
        po_filename: `${po.order_number}.pdf`,
        quote_number: po.order_number,
        customer_name: po.customer_name,
        brand: brand || po.brand || 'TriCoast',
        post_send: {
          material_ids: materials.map(m => m.id).filter(Boolean),
          order_ids: id ? [id] : [],
          recipient: recipients.join(', '),
        },
      });
      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      queryClient.invalidateQueries({ queryKey: ['materialOrder', id] });
      queryClient.invalidateQueries({ queryKey: ['poMaterials', id] });
      const queued = !!res?.data?.queued;
      await logAuditEntry('sent', queued
        ? `PO queued to ${recipients.join(', ')} — undo window open`
        : `PO sent to ${recipients.join(', ')}`, null, { to: recipients });
      sonnerToast.success(queued
        ? `PO queued for ${recipients.join(', ')} — ${res.data.delay_seconds ?? 45}s to undo`
        : `PO sent to ${recipients.join(', ')}`);
    } catch (err) {
      sonnerToast.error('Failed to send PO: ' + (err?.message || err));
    } finally {
      setSendingPO(false);
    }
  };

  // POs under the same job: same order_number (quote link) or same customer.
  const jobSiblingPOs = allMaterialOrders.filter(mo =>
    mo.id !== id &&
    (mo.order_number === po.order_number ||
      (mo.customer_name || '').trim().toLowerCase() === (po.customer_name || '').trim().toLowerCase())
  );
  const parentPO = allMaterialOrders.find(mo => mo.id === po.parent_material_order_id);
  const childPOs = allMaterialOrders.filter(mo => mo.parent_material_order_id === id);

  const unlinkChild = async (childId) => {
    try {
      await base44.entities.MaterialOrder.update(childId, { parent_material_order_id: '' });
      await logAuditEntry('unlink_child_po', `Unlinked child PO from ${po.order_number}`);
      queryClient.invalidateQueries({ queryKey: ['materialOrdersList'] });
      toast({ title: 'Child PO unlinked' });
    } catch (e) {
      toast({ title: 'Failed to unlink child', variant: 'destructive' });
    }
  };

  // A standalone PO has no linked quote — these always require approval
  const isStandalonePO = !po.quote_id && !quotes.some(q => q.quote_number === po.order_number);

  const SubOrderList = ({ section, accentClass }) => {
    const key = section === 'finished' ? 'finished_sub_orders' : 'rough_sub_orders';
    const subOrders = po[key] || [];
    return (
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <Label className="text-xs text-muted-foreground">Sub-Orders</Label>
          <button type="button" onClick={() => addSubOrder(section)} className="flex items-center gap-1 text-xs text-primary hover:text-primary/80">
            <PlusCircle className="w-3.5 h-3.5" /> Add Sub-Order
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
      <div className="flex items-center gap-3 mb-2">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2 flex-wrap">
            Edit Purchase Order
            {parentPO && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-xs font-medium text-blue-700">
                Child of {parentPO.order_number}
              </span>
            )}
            {childPOs.length > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700">
                Main PO · {childPOs.length} child{childPOs.length !== 1 ? 'ren' : ''}
              </span>
            )}
          </h1>
          <p className="text-sm text-muted-foreground">{po.order_number}</p>
        </div>
      </div>

      <ValidationErrorBanner errors={validationErrors} onDismiss={() => setValidationErrors([])} />

      <POApprovalBanner po={po} totalAmount={totalAmount} onUpdate={updatePOApproval} alwaysRequire={isStandalonePO} />

      <Tabs defaultValue="details">
        <TabsList>
          <TabsTrigger value="details" className="gap-2">
            <ClipboardList className="w-4 h-4" /> Order Details
          </TabsTrigger>
          <TabsTrigger value="materials" className="gap-2">
            <FileText className="w-4 h-4" /> Materials
          </TabsTrigger>
          <TabsTrigger value="hd" className="gap-2">
            <ShoppingCart className="w-4 h-4" /> HD Order Info
          </TabsTrigger>
        </TabsList>

        {/* ── Tab: Order Details ── */}
        <TabsContent value="details" className="space-y-6 mt-4">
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
                <Label className="text-xs text-muted-foreground mb-1.5 block">Materials Arrived Date</Label>
                <Input type="date" value={po.materials_arrived_date || ''} onChange={e => setPO(p => ({ ...p, materials_arrived_date: e.target.value }))} />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">PO Status</Label>
                <Select value={po.po_status || 'Pending'} onValueChange={val => setPO(p => ({ ...p, po_status: val }))}>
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
                <Select value={po.target_store_number || ''} onValueChange={val => {
                  const store = storeCatalog.find(s => s.store_number === val);
                  setPO(p => ({ ...p, target_store_number: val, target_store_name: store?.store_name || '' }));
                }}>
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
                  value={vendors.find(v => v.name === po.vendor_name)?.id || ''}
                  onValueChange={val => {
                    const v = vendors.find(vn => vn.id === val);
                    setPO(p => ({ ...p, vendor_name: v?.name || '', vendor_email: v?.email || '' }));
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
                  value={po.vendor_name || ''}
                  onChange={e => setPO(p => ({ ...p, vendor_name: e.target.value }))}
                  placeholder="Type a custom vendor name"
                />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Vendor Email</Label>
                <Input type="email" value={po.vendor_email || ''} onChange={e => setPO(p => ({ ...p, vendor_email: e.target.value }))} placeholder="vendor@example.com" />
              </div>
            </div>

            <div className="pt-4 border-t">
              <Label className="text-xs text-muted-foreground mb-1.5 block">Brand Logo on PO</Label>
              <div className="flex items-center gap-3">
                {Object.values(PO_BRANDS).map(br => (
                  <button key={br.id} type="button" onClick={() => setPO(p => ({ ...p, brand: br.id }))}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border transition-all ${(po.brand || 'TriCoast') === br.id ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/40'}`}>
                    <img src={br.logoUrl} alt={br.label} className="h-7 w-auto"/>
                    <span className="text-xs font-medium">{br.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <h3 className="text-sm font-semibold text-foreground mb-4 pt-4 border-t">Linked Records</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Linked Lead</Label>
                <div className="flex gap-2 items-center">
                  <div className="flex-1">
                    <Combobox
                      options={leads.map(l => ({ value: l.id, label: `${l.customer_name} — ${l.renovation_type || 'Lead'} (#${l.lead_number || l.store_number || '?'})`, data: l }))}
                      value={po.lead_id || ''}
                      onChange={(value) => {
                        const lead = leads.find(l => l.id === value);
                        setPO(p => ({ ...p, lead_id: lead ? lead.id : '' }));
                      }}
                      placeholder="Search leads..."
                      className="w-full"
                    />
                  </div>
                  {po.lead_id && <Link to="/leads" className="text-primary hover:text-primary/80"><ExternalLink className="w-4 h-4" /></Link>}
                </div>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Linked Quote</Label>
                <div className="flex gap-2 items-center">
                  <div className="flex-1">
                    <Combobox
                      options={quotes.map(q => ({ value: q.id, label: `${q.quote_number || q.id.slice(-6)} — ${q.customer_name}`, data: q }))}
                      value={po.quote_id || ''}
                      onChange={(value) => setPO(p => ({ ...p, quote_id: value || '' }))}
                      placeholder="Search quotes..."
                      className="w-full"
                    />
                  </div>
                  {po.quote_id && <Link to={`/quote/${po.quote_id}`} className="text-primary hover:text-primary/80"><ExternalLink className="w-4 h-4" /></Link>}
                </div>
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Parent PO (Main PO)</Label>
                <div className="flex gap-2 items-center">
                  <div className="flex-1">
                    <Combobox
                      options={jobSiblingPOs.map(mo => ({ value: mo.id, label: `${mo.order_number} — ${mo.customer_name}${mo.vendor_name ? ` · ${mo.vendor_name}` : ''}`, data: mo }))}
                      value={po.parent_material_order_id || ''}
                      onChange={(value) => setPO(p => ({ ...p, parent_material_order_id: value || '' }))}
                      placeholder={jobSiblingPOs.length ? 'Select Main PO for this job…' : 'No other POs on this job'}
                      className="w-full"
                    />
                  </div>
                  {po.parent_material_order_id && <Link to={`/material-order-edit/${po.parent_material_order_id}`} className="text-primary hover:text-primary/80"><ExternalLink className="w-4 h-4" /></Link>}
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">Links this PO as a child of the Main PO for the same job (same order # or customer).</p>
              </div>
            </div>

            {/* Child POs under this Main PO */}
            {childPOs.length > 0 && (
              <div className="pt-4 border-t">
                <h3 className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
                  Child POs under this Main PO
                  <span className="text-xs font-normal text-muted-foreground">({childPOs.length})</span>
                </h3>
                <div className="space-y-2">
                  {childPOs.map(c => (
                    <div key={c.id} className="flex items-center justify-between rounded-lg border px-3 py-2 bg-muted/20">
                      <div className="min-w-0">
                        <Link to={`/material-order-edit/${c.id}`} className="text-sm font-mono font-medium text-primary hover:underline">
                          {c.order_number}
                        </Link>
                        <span className="text-sm text-muted-foreground ml-2 truncate">{c.customer_name}</span>
                        {c.vendor_name && <span className="text-xs text-muted-foreground ml-2 hidden sm:inline">· {c.vendor_name}</span>}
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-sm font-semibold">{formatCurrency(c.total_amount || 0)}</span>
                        <button
                          type="button"
                          onClick={() => unlinkChild(c.id)}
                          className="text-xs text-destructive hover:text-destructive/80"
                          title="Unlink child"
                        >
                          Unlink
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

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
        </TabsContent>

        {/* ── Tab: Materials ── */}
        <TabsContent value="materials" className="space-y-6 mt-4">
          <Card className="p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-foreground">Materials</h3>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-muted border border-border/50 inline-block" /> Finished: {finishedMats.length}</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-blue-100 border border-blue-200 inline-block" /> Rough: {roughMats.length}</span>
              </div>
            </div>
            <div className="space-y-3">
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
                      <HdMaterialNameField
                        value={m.material}
                        onChange={v => updateMaterial(idx, 'material', v)}
                        onPick={p => setMaterials(prev => prev.map((row, i) => (i === idx ? withHdProduct(row, p) : row)))}
                        className="h-9 text-sm"
                      />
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
          </Card>

          <Card className="p-6">
            <div className="flex justify-end">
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
                <div className="flex items-center gap-1.5 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5 animate-in fade-in slide-in-from-right-2 duration-300">
                  <CheckCircle2 className="w-4 h-4" />
                  Saved successfully
                </div>
              )}
            </div>

            {/* Purchasing Milestone Dates */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6 pb-6 border-b">
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Quotes Received Date</Label>
                <Input type="date" value={po.quotes_received_date || ''} onChange={e => setPO(p => ({ ...p, quotes_received_date: e.target.value }))} />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Final Order Sent Date</Label>
                <Input type="date" value={po.final_order_sent_date || ''} onChange={e => setPO(p => ({ ...p, final_order_sent_date: e.target.value }))} />
              </div>
              <div>
                <Label className="text-xs text-muted-foreground mb-1.5 block">Order Confirmation Received</Label>
                <Input type="date" value={po.order_confirmation_received_date || ''} onChange={e => setPO(p => ({ ...p, order_confirmation_received_date: e.target.value }))} />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Finished Materials Order */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 pb-2 border-b">
                  <span className="w-2.5 h-2.5 rounded-sm bg-muted border border-border inline-block" />
                  <h4 className="text-xs font-semibold text-foreground uppercase tracking-wide">Finished Materials Order</h4>
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">HD Order Number</Label>
                  <Input value={po.finished_vendor_order_number || ''} onChange={e => setPO(p => ({ ...p, finished_vendor_order_number: e.target.value }))} placeholder="e.g. HD-123456789" />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">HD Online Order</Label>
                  <Input value={po.finished_online_order_number || ''} onChange={e => setPO(p => ({ ...p, finished_online_order_number: e.target.value }))} placeholder="e.g. W123456789" />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Order Confirmed Date</Label>
                  <Input type="date" value={po.finished_vendor_order_date || ''} onChange={e => setPO(p => ({ ...p, finished_vendor_order_date: e.target.value }))} />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Order Details / Notes</Label>
                  <Textarea value={po.finished_vendor_order_details || ''} onChange={e => setPO(p => ({ ...p, finished_vendor_order_details: e.target.value }))} placeholder="Paste or type any details from Home Depot..." rows={3} />
                </div>
                <SubOrderList section="finished" accentClass="border-border/60 bg-muted/20" />
                <HDOrderAttachments
                  section="finished"
                  attachments={po.hd_order_attachments || []}
                  onAdd={(url, name) => attachToPO('finished', url, name)}
                  onRemove={removeAttachment}
                />
              </div>

              {/* Rough Materials Order */}
              <div className="space-y-3">
                <div className="flex items-center gap-2 pb-2 border-b">
                  <span className="w-2.5 h-2.5 rounded-sm bg-blue-100 border border-blue-300 inline-block" />
                  <h4 className="text-xs font-semibold text-foreground uppercase tracking-wide">Rough Materials Order</h4>
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">HD Order Number</Label>
                  <Input value={po.rough_vendor_order_number || ''} onChange={e => setPO(p => ({ ...p, rough_vendor_order_number: e.target.value }))} placeholder="e.g. HD-987654321" />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">HD Online Order</Label>
                  <Input value={po.rough_online_order_number || ''} onChange={e => setPO(p => ({ ...p, rough_online_order_number: e.target.value }))} placeholder="e.g. W123456789" />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Order Confirmed Date</Label>
                  <Input type="date" value={po.rough_vendor_order_date || ''} onChange={e => setPO(p => ({ ...p, rough_vendor_order_date: e.target.value }))} />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground mb-1.5 block">Order Details / Notes</Label>
                  <Textarea value={po.rough_vendor_order_details || ''} onChange={e => setPO(p => ({ ...p, rough_vendor_order_details: e.target.value }))} placeholder="Paste or type any details from Home Depot..." rows={3} />
                </div>
                <SubOrderList section="rough" accentClass="border-blue-200/60 bg-blue-50/20" />
                <HDOrderAttachments
                  section="rough"
                  attachments={po.hd_order_attachments || []}
                  onAdd={(url, name) => attachToPO('rough', url, name)}
                  onRemove={removeAttachment}
                />
              </div>
            </div>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Actions */}
      {/* Credit Claim Badge */}
      {po.credit_claim_status && (
        <div className={`flex items-center gap-2 px-4 py-2.5 rounded-lg border text-sm font-medium ${
          po.credit_claim_status === 'Resolved' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' :
          po.credit_claim_status === 'Rejected' ? 'bg-red-50 border-red-200 text-red-800' :
          'bg-amber-50 border-amber-200 text-amber-800'
        }`}>
          <AlertTriangle className="w-4 h-4 shrink-0" />
          Credit Claim: <strong>{po.credit_claim_status}</strong>
          {po.credit_claim_amount > 0 && <span className="ml-1">— ${po.credit_claim_amount.toFixed(2)}</span>}
          {po.credit_claim_notes && <span className="ml-2 font-normal text-xs opacity-80 truncate max-w-xs">{po.credit_claim_notes}</span>}
        </div>
      )}

      <POAuditLogPanel poId={id} />

      <div className="flex justify-end gap-3 pb-8">
        <Button variant="outline" onClick={() => (onExit ? onExit() : navigate('/material-orders'))}>Cancel</Button>
        <Button
          variant="outline"
          onClick={() => setShowNotReceivedDialog(true)}
          className="gap-2 text-amber-700 border-amber-300 hover:bg-amber-50"
        >
          <AlertTriangle className="w-4 h-4" /> Materials Not Received
        </Button>
        <Button onClick={handleSave} disabled={saving} className="gap-2">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          {saving ? 'Saving...' : 'Save Changes'}
        </Button>
        <Button
          onClick={() => setSendDialogOpen(true)}
          disabled={saving || sendingPO || materials.length === 0}
          className="gap-2"
          title={materials.length === 0 ? 'Add at least one material before sending' : 'Send this PO to the vendor'}
        >
          {sendingPO ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          {sendingPO ? 'Sending...' : 'Send PO'}
        </Button>
      </div>

      <SendPODialog
        open={sendDialogOpen}
        onClose={() => setSendDialogOpen(false)}
        onSend={sendPOEmail}
        sending={sendingPO}
        defaultEmail={po.vendor_email || po.customer_email || ''}
        poNumber={po.order_number || ''}
        vendors={vendors.filter(v => v.email)}
        stores={storeCatalog}
        poDetails={{
          quoteNumber: po.order_number,
          customerName: po.customer_name,
          total: totalAmount,
          itemCount: materials.length,
        }}
        defaultCustomerAddress={po.customer_address || ''}
        showBrandPicker
        initialBrand={po.brand || 'TriCoast'}
        onBuildPreview={(selectedStore, selectedVendor, customerAddress, brand) => {
          if (materials.length === 0) return '<p style="font-family:Arial;padding:24px;color:#888">No materials on this PO.</p>';
          const effectiveStoreNumber = selectedStore?.store_number || po.target_store_number;
          return buildPOHtml(
            { quote_number: po.order_number, customer_name: po.customer_name, customer_address: customerAddress != null ? customerAddress : po.customer_address, order_date: po.order_date, store_number: effectiveStoreNumber },
            materials,
            selectedStore,
            resolvePOVendor(po, materials, selectedVendor, vendorMap),
            brand || po.brand || 'TriCoast'
          );
        }}
      />

      <MaterialsNotReceivedDialog
        open={showNotReceivedDialog}
        onClose={() => setShowNotReceivedDialog(false)}
        po={po}
        materials={materials}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['materialOrder', id] });
          queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
          setPO(p => ({ ...p, credit_claim_status: 'Pending' }));
        }}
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