import React, { useState, useMemo, useRef } from 'react';
import { useCommentSidebar } from '@/lib/CommentSidebarContext';
import { useAuth } from '@/lib/AuthContext';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Search, Package, Download, Eye, Plus, Edit, Send, Trash2, Loader2, ChevronDown, ChevronUp, ArrowUpDown, AlertTriangle, Bell, MessageSquare, HardHat, Paperclip, Highlighter, FileText, ClipboardCheck, Layers } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';
import SendPODialog from '@/components/materialorders/SendPODialog';
import { getPOBrand, getPOBrandHeaderHtml } from '@/lib/poBrands';
import { generateFinishedPOHtml } from '@/lib/poHtmlUtils';
import SourceBadge from '@/components/materialorders/SourceBadge';
import { Label } from '@/components/ui/label';
import MaterialOrderActivitySummary from '@/components/materialorders/MaterialOrderActivitySummary';
import MaterialETATimeline from '@/components/materialorders/MaterialETATimeline';
import JobAttachmentsDialog from '@/components/materialorders/JobAttachmentsDialog';
import RoughMaterialsTab from '@/components/quote/RoughMaterialsTab';
import PurchasingActionMenu from '@/components/purchasing/PurchasingActionMenu';
import PODuplicateAlert from '@/components/materialorders/PODuplicateAlert';
import MaterialBatchActionsBar from '@/components/materialorders/MaterialBatchActionsBar';
import AddOnTypeBadge from '@/components/quote/AddOnTypeBadge';
import POModalPreview from '@/components/materialorders/POModalPreview';
import POAuditLogPanel from '@/components/materialorders/POAuditLog';
import JobCommunicationsPanel from '@/components/scheduling/JobCommunicationsPanel';
import MaterialOrderChecklist from '@/components/materialorders/MaterialOrderChecklist';
import { getAddOnType } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import { useNavigate, Link } from 'react-router-dom';
import { toast } from 'sonner';

// Returns an array of issue strings for a standalone PO
function getPOValidationIssues(po, poMaterials) {
  const issues = [];
  if (!po.delivery_date) issues.push('Missing delivery date');
  if (!po.customer_address) issues.push('Missing delivery address');
  const onlineMissingEta = poMaterials.filter(m => m.source === 'Online' && !m.eta);
  if (onlineMissingEta.length > 0) issues.push(`${onlineMissingEta.length} online item${onlineMissingEta.length > 1 ? 's' : ''} missing ETA`);
  return issues;
}

// Returns an array of issue strings for a quote-based material order
function getQuoteValidationIssues(quote, materials) {
  const issues = [];
  if (!quote.customer_address) issues.push('Missing delivery address');
  const onlineMissingEta = materials.filter(m => m.source === 'Online' && !m.eta);
  if (onlineMissingEta.length > 0) issues.push(`${onlineMissingEta.length} online item${onlineMissingEta.length > 1 ? 's' : ''} missing ETA`);
  return issues;
}

function ValidationBadge({ issues }) {
  const [open, setOpen] = useState(false);
  if (!issues || issues.length === 0) return null;
  return (
    <div className="relative inline-block">
      <button
        onClick={e => { e.stopPropagation(); setOpen(o => !o); }}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-300 text-xs font-medium text-amber-700 hover:bg-amber-100 transition-colors"
      >
        <AlertTriangle className="w-3 h-3" />
        {issues.length} issue{issues.length > 1 ? 's' : ''}
      </button>
      {open && (
        <div className="absolute z-50 left-0 top-full mt-1 w-56 bg-white border border-amber-200 rounded-lg shadow-lg p-3">
          <p className="text-xs font-semibold text-amber-800 mb-2">Needs Attention</p>
          <ul className="space-y-1">
            {issues.map((issue, i) => (
              <li key={i} className="text-xs text-amber-700 flex items-start gap-1.5">
                <span className="mt-0.5 shrink-0">•</span>{issue}
              </li>
            ))}
          </ul>
          <button onClick={e => { e.stopPropagation(); setOpen(false); }} className="mt-2 text-xs text-muted-foreground hover:text-foreground">Dismiss</button>
        </div>
      )}
    </div>
  );
}

const STATUS_STYLES = {
  Draft:              { bg: 'bg-slate-100',   text: 'text-slate-700',   dot: 'bg-slate-400' },
  'In-progress':      { bg: 'bg-amber-50',    text: 'text-amber-700',   dot: 'bg-amber-400' },
  Sent:               { bg: 'bg-blue-50',     text: 'text-blue-700',    dot: 'bg-blue-400' },
  Sold:               { bg: 'bg-emerald-50',  text: 'text-emerald-700', dot: 'bg-emerald-400' },
  'Sold Paid in Full':{ bg: 'bg-purple-50',   text: 'text-purple-700',  dot: 'bg-purple-400' },
  Incomplete:         { bg: 'bg-amber-50',    text: 'text-amber-700',   dot: 'bg-amber-400' },
  Complete:           { bg: 'bg-emerald-50',  text: 'text-emerald-700', dot: 'bg-emerald-400' },
};

function StatusPill({ status }) {
  const s = STATUS_STYLES[status] || { bg: 'bg-slate-100', text: 'text-slate-600', dot: 'bg-slate-400' };
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium ${s.bg} ${s.text}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
      {status}
    </span>
  );
}

function MaterialsTable({ materials, isPurchasing, selectedMaterialIds, toggleMaterial, vendorMap, allSelected, onToggleAll }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b bg-muted/20">
            {isPurchasing && (
              <th className="px-3 py-2 w-8">
                {onToggleAll && <Checkbox checked={allSelected} onCheckedChange={onToggleAll} aria-label="Select all materials" />}
              </th>
            )}
            <th className="text-left px-3 py-2 font-medium text-xs text-muted-foreground">Material</th>
            <th className="text-left px-3 py-2 font-medium text-xs text-muted-foreground">SKU</th>
            <th className="text-center px-3 py-2 font-medium text-xs text-muted-foreground">Qty / Unit</th>
            <th className="text-right px-3 py-2 font-medium text-xs text-muted-foreground">Unit</th>
            <th className="text-right px-3 py-2 font-medium text-xs text-muted-foreground">Allowance</th>
            <th className="text-right px-3 py-2 font-medium text-xs text-muted-foreground">Total</th>
            <th className="text-center px-3 py-2 font-medium text-xs text-muted-foreground">Source</th>
            <th className="text-center px-3 py-2 font-medium text-xs text-muted-foreground">Flag</th>
            <th className="text-left px-3 py-2 font-medium text-xs text-muted-foreground">Vendor</th>
            <th className="text-left px-3 py-2 font-medium text-xs text-muted-foreground hidden lg:table-cell">Description</th>
          </tr>
        </thead>
        <tbody>
          {materials.map((m, idx) => {
            const vendor = vendorMap?.[m.vendor_id] || vendorMap?.[m.vendor_name];
            return (
              <tr key={idx} className={`border-b last:border-0 hover:bg-muted/30 transition-colors ${m.is_highlighted ? 'bg-amber-50/50' : ''} ${isPurchasing && selectedMaterialIds?.has(m.id) ? 'bg-primary/5' : ''}`}>
                {isPurchasing && (
                  <td className="px-3 py-2">
                    <Checkbox checked={selectedMaterialIds?.has(m.id)} onCheckedChange={() => toggleMaterial(m.id)} />
                  </td>
                )}
                <td className="px-3 py-2 font-medium">{m.material}</td>
                <td className="px-3 py-2 text-muted-foreground font-mono text-xs">{m.sku || '—'}</td>
                <td className="px-3 py-2 text-center">{m.quantity || 1}{m.qty_unit && m.qty_unit !== 'Each' ? <span className="ml-1 text-xs text-muted-foreground">{m.qty_unit}</span> : null}</td>
                <td className="px-3 py-2 text-right">${(m.unit_price || 0).toFixed(2)}</td>
                <td className="px-3 py-2 text-right">${(m.material_allowance || 0).toFixed(2)}</td>
                <td className="px-3 py-2 text-right font-semibold">${(m.total_allowance || 0).toFixed(2)}</td>
                <td className="px-3 py-2 text-center"><SourceBadge source={m.source} itemId={m.id} eta={m.eta} materialName={m.material} /></td>
                <td className="px-3 py-2 text-center">
                  {m.is_highlighted
                    ? <Highlighter className="w-3.5 h-3.5 text-amber-500 inline" />
                    : <Highlighter className="w-3.5 h-3.5 text-muted-foreground/30 inline" />}
                </td>
                <td className="px-3 py-2 text-xs">
                  {vendor ? (
                    <div>
                      <div className="font-medium text-foreground">{vendor.name}</div>
                      {vendor.email && <a href={`mailto:${vendor.email}`} className="text-primary hover:underline">{vendor.email}</a>}
                    </div>
                  ) : m.vendor_name ? <span className="text-muted-foreground">{m.vendor_name}</span> : '—'}
                </td>
                <td className="px-3 py-2 text-muted-foreground text-xs hidden lg:table-cell">{m.description || '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function CommentsSection({ entityId, comments = [], currentUser, onSave }) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);

  const handleAdd = async () => {
    if (!text.trim()) return;
    setSaving(true);
    const newComment = {
      text: text.trim(),
      author: currentUser?.full_name || currentUser?.email || 'Unknown',
      author_email: currentUser?.email || '',
      timestamp: new Date().toISOString(),
    };
    const updated = [...comments, newComment];
    await onSave(entityId, updated);
    setText('');
    setSaving(false);
  };

  return (
    <div className="px-4 py-3 border-t bg-muted/10">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 flex items-center gap-1.5">
        <MessageSquare className="w-3.5 h-3.5" /> Comments {comments.length > 0 && `(${comments.length})`}
      </p>
      {comments.length > 0 && (
        <div className="space-y-2 mb-3 max-h-40 overflow-y-auto">
          {comments.map((c, i) => (
            <div key={i} className="bg-white border rounded-md px-3 py-2">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-medium text-foreground">{c.author}</span>
                <span className="text-xs text-muted-foreground">{c.timestamp ? format(new Date(c.timestamp), 'MMM d, h:mm a') : ''}</span>
              </div>
              <p className="text-xs text-foreground">{c.text}</p>
            </div>
          ))}
        </div>
      )}
      <div className="flex gap-2 items-end">
        <Textarea
          placeholder="Add a comment..."
          value={text}
          onChange={e => setText(e.target.value)}
          className="text-xs min-h-[60px] resize-none flex-1"
          onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleAdd(); }}
        />
        <Button size="sm" onClick={handleAdd} disabled={saving || !text.trim()} className="gap-1.5 shrink-0">
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MessageSquare className="w-3.5 h-3.5" />}
          Post
        </Button>
      </div>
    </div>
  );
}

function QuoteDiscussionSection({ quoteId, comments = [], currentUser }) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();

  const handleAdd = async () => {
    if (!text.trim()) return;
    setSaving(true);
    await base44.entities.QuoteComment.create({
      quote_id: quoteId,
      message: text.trim(),
      author_name: currentUser?.full_name || currentUser?.email || 'Unknown',
      author_email: currentUser?.email || '',
    });
    queryClient.invalidateQueries({ queryKey: ['quoteComments-materialOrders'] });
    setText('');
    setSaving(false);
  };

  return (
    <div className="px-4 py-3 border-t bg-muted/10">
      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 flex items-center gap-1.5">
        <MessageSquare className="w-3.5 h-3.5" /> Internal Discussion {comments.length > 0 && `(${comments.length})`}
      </p>
      {comments.length > 0 && (
        <div className="space-y-2 mb-3 max-h-48 overflow-y-auto">
          {comments.map((c, i) => (
            <div key={i} className="bg-white border rounded-md px-3 py-2">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-medium text-foreground">{c.author_name || c.author_email}</span>
                <span className="text-xs text-muted-foreground">{c.created_date ? format(new Date(c.created_date), 'MMM d, h:mm a') : ''}</span>
              </div>
              <p className="text-xs text-foreground">{c.message}</p>
            </div>
          ))}
        </div>
      )}
      <div className="flex gap-2 items-end">
        <Textarea
          placeholder="Add to discussion..."
          value={text}
          onChange={e => setText(e.target.value)}
          className="text-xs min-h-[60px] resize-none flex-1"
          onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) handleAdd(); }}
        />
        <Button size="sm" onClick={handleAdd} disabled={saving || !text.trim()} className="gap-1.5 shrink-0">
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MessageSquare className="w-3.5 h-3.5" />}
          Post
        </Button>
      </div>
    </div>
  );
}

function QuoteMaterialCard({ quote, materials, selected, onSelect, isSalesRep, isPurchasing, onQuoteStatusChange, materialOrders, allPoMaterials, vendorMap, vendors = [], stores = [], quoteReport, currentUser, onSaveComments, quoteComments = [], onCommentOpen }) {
  const validationIssues = useMemo(() => getQuoteValidationIssues(quote, materials), [quote, materials]);
  const linkedPO = useMemo(() => materialOrders.find(po => po.order_number === quote.quote_number), [materialOrders, quote.quote_number]);
  const sentVendorName = useMemo(() => {
    // Authoritative: the vendor currently saved on the linked MaterialOrder.
    // A purchasing edit that changes the vendor must reflect immediately, so
    // this wins over the historical send stamps below.
    if (linkedPO?.vendor_name) return linkedPO.vendor_name;
    // Otherwise derive from the most recent send (po_sent_to stamped on lines)
    const sent = materials.filter(m => m.po_sent_to).sort((a, b) => new Date(b.po_sent_date || 0) - new Date(a.po_sent_date || 0))[0];
    const email = sent?.po_sent_to;
    if (email) {
      const v = Object.values(vendorMap).find(v => v.email && v.email.toLowerCase() === email.toLowerCase());
      if (v?.name) return v.name;
      return email;
    }
    return '';
  }, [materials, vendorMap, linkedPO]);
  const finishedPOHtml = useMemo(() => {
    const items = materials.filter(m => m.material);
    if (!items.length) return '';
    return generateFinishedPOHtml(
      quote,
      items,
      quote.store_number ? { store_number: quote.store_number, store_name: quote.store_name, district: quote.district } : null,
      'Delivery',
      null,
      null,
      null,
      'TriCoast'
    );
  }, [quote, materials]);
  const [expanded, setExpanded] = useState(false);
  const [creatingPO, setCreatingPO] = useState(false);
  const [showSendDialog, setShowSendDialog] = useState(false);
  const [sendingPO, setSendingPO] = useState(false);
  const [selectedMaterialIds, setSelectedMaterialIds] = useState(new Set());
  const [showSelectedSendDialog, setShowSelectedSendDialog] = useState(false);
  const [sendingSelected, setSendingSelected] = useState(false);
  const [showAttachments, setShowAttachments] = useState(false);
  const [batchUpdating, setBatchUpdating] = useState(false);
  const [showPOModal, setShowPOModal] = useState(false);
  const [showChecklist, setShowChecklist] = useState(false);
  const linkedMaterialOrder = useMemo(() => materialOrders.find(po => po.quote_id === quote.id || po.order_number === quote.quote_number), [materialOrders, quote]);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: emailLogs = [] } = useQuery({
    queryKey: ['jobEmailLogs', quote.id],
    queryFn: () => base44.entities.EmailLog.filter({ quote_id: quote.id }, '-created_date', 100),
    enabled: expanded,
  });
  const totalAllowance = materials.reduce((sum, m) => sum + (m.total_allowance || 0), 0);
  const visibleMaterials = expanded ? materials : materials.slice(0, 4);

  const handleEditPO = async () => {
    const existing = materialOrders.find(po => po.order_number === quote.quote_number);
    if (existing) { navigate(`/material-order-edit/${existing.id}`); return; }
    setCreatingPO(true);
    const poMaterials = materials.filter(m => m.material);
    const totalAmount = poMaterials.reduce((sum, m) => sum + (m.total_allowance || 0), 0);
    // Add-on / AFS POs link back to the parent quote's primary MaterialOrder so
    // they fold under the parent job across every purchasing surface.
    const parentMaterialOrder = quote.parent_quote_id
      ? materialOrders
          .filter((o) => o.quote_id === quote.parent_quote_id)
          .sort((a, b) => new Date(a.created_date || 0) - new Date(b.created_date || 0))[0]
      : null;
    const created = await base44.entities.MaterialOrder.create({
      order_number: quote.quote_number,
      customer_name: quote.customer_name || '',
      customer_email: quote.customer_email || '',
      customer_phone: quote.customer_phone || '',
      customer_address: quote.customer_address || '',
      order_date: new Date().toISOString().split('T')[0],
      status: 'Incomplete',
      total_amount: totalAmount,
      target_store_number: quote.store_number || '',
      target_store_name: quote.store_name || '',
      parent_material_order_id: parentMaterialOrder?.id || '',
    });
    for (const m of poMaterials) {
      const { id: mid, created_date, updated_date, created_by, quote_id, ...mData } = m;
      await base44.entities.MaterialLineItem.create({ ...mData, material_order_id: created.id });
    }
    queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
    setCreatingPO(false);
    navigate(`/material-order-edit/${created.id}`);
  };

  const handleSendPO = async (toEmail, ccEmails, message, _selectedStore, selectedVendor) => {
    if (!toEmail.trim()) { toast.error('Please enter recipient email'); return; }
    setSendingPO(true);
    try {
      const itemsToSend = materials.filter(m => m.material);
      const totalAmount = itemsToSend.reduce((sum, m) => sum + ((m.unit_price || 0) * (m.quantity || 1)), 0);
      const subject = `Finished Materials PO - ${quote.quote_number} (${quote.customer_name})`;
      const itemsHtml = itemsToSend.map((m, i) => `<tr style="background:${i%2===0?'#ffffff':'#f8f9fa'}"><td style="padding:8px 12px;border:1px solid #ddd">${m.quantity||1}</td><td style="padding:8px 12px;border:1px solid #ddd">${m.material}</td><td style="padding:8px 12px;border:1px solid #ddd">${m.sku||m.description||'—'}</td><td style="padding:8px 12px;border:1px solid #ddd;text-align:right">$${((m.unit_price||0)*(m.quantity||1)).toFixed(2)}</td></tr>`).join('');
      const messageBlock = message ? `<p style="background:#f8f9fa;border-left:3px solid #F26522;padding:10px 14px;margin:16px 0;font-style:italic;color:#444">${message}</p>` : '';
      const body = `<p>Dear Vendor,</p><p>Please find the Purchase Order details below for quote <strong>${quote.quote_number}</strong>.</p>${messageBlock}<p><strong>Customer:</strong> ${quote.customer_name}<br/><strong>Total Amount:</strong> $${totalAmount.toFixed(2)}</p><table style="width:100%;border-collapse:collapse;margin:20px 0"><thead><tr style="background:#1B2A4A;color:white"><th style="padding:8px 12px;border:1px solid #ddd;text-align:left">Qty</th><th style="padding:8px 12px;border:1px solid #ddd;text-align:left">Item</th><th style="padding:8px 12px;border:1px solid #ddd;text-align:left">Description/SKU</th><th style="padding:8px 12px;border:1px solid #ddd;text-align:right">Total</th></tr></thead><tbody>${itemsHtml}</tbody></table><p>Best regards,<br/>Tri Coast Renovations</p>`;
      const recipients = [toEmail, ...ccEmails.filter(e => e.trim())];
      const sendRes = await base44.functions.invoke('sendPOEmail', { to: recipients, subject, body, quote_number: quote.quote_number, customer_name: quote.customer_name });
      // Stamp every sent line item so the Purchasing Hub checklist can track
      // which materials have been sent to the vendor (po_sent_date / po_sent_to).
      const sentIds = itemsToSend.map(m => m.id).filter(Boolean);
      if (sentIds.length > 0) {
        const now = new Date().toISOString();
        try {
          await base44.entities.MaterialLineItem.bulkUpdate(sentIds.map(id => ({ id, po_sent_date: now, po_sent_to: toEmail || '' })));
          queryClient.invalidateQueries({ queryKey: ['allMaterials'] });
          queryClient.invalidateQueries({ queryKey: ['purchasing-checklist-line-items'] });
        } catch { /* non-fatal — email already sent */ }
      }
      // Persist the selected vendor and mark the PO-level send date on the
      // linked MaterialOrder so its name surfaces on the material card.
      try {
        const linked = materialOrders.find(po => po.order_number === quote.quote_number);
        if (linked) await base44.entities.MaterialOrder.update(linked.id, {
          vendor_name: selectedVendor?.name || linked.vendor_name || '',
          vendor_email: selectedVendor?.email || linked.vendor_email || '',
          po_email_sent_date: new Date().toISOString().split('T')[0],
        });
        queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
        queryClient.invalidateQueries({ queryKey: ['purchasing-checklist-orders'] });
      } catch { /* non-fatal — email already sent */ }
      toast.success(`PO sent to ${recipients.join(', ')}`);
      setShowSendDialog(false);
    } catch { toast.error('Failed to send PO'); } finally { setSendingPO(false); }
  };

  const toggleMaterial = (id) => {
    setSelectedMaterialIds(prev => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });
  };

  const toggleAllMaterials = () => {
    if (materials.length > 0 && selectedMaterialIds.size === materials.length) {
      setSelectedMaterialIds(new Set());
    } else {
      setSelectedMaterialIds(new Set(materials.map(m => m.id).filter(Boolean)));
    }
  };

  const applyBatchSource = async (source) => {
    const ids = Array.from(selectedMaterialIds).filter(Boolean);
    if (!ids.length) return;
    setBatchUpdating(true);
    try {
      await base44.entities.MaterialLineItem.bulkUpdate(ids.map(id => ({ id, source })));
      queryClient.invalidateQueries({ queryKey: ['allMaterials'] });
      toast.success(`Source set to ${source} for ${ids.length} item${ids.length !== 1 ? 's' : ''}`);
    } catch { toast.error('Failed to update source'); } finally { setBatchUpdating(false); }
  };

  const applyBatchHighlight = async (value) => {
    const ids = Array.from(selectedMaterialIds).filter(Boolean);
    if (!ids.length) return;
    setBatchUpdating(true);
    try {
      await base44.entities.MaterialLineItem.bulkUpdate(ids.map(id => ({ id, is_highlighted: value })));
      queryClient.invalidateQueries({ queryKey: ['allMaterials'] });
      toast.success(`${value ? 'Highlighted' : 'Unhighlighted'} ${ids.length} item${ids.length !== 1 ? 's' : ''}`);
    } catch { toast.error('Failed to update highlight'); } finally { setBatchUpdating(false); }
  };

  const handleSendSelected = async (toEmail, ccEmails, message) => {
    if (!toEmail.trim()) { toast.error('Please enter recipient email'); return; }
    setSendingSelected(true);
    const chosen = materials.filter(m => selectedMaterialIds.has(m.id));
    const total = chosen.reduce((s, m) => s + (m.total_allowance || 0), 0);
    const rows = chosen.map((m, i) => `<tr style="background:${i%2===0?'#fff':'#f8f9fa'}"><td style="padding:8px 12px;border:1px solid #ddd">${m.quantity||1}</td><td style="padding:8px 12px;border:1px solid #ddd"><strong>${m.material}</strong>${m.sku?`<br/><span style="color:#888;font-size:11px">${m.sku}</span>`:''}</td><td style="padding:8px 12px;border:1px solid #ddd;color:#555">${m.description||'—'}</td><td style="padding:8px 12px;border:1px solid #ddd;text-align:right;font-weight:600">$${(m.total_allowance||0).toFixed(2)}</td></tr>`).join('');
    const messageBlock = message ? `<p style="background:#f8f9fa;border-left:3px solid #F26522;padding:10px 14px;margin:16px 0;font-style:italic;color:#444">${message}</p>` : '';
    const body = `<p style="font-family:sans-serif">Please find the selected materials for quote <strong>${quote.quote_number}</strong> — <strong>${quote.customer_name}</strong>:</p>${messageBlock}<table style="width:100%;border-collapse:collapse;margin:16px 0"><thead><tr style="background:#1B2A4A;color:white"><th style="padding:8px 12px;border:1px solid #ddd;text-align:left">Qty</th><th style="padding:8px 12px;border:1px solid #ddd;text-align:left">Material/SKU</th><th style="padding:8px 12px;border:1px solid #ddd;text-align:left">Description</th><th style="padding:8px 12px;border:1px solid #ddd;text-align:right">Total</th></tr></thead><tbody>${rows}</tbody><tfoot><tr style="background:#1B2A4A;color:white"><td colspan="3" style="padding:8px 12px;font-weight:700">Total Allowance</td><td style="padding:8px 12px;text-align:right;font-weight:700">$${total.toFixed(2)}</td></tr></tfoot></table><p style="font-family:sans-serif;font-size:13px;color:#555">Best regards,<br/>Tri Coast Renovations</p>`;
    const recipients = [toEmail, ...ccEmails.filter(e => e.trim())];
    try {
      await base44.functions.invoke('sendPOEmail', { to: recipients, subject: `Materials Ready to Order — ${quote.quote_number} (${quote.customer_name})`, body, quote_number: quote.quote_number, customer_name: quote.customer_name });
      // Stamp the selected (sent) line items — this is a partial send, so only
      // these items' po_sent_date are set; the PO-level email date is NOT set,
      // leaving the checklist "PO Sent" step amber until all are sent.
      const sentIds = chosen.map(m => m.id).filter(Boolean);
      if (sentIds.length > 0) {
        const now = new Date().toISOString();
        try {
          await base44.entities.MaterialLineItem.bulkUpdate(sentIds.map(id => ({ id, po_sent_date: now, po_sent_to: toEmail || '' })));
          queryClient.invalidateQueries({ queryKey: ['allMaterials'] });
          queryClient.invalidateQueries({ queryKey: ['purchasing-checklist-line-items'] });
        } catch { /* non-fatal */ }
      }
      toast.success(`Sent ${chosen.length} item${chosen.length!==1?'s':''} to ${toEmail}`);
      setShowSelectedSendDialog(false); setSelectedMaterialIds(new Set());
    } catch { toast.error('Failed to send'); } finally { setSendingSelected(false); }
  };

  return (
    <div className="border rounded-lg bg-card overflow-hidden">
      {/* Row header */}
      <div className="flex items-center gap-3 px-4 py-3 bg-muted/30 border-b">
        {!isSalesRep && <Checkbox checked={selected} onCheckedChange={onSelect} />}
        <div className="flex flex-1 flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
          <span className="text-sm font-semibold truncate">{quote.customer_name}</span>
          <Link to={`/quote/${quote.id}`} className="text-xs text-muted-foreground hover:text-primary transition-colors font-mono shrink-0">
            {quote.quote_number}
          </Link>
          <AddOnTypeBadge quote={quote} />
          {quote.lead_id && <span className="text-xs text-muted-foreground hidden sm:inline">Lead #{quote.lead_id.slice(-6)}</span>}
          {quote.store_name && <span className="text-xs text-muted-foreground hidden sm:inline">{quote.store_name}{quote.store_number ? ` #${quote.store_number}` : ''}</span>}
          {quote.renovation_type && <span className="text-xs bg-muted px-2 py-0.5 rounded hidden md:inline">{quote.renovation_type}</span>}
          {!isSalesRep ? (
            <Select value={quote.status} onValueChange={val => onQuoteStatusChange(quote.id, val)}>
              <SelectTrigger className="h-6 text-xs px-1 w-auto border-none shadow-none p-0 focus:ring-0">
                <StatusPill status={quote.status} />
              </SelectTrigger>
              <SelectContent>
                {['New', 'In-progress', 'Sent', 'Sold', 'Sold Paid in Full', 'Ready for Scheduling'].map(s => (
                  <SelectItem key={s} value={s}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <StatusPill status={quote.status} />
          )}
          {quoteReport && (
            quoteReport.payment_1_verified
              ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700">✓ P1 Received</span>
              : quoteReport.payment_1_amount > 0
                ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-xs font-medium text-amber-700">⏳ P1 Pending</span>
                : null
          )}
          <ValidationBadge issues={validationIssues} />
          {sentVendorName && (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground hidden lg:inline" title={`Vendor: ${sentVendorName}`}>
              <Send className="w-3 h-3" />
              <span className="font-medium text-foreground truncate max-w-[160px]">{sentVendorName}</span>
            </span>
          )}

        </div>
        <div className="flex gap-1 shrink-0 items-center">
          <span className="text-sm font-semibold text-primary mr-1">${totalAllowance.toFixed(2)}</span>
          <Button variant="ghost" size="sm" className="h-7 px-2 gap-1 text-xs" onClick={() => setShowPOModal(true)}>
            <FileText className="w-3.5 h-3.5" /><span className="hidden sm:inline">Preview</span>
          </Button>
          <Link to={`/material-order/${quote.id}`}>
            <Button variant="ghost" size="sm" className="h-7 px-2 gap-1 text-xs"><Eye className="w-3.5 h-3.5" /><span className="hidden sm:inline">View</span></Button>
          </Link>

          <Button variant="ghost" size="sm" className={`h-7 px-2 gap-1 text-xs ${showChecklist ? 'bg-primary/10 text-primary' : ''}`} onClick={() => setShowChecklist(s => !s)} title="Purchasing Checklist">
            <ClipboardCheck className="w-3.5 h-3.5" /><span className="hidden sm:inline">Checklist</span>
          </Button>
          <Button variant="ghost" size="sm" className="h-7 px-2 gap-1 text-xs" onClick={() => setShowAttachments(true)}>
            <Paperclip className="w-3.5 h-3.5" /><span className="hidden sm:inline">Files</span>
          </Button>
          <button
            onClick={e => { e.stopPropagation(); onCommentOpen(quote.id, quote.quote_number); }}
            className="flex items-center gap-1 h-7 px-2 rounded text-xs font-medium transition-colors text-muted-foreground hover:text-blue-700 hover:bg-blue-50"
            title="Internal Discussion"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            {quoteComments.length > 0 && <span>{quoteComments.length}</span>}
          </button>
          <Link to={`/quote/${quote.id}`}>
            <Button variant="ghost" size="sm" className="h-7 px-2 gap-1 text-xs text-blue-700 hover:text-blue-800 hover:bg-blue-50">
              <Edit className="w-3.5 h-3.5" /><span className="hidden sm:inline">Quote</span>
            </Button>
          </Link>
          {!isSalesRep && (
            <Button variant="ghost" size="sm" className="h-7 px-2 gap-1 text-xs" onClick={handleEditPO} disabled={creatingPO}>
              {creatingPO ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Edit className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">Edit</span>
            </Button>
          )}
          <PurchasingActionMenu quote={quote} materialOrder={materialOrders.find(po => po.quote_id === quote.id || po.order_number === quote.quote_number)} compact />
          <button onClick={() => setExpanded(e => !e)} className="p-1 rounded hover:bg-muted transition-colors ml-1">
            {expanded ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
          </button>
        </div>
      </div>

      {/* Purchasing checklist dropdown */}
      {showChecklist && (
        <MaterialOrderChecklist
          quote={quote}
          materialOrder={linkedMaterialOrder}
          materialLineItems={materials}
          report={quoteReport}
          canEdit={isPurchasing}
        />
      )}

      {/* Expandable materials table */}
      {expanded && (
        <div>
          {isPurchasing && (
            <MaterialBatchActionsBar
              selectedCount={selectedMaterialIds.size}
              onApplySource={applyBatchSource}
              onApplyHighlight={applyBatchHighlight}
              onClearFlag={() => applyBatchHighlight(false)}
              onClearSelection={() => setSelectedMaterialIds(new Set())}
              batchUpdating={batchUpdating}
            />
          )}
          <MaterialsTable
            materials={visibleMaterials}
            isPurchasing={isPurchasing}
            selectedMaterialIds={selectedMaterialIds}
            toggleMaterial={toggleMaterial}
            vendorMap={vendorMap}
            allSelected={materials.length > 0 && selectedMaterialIds.size === materials.length}
            onToggleAll={toggleAllMaterials}
          />
          {materials.length > 4 && (
            <div className="px-4 py-2 border-t bg-muted/10 flex items-center justify-between">
              <button className="text-xs text-primary hover:underline flex items-center gap-1" onClick={() => setExpanded(e => !e)}>
                {expanded ? <><ChevronUp className="w-3.5 h-3.5" /> Show less</> : <><ChevronDown className="w-3.5 h-3.5" /> Show {materials.length - 4} more</>}
              </button>
            </div>
          )}
          <div className="px-4 py-3 border-t bg-amber-50/50">
            <p className="text-xs font-semibold text-amber-800 uppercase tracking-wide mb-2 flex items-center gap-1.5">
              <HardHat className="w-3.5 h-3.5" /> Rough Materials
            </p>
            <RoughMaterialsTab quoteNumber={quote.quote_number} quoteId={quote.id} customerName={quote.customer_name} vendors={vendors} stores={stores} />
          </div>
          <QuoteDiscussionSection
            quoteId={quote.id}
            comments={quoteComments}
            currentUser={currentUser}
          />
          <div className="px-4 py-3 border-t bg-muted/10">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5" /> Communications
            </p>
            <JobCommunicationsPanel emailLogs={emailLogs} quote={quote} />
          </div>
          {linkedPO && (
            <CommentsSection
              entityId={linkedPO.id}
              comments={linkedPO.comments || []}
              currentUser={currentUser}
              onSave={onSaveComments}
            />
          )}
          {linkedPO && isPurchasing && <POAuditLogPanel poId={linkedPO.id} />}
        </div>
      )}

      {/* Dialogs */}
      <SendPODialog
        open={showSelectedSendDialog}
        onClose={() => setShowSelectedSendDialog(false)}
        onSend={handleSendSelected}
        sending={sendingSelected}
        vendors={Object.values(vendorMap).filter(v => v.id)}
        poDetails={{ quoteNumber: quote.quote_number, customerName: quote.customer_name, total: materials.filter(m => selectedMaterialIds.has(m.id)).reduce((s, m) => s + (m.total_allowance || 0), 0), itemCount: selectedMaterialIds.size }}
        poNumber={quote.quote_number}
      />

      <JobAttachmentsDialog
        open={showAttachments}
        onClose={() => setShowAttachments(false)}
        quoteId={quote.id}
        quoteName={`${quote.quote_number} — ${quote.customer_name}`}
        quoteNumber={quote.quote_number}
      />

      <SendPODialog
        open={showSendDialog}
        onClose={() => setShowSendDialog(false)}
        onSend={handleSendPO}
        sending={sendingPO}
        vendors={Object.values(vendorMap).filter(v => v.id)}
        poDetails={{ quoteNumber: quote.quote_number, customerName: quote.customer_name, total: totalAllowance, itemCount: materials.filter(m => m.material).length }}
        poNumber={quote.quote_number}
      />

      <POModalPreview
        open={showPOModal}
        onClose={() => setShowPOModal(false)}
        poHtml={finishedPOHtml}
        title={`Finished PO — ${quote.quote_number} (${quote.customer_name})`}
      />
    </div>
  );
}

function StandalonePOCard({ po, poMaterials, onSend, onDelete, onStatusChange, sendingEmail, deletingId, vendorMap, isSelected, onToggleSelect, quoteReport, currentUser, onSaveComments, isPurchasing, buildPOHtml }) {
  const [expanded, setExpanded] = useState(false);
  const totalAllowance = poMaterials.reduce((sum, m) => sum + ((m.unit_price || 0) * (m.quantity || 1)), 0);
  const validationIssues = useMemo(() => getPOValidationIssues(po, poMaterials), [po, poMaterials]);
  const visibleMaterials = expanded ? poMaterials : poMaterials.slice(0, 4);
  const sentVendorName = useMemo(() => {
    // Authoritative: the vendor currently saved on the PO record. A purchasing
    // edit that changes the vendor must reflect immediately, so this wins over
    // the historical send stamps below.
    if (po.vendor_name) return po.vendor_name;
    // Otherwise derive from the most recent send (po_sent_to stamped on lines)
    const sent = poMaterials.filter(m => m.po_sent_to).sort((a, b) => new Date(b.po_sent_date || 0) - new Date(a.po_sent_date || 0))[0];
    const email = sent?.po_sent_to;
    if (email) {
      const v = Object.values(vendorMap).find(v => v.email && v.email.toLowerCase() === email.toLowerCase());
      if (v?.name) return v.name;
      // Email went to a custom free-text vendor not in the directory — surface
      // the address itself.
      return email;
    }
    // Fall back to the vendor tagged on the line items
    const tagged = poMaterials.find(m => m.vendor_id || m.vendor_name);
    if (tagged) {
      const v = vendorMap[tagged.vendor_id] || vendorMap[tagged.vendor_name];
      return v?.name || tagged.vendor_name || '';
    }
    return '';
  }, [poMaterials, vendorMap, po.vendor_name]);
  const standalonePOHtml = useMemo(() => {
    if (!buildPOHtml || !poMaterials.length) return '';
    const vendor = po.vendor_name ? (vendorMap[po.vendor_name] || { name: po.vendor_name, email: po.vendor_email || null, phone: null, contact_person: null, address: null }) : null;
    return buildPOHtml(
      { quote_number: po.order_number, customer_name: po.customer_name, customer_address: po.customer_address, quote_date: po.order_date, store_number: po.target_store_number },
      poMaterials,
      null,
      vendor,
      po.brand || 'TriCoast'
    );
  }, [po, poMaterials, buildPOHtml, vendorMap]);
  const commentCount = po.comments?.length || 0;
  const queryClient = useQueryClient();
  const [selectedMaterialIds, setSelectedMaterialIds] = useState(new Set());
  const [batchUpdating, setBatchUpdating] = useState(false);
  const [showPOModal, setShowPOModal] = useState(false);

  const toggleMaterial = (id) => setSelectedMaterialIds(prev => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });
  const toggleAllMaterials = () => {
    if (poMaterials.length > 0 && selectedMaterialIds.size === poMaterials.length) setSelectedMaterialIds(new Set());
    else setSelectedMaterialIds(new Set(poMaterials.map(m => m.id).filter(Boolean)));
  };
  const applyBatchSource = async (source) => {
    const ids = Array.from(selectedMaterialIds).filter(Boolean); if (!ids.length) return;
    setBatchUpdating(true);
    try { await base44.entities.MaterialLineItem.bulkUpdate(ids.map(id => ({ id, source }))); queryClient.invalidateQueries({ queryKey: ['standalonePOLineItems'] }); toast.success(`Source set to ${source} for ${ids.length} item${ids.length !== 1 ? 's' : ''}`); } catch { toast.error('Failed to update source'); } finally { setBatchUpdating(false); }
  };
  const applyBatchHighlight = async (value) => {
    const ids = Array.from(selectedMaterialIds).filter(Boolean); if (!ids.length) return;
    setBatchUpdating(true);
    try { await base44.entities.MaterialLineItem.bulkUpdate(ids.map(id => ({ id, is_highlighted: value }))); queryClient.invalidateQueries({ queryKey: ['standalonePOLineItems'] }); toast.success(`${value ? 'Highlighted' : 'Unhighlighted'} ${ids.length} item${ids.length !== 1 ? 's' : ''}`); } catch { toast.error('Failed to update highlight'); } finally { setBatchUpdating(false); }
  };

  return (
    <div className="border rounded-lg bg-card overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-3 bg-muted/30 border-b">
        {!po.materials_arrived_date && (
          <Checkbox checked={isSelected} onCheckedChange={onToggleSelect} />
        )}
        <div className="flex flex-1 flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
          <Link to={`/material-order-edit/${po.id}`} className="text-sm font-semibold hover:text-primary transition-colors shrink-0">
            {po.order_number}
          </Link>
          <span className="text-sm text-muted-foreground font-medium truncate">{po.customer_name}</span>
          {po.order_date && <span className="text-xs text-muted-foreground hidden sm:inline">{format(new Date(po.order_date), 'MMM d, yyyy')}</span>}
          {po.delivery_date && <span className="text-xs text-amber-600 font-medium">Del: {format(new Date(po.delivery_date), 'MMM d, yyyy')}</span>}
          {po.buzz_code && <span className="text-xs text-muted-foreground hidden md:inline">Buzz: <span className="font-medium text-foreground">{po.buzz_code}</span></span>}
          {po.materials_arrived_date && (
            <span className="text-xs bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded">Arrived: {format(new Date(po.materials_arrived_date), 'MMM d, yyyy')}</span>
          )}
          {quoteReport && (
            quoteReport.payment_1_verified
              ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700">✓ P1 Received</span>
              : quoteReport.payment_1_amount > 0
                ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-xs font-medium text-amber-700">⏳ P1 Pending</span>
                : null
          )}
          <ValidationBadge issues={validationIssues} />
          {sentVendorName && (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground hidden lg:inline" title={`Vendor: ${sentVendorName}`}>
              <Send className="w-3 h-3" />
              <span className="font-medium text-foreground truncate max-w-[160px]">{sentVendorName}</span>
            </span>
          )}
          {commentCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-xs font-medium text-blue-700">
              <MessageSquare className="w-3 h-3" />{commentCount}
            </span>
          )}
          <Select value={po.status} onValueChange={val => onStatusChange(po.id, val)}>
            <SelectTrigger className="h-6 text-xs px-1 w-auto border-none shadow-none p-0 focus:ring-0">
              <StatusPill status={po.status} />
            </SelectTrigger>
            <SelectContent>
              {['Incomplete', 'Complete'].map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="flex gap-1 shrink-0 items-center">
          <span className="text-sm font-semibold text-primary mr-1">${totalAllowance.toFixed(2)}</span>
          <Button variant="ghost" size="sm" className="h-7 px-2 gap-1 text-xs" onClick={() => setShowPOModal(true)}>
            <FileText className="w-3.5 h-3.5" /><span className="hidden sm:inline">Preview</span>
          </Button>
          <Link to={`/material-order-edit/${po.id}`}>
            <Button variant="ghost" size="sm" className="h-7 px-2 gap-1 text-xs"><Edit className="w-3.5 h-3.5" /><span className="hidden sm:inline">Edit</span></Button>
          </Link>
          <Button variant="ghost" size="sm" onClick={() => onSend(po)} disabled={sendingEmail === po.id} className="h-7 px-2 gap-1 text-xs">
            {sendingEmail === po.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">Send</span>
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onDelete(po.id)} disabled={deletingId === po.id} className="h-7 px-2 text-destructive hover:text-destructive">
            {deletingId === po.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
          </Button>
          <button onClick={() => setExpanded(e => !e)} className="p-1 rounded hover:bg-muted transition-colors ml-1">
            {expanded ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div>
          {poMaterials.length > 0 && (
            <>
              <MaterialBatchActionsBar
                selectedCount={selectedMaterialIds.size}
                onApplySource={applyBatchSource}
                onApplyHighlight={applyBatchHighlight}
                onClearFlag={() => applyBatchHighlight(false)}
                onClearSelection={() => setSelectedMaterialIds(new Set())}
                batchUpdating={batchUpdating}
              />
              <MaterialsTable
                materials={visibleMaterials}
                isPurchasing={isPurchasing}
                selectedMaterialIds={selectedMaterialIds}
                toggleMaterial={toggleMaterial}
                vendorMap={vendorMap}
                allSelected={poMaterials.length > 0 && selectedMaterialIds.size === poMaterials.length}
                onToggleAll={toggleAllMaterials}
              />
              {poMaterials.length > 4 && (
                <div className="px-4 py-2 border-t bg-muted/10">
                  <button className="text-xs text-primary hover:underline flex items-center gap-1" onClick={() => setExpanded(e => !e)}>
                    <ChevronUp className="w-3.5 h-3.5" /> Show less
                  </button>
                </div>
              )}
            </>
          )}
          <CommentsSection
            entityId={po.id}
            comments={po.comments || []}
            currentUser={currentUser}
            onSave={onSaveComments}
          />
          {isPurchasing && <POAuditLogPanel poId={po.id} />}
        </div>
      )}
      <POModalPreview
        open={showPOModal}
        onClose={() => setShowPOModal(false)}
        poHtml={standalonePOHtml}
        title={`Finished PO — ${po.order_number} (${po.customer_name})`}
      />
    </div>
  );
}

const PAGE_SIZE = 20;

export default function MaterialOrders() {
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterRenoType, setFilterRenoType] = useState('All');
  const [filterStore, setFilterStore] = useState('All');
  const [filterDistrict, setFilterDistrict] = useState('All');
  const [filterSalesRep, setFilterSalesRep] = useState('All');
  const [filterDelivery, setFilterDelivery] = useState('All');
  const [filterOnlineStatus, setFilterOnlineStatus] = useState('All');
  const [sortBy, setSortBy] = useState('date_desc');
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [sendingEmail, setSendingEmail] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [batchSending, setBatchSending] = useState(false);
  const [sendDialogPO, setSendDialogPO] = useState(null);
  const sendDialogPORef = useRef(null);
  const [showBatchDialog, setShowBatchDialog] = useState(false);
  const [filterPOStatus, setFilterPOStatus] = useState('All');
  const [filterAddOn, setFilterAddOn] = useState('All');
  const [selectedArrivedPOs, setSelectedArrivedPOs] = useState(new Set());
  const [notifyingScheduling, setNotifyingScheduling] = useState(false);
  const [storeTableCollapsed, setStoreTableCollapsed] = useState(true);
  const [storeDistrictFilter, setStoreDistrictFilter] = useState('All');
  const [showAllSoldJobs, setShowAllSoldJobs] = useState(false);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [subTab, setSubTab] = useState('jobs');
  // Group add-on / AFS quotes under their parent quote card (default on).
  const [groupByParent, setGroupByParent] = useState(true);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { openComments } = useCommentSidebar();
  const isSalesRep = user?.role === 'user';
  const isPurchasing = user?.role === 'po_orderer' || user?.role === 'admin';

  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['allQuotes', user?.email],
    queryFn: () => {
      if (!user) return [];
      if (isSalesRep) return base44.entities.Quote.filter({ sales_rep_email: user.email, status: { $in: ['Sold', 'Sold Paid in Full'] } }, '-created_date', 2000);
      return base44.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full'] } }, '-created_date', 2000);
    },
    enabled: !!user,
  });

  const { data: materials = [], isLoading: loadingMaterials } = useQuery({
    queryKey: ['allMaterials', quotes.map(q => q.id).join(',')],
    queryFn: async () => {
      if (!quotes.length) return [];
      const quoteIds = quotes.map(q => q.id);
      return base44.entities.MaterialLineItem.filter({ quote_id: { $in: quoteIds } }, '-created_date', 5000);
    },
    enabled: quotes.length > 0,
  });

  const { data: materialOrders = [], isLoading: loadingPOs } = useQuery({
    queryKey: ['materialOrders'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 2000),
  });

  const { data: standalonePOLineItems = [] } = useQuery({
    queryKey: ['standalonePOLineItems', materialOrders.map(p => p.id).join(',')],
    queryFn: async () => {
      if (!materialOrders.length) return [];
      const standaloneIds = materialOrders.filter(p => !p.quote_id).map(p => p.id);
      if (!standaloneIds.length) return [];
      return base44.entities.MaterialLineItem.filter({ material_order_id: { $in: standaloneIds } }, '-created_date', 2000);
    },
    enabled: materialOrders.length > 0,
  });

  const { data: vendors = [] } = useQuery({
    queryKey: ['vendors'],
    queryFn: () => base44.entities.Vendor.list('name', 200),
  });

  const { data: storeCatalog = [] } = useQuery({
    queryKey: ['storeCatalog'],
    queryFn: () => base44.entities.StoreCatalog.list('store_number', 500),
  });

  const { data: quoteReports = [] } = useQuery({
    queryKey: ['quoteReports-materialOrders'],
    queryFn: () => base44.entities.QuoteReport.list(null, 500),
  });

  const { data: quoteComments = [] } = useQuery({
    queryKey: ['quoteComments-materialOrders'],
    queryFn: () => base44.entities.QuoteComment.list('-created_date', 2000),
  });

  const quoteCommentsByQuote = useMemo(() => {
    const map = {};
    quoteComments.forEach(c => {
      if (!map[c.quote_id]) map[c.quote_id] = [];
      map[c.quote_id].push(c);
    });
    return map;
  }, [quoteComments]);

  const payment1ByQuote = useMemo(() => {
    const map = {};
    quoteReports.forEach(r => { map[r.quote_id] = r; });
    return map;
  }, [quoteReports]);

  const vendorMap = useMemo(() => {
    const map = {};
    vendors.forEach(v => { map[v.id] = v; if (v.name) map[v.name] = v; });
    return map;
  }, [vendors]);

  // Resolves the vendor to show on a standalone PO: an explicit dialog selection wins,
  // otherwise derive it from the material line items' stamped vendor info.
  const resolveStandaloneVendor = (po, poMats, selectedVendor) => {
    if (selectedVendor) return selectedVendor;
    // Prefer the vendor saved on the PO record (set in MaterialOrderEdit) so a
    // vendor change there is reflected on the printed/sent PO immediately.
    if (po?.vendor_name) {
      return vendorMap[po.vendor_name] || { name: po.vendor_name, email: po?.vendor_email || null, phone: null, contact_person: null, address: null };
    }
    const withVendor = (poMats || []).find(m => m.vendor_id || m.vendor_name);
    if (!withVendor) return null;
    return vendorMap[withVendor.vendor_id] || vendorMap[withVendor.vendor_name] || (withVendor.vendor_name ? { name: withVendor.vendor_name, phone: null, email: null, contact_person: null } : null);
  };

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.MaterialOrder.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      toast.success('Purchase order deleted');
    },
  });

  const updatePOStatus = async (poId, status) => {
    await base44.entities.MaterialOrder.update(poId, { status });
    queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
    toast.success('Status updated');
  };

  const updateQuoteStatus = async (quoteId, status) => {
    await base44.entities.Quote.update(quoteId, { status });
    queryClient.invalidateQueries({ queryKey: ['allQuotes', user?.email] });
    toast.success('Quote status updated');
  };

  const saveComments = async (poId, comments) => {
    await base44.entities.MaterialOrder.update(poId, { comments });
    queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
  };

  const isLoading = loadingQuotes || loadingMaterials || loadingPOs;

  const groupedMaterials = useMemo(() => {
    const groups = {};
    materials.forEach(m => {
      if (!groups[m.quote_id]) groups[m.quote_id] = [];
      groups[m.quote_id].push(m);
    });
    return groups;
  }, [materials]);

  const renoTypes = useMemo(() => {
    const types = new Set(quotes.map(q => q.renovation_type).filter(Boolean));
    return Array.from(types).sort();
  }, [quotes]);

  const storeOptions = useMemo(() => {
    const stores = new Set(quotes.filter(q => q.store_name).map(q => q.store_name));
    return Array.from(stores).sort();
  }, [quotes]);

  const districtOptions = useMemo(() => {
    const districts = new Set(quotes.filter(q => q.district).map(q => q.district));
    return Array.from(districts).sort();
  }, [quotes]);

  const salesRepOptions = useMemo(() => {
    const reps = new Set(quotes.filter(q => q.sales_rep_name).map(q => q.sales_rep_name));
    return Array.from(reps).sort();
  }, [quotes]);

  const activeFilterCount = [filterStore, filterDistrict, filterSalesRep, filterDelivery, filterOnlineStatus, filterAddOn]
    .filter(f => f !== 'All').length;

  const quoteToPayment = useMemo(() => {
    const map = {};
    quotes.forEach(q => {
      map[q.quote_number] = payment1ByQuote[q.id];
    });
    return map;
  }, [quotes, payment1ByQuote]);

  const filteredQuotes = useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const weekFromNow = new Date(today); weekFromNow.setDate(today.getDate() + 7);

    let list = quotes
      .filter(q => groupedMaterials[q.id]?.length > 0)
      .filter(q => {
        const matchPayment = showAllSoldJobs || (payment1ByQuote[q.id]?.payment_1_verified === true);
        const matchSearch = !search ||
          q.quote_number?.toLowerCase().includes(search.toLowerCase()) ||
          q.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
          q.store_name?.toLowerCase().includes(search.toLowerCase()) ||
          q.sales_rep_name?.toLowerCase().includes(search.toLowerCase());
        const matchStatus = filterStatus === 'All' || filterStatus === 'Sold' || q.status === filterStatus;
        const matchReno = filterRenoType === 'All' || q.renovation_type === filterRenoType;
        const matchStore = filterStore === 'All' || q.store_name === filterStore;
        const matchDistrict = filterDistrict === 'All' || q.district === filterDistrict;
        const matchRep = filterSalesRep === 'All' || q.sales_rep_name === filterSalesRep;
        const quoteAddOnType = getAddOnType(q);
        const matchAddOn = filterAddOn === 'All' ||
          (filterAddOn === 'standard' && !quoteAddOnType) ||
          (filterAddOn === 'add_on' && !!quoteAddOnType) ||
          (filterAddOn === 'afs' && quoteAddOnType === 'afs') ||
          (filterAddOn === 'credit' && quoteAddOnType === 'credit') ||
          (filterAddOn === 'addon' && quoteAddOnType === 'addon');

        // Online order status filter — quote must have at least one matching item
        const mats = groupedMaterials[q.id] || [];
        const matchOnline = filterOnlineStatus === 'All' ||
          mats.some(m => m.online_order_status === filterOnlineStatus);

        // Delivery date filter (based on quote site_visit_date as proxy, or material ETAs)
        let matchDelivery = true;
        if (filterDelivery !== 'All') {
          const etaDates = mats.filter(m => m.eta).map(m => new Date(m.eta));
          if (filterDelivery === 'this_week') {
            matchDelivery = etaDates.some(d => d >= today && d <= weekFromNow);
          } else if (filterDelivery === 'overdue') {
            matchDelivery = etaDates.some(d => d < today);
          } else if (filterDelivery === 'no_eta') {
            matchDelivery = mats.some(m => m.source === 'Online' && !m.eta);
          }
        }

        return matchPayment && matchSearch && matchStatus && matchReno && matchStore && matchDistrict && matchRep && matchOnline && matchDelivery && matchAddOn;
      });

    list.sort((a, b) => {
      if (sortBy === 'date_desc') return new Date(b.created_date) - new Date(a.created_date);
      if (sortBy === 'date_asc') return new Date(a.created_date) - new Date(b.created_date);
      if (sortBy === 'customer_asc') return (a.customer_name || '').localeCompare(b.customer_name || '');
      if (sortBy === 'customer_desc') return (b.customer_name || '').localeCompare(a.customer_name || '');
      if (sortBy === 'total_desc') {
        const aT = (groupedMaterials[a.id] || []).reduce((s, m) => s + (m.total_allowance || 0), 0);
        const bT = (groupedMaterials[b.id] || []).reduce((s, m) => s + (m.total_allowance || 0), 0);
        return bT - aT;
      }
      if (sortBy === 'total_asc') {
        const aT = (groupedMaterials[a.id] || []).reduce((s, m) => s + (m.total_allowance || 0), 0);
        const bT = (groupedMaterials[b.id] || []).reduce((s, m) => s + (m.total_allowance || 0), 0);
        return aT - bT;
      }
      return 0;
    });

    return list;
  }, [quotes, groupedMaterials, search, filterStatus, filterRenoType, filterStore, filterDistrict, filterSalesRep, filterDelivery, filterOnlineStatus, sortBy, showAllSoldJobs, payment1ByQuote, filterAddOn]);

  const allStandalonePOs = useMemo(() => {
    // Exclude POs whose order_number matches a quote that is already shown in the quote materials list above
    const quoteNumbersInList = new Set(quotes.map(q => q.quote_number).filter(Boolean));
    return materialOrders.filter(po => !quoteNumbersInList.has(po.order_number));
  }, [materialOrders, quotes]);

  const filteredStandalonePOs = useMemo(() => {
    return allStandalonePOs.filter(po => filterPOStatus === 'All' || po.status === filterPOStatus);
  }, [allStandalonePOs, filterPOStatus]);

  // Add-on material orders — sold quotes flagged as AFS / Credit / Add-on (A+)
  // that have material line items. Independent of the Job-Materials filters so
  // the Add-Ons tab always reflects every add-on job regardless of the search
  // / status selections last applied on the Job Materials tab.
  const addonQuotes = useMemo(() => {
    return quotes
      .filter(q => getAddOnType(q) && groupedMaterials[q.id]?.length > 0)
      .filter(q => showAllSoldJobs || payment1ByQuote[q.id]?.payment_1_verified === true)
      .sort((a, b) => new Date(b.created_date) - new Date(a.created_date));
  }, [quotes, groupedMaterials, showAllSoldJobs, payment1ByQuote]);

  // Add-on quotes grouped by their parent quote id (for nested rendering).
  const childAddonsByParent = useMemo(() => {
    const m = {};
    quotes.forEach((q) => {
      if (getAddOnType(q) && q.parent_quote_id) {
        (m[q.parent_quote_id] = m[q.parent_quote_id] || []).push(q);
      }
    });
    return m;
  }, [quotes]);

  // Top-level jobs: when grouping, add-on quotes fold under their parent and are
  // not rendered as standalone cards; flattening re-surfaces them.
  const topLevelQuotes = useMemo(
    () => (groupByParent ? filteredQuotes.filter((q) => !getAddOnType(q)) : filteredQuotes),
    [filteredQuotes, groupByParent]
  );
  const paginatedTopQuotes = useMemo(() => topLevelQuotes.slice(0, page * PAGE_SIZE), [topLevelQuotes, page]);
  const hasMoreTop = topLevelQuotes.length > page * PAGE_SIZE;

  const overdueIncompleteCount = useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return materialOrders.filter(po => {
      if (po.status !== 'Incomplete') return false;
      const poMats = materials.filter(m => m.material_order_id === po.id);
      return poMats.some(m => {
        if (m.source !== 'Online' || !m.eta) return false;
        const etaDate = new Date(m.eta);
        return !isNaN(etaDate) && etaDate < today;
      });
    }).length;
  }, [materialOrders, materials]);

  const overdueDeliveryPOs = useMemo(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    return materialOrders.filter(po => {
      if (po.materials_arrived_date) return false;
      if (!po.delivery_date) return false;
      const d = new Date(po.delivery_date); d.setHours(0, 0, 0, 0);
      return d < today;
    }).sort((a, b) => new Date(a.delivery_date) - new Date(b.delivery_date));
  }, [materialOrders]);

  const grandTotal = useMemo(() => {
    return filteredQuotes.reduce((sum, q) => sum + (groupedMaterials[q.id] || []).reduce((s, m) => s + (m.total_allowance || 0), 0), 0);
  }, [filteredQuotes, groupedMaterials]);

  const paginatedQuotes = useMemo(() => filteredQuotes.slice(0, page * PAGE_SIZE), [filteredQuotes, page]);
  const hasMore = filteredQuotes.length > page * PAGE_SIZE;

  const toggleSelect = (id) => {
    setSelectedIds(prev => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });
  };

  const toggleSelectArrivedPO = (id) => {
    setSelectedArrivedPOs(prev => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });
  };

  const notifySchedulingOfArrival = async () => {
    if (selectedArrivedPOs.size === 0) return;
    setNotifyingScheduling(true);
    try {
      const result = await base44.functions.invoke('notifySchedulingMaterialsArrived', { material_order_ids: Array.from(selectedArrivedPOs) });
      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      setSelectedArrivedPOs(new Set());
      toast.success(`Notified scheduling for ${result.data.notifiedCount} order${result.data.notifiedCount !== 1 ? 's' : ''}`);
    } catch { toast.error('Failed to notify scheduling'); } finally { setNotifyingScheduling(false); }
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === paginatedTopQuotes.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(paginatedTopQuotes.map(q => q.id)));
    }
  };

  const sendPOEmail = async (toEmail, ccEmails, message, selectedStore, selectedVendor, customerAddress) => {
    const po = sendDialogPORef.current;
    if (!po) return;
    setSendDialogPO(null);
    setSendingEmail(po.id);
    try {
      const poMaterials = standalonePOLineItems.filter(m => m.material_order_id === po.id);
      const effectiveVendor = resolveStandaloneVendor(po, poMaterials, selectedVendor);
      const storeLabel = selectedStore ? ` — Store #${selectedStore.store_number} ${selectedStore.store_name}` : '';
      const messageBlock = message ? `<p style="background:#f8f9fa;border-left:3px solid #F26522;padding:10px 14px;margin:16px 0;font-style:italic;color:#444">${message}</p>` : '';
      const storeBlock = selectedStore ? `<p><strong>Store:</strong> #${selectedStore.store_number} — ${selectedStore.store_name}${selectedStore.district ? ` (${selectedStore.district})` : ''}</p>` : '';
      const vendorBlock = effectiveVendor ? `<p><strong>Vendor:</strong> ${effectiveVendor.name}${effectiveVendor.contact_person ? ` — ${effectiveVendor.contact_person}` : ''}${effectiveVendor.phone ? ` &middot; ${effectiveVendor.phone}` : ''}${effectiveVendor.email ? ` &middot; ${effectiveVendor.email}` : ''}</p>` : '';
      const body = `<p>Please find the attached Purchase Order <strong>${po.order_number}</strong> for <strong>${po.customer_name}</strong>.</p>${vendorBlock}${storeBlock}${messageBlock}<p>Best regards,<br/>Tri Coast Renovations<br/>+1 (888) 510-7366</p>`;
      const effectiveStoreNumber = selectedStore?.store_number || po.target_store_number;
      const poHtml = buildPOHtml(
        { quote_number: po.order_number, customer_name: po.customer_name, customer_address: customerAddress != null ? customerAddress : po.customer_address, order_date: po.order_date, store_number: effectiveStoreNumber },
        poMaterials,
        selectedStore,
        effectiveVendor,
        po.brand || 'TriCoast'
      );
      const recipients = [toEmail, ...ccEmails].filter(Boolean);
      // Persist the selected/resolved vendor on the standalone PO so its name
      // shows on the card — do this BEFORE sending so a send failure won't lose it.
      if (effectiveVendor) {
        try {
          await base44.entities.MaterialOrder.update(po.id, { vendor_name: effectiveVendor.name, vendor_email: effectiveVendor.email || '' });
          queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
        } catch { /* non-fatal */ }
      }
      // Subject pairs the customer name directly with the PO number so vendors
      // can identify which job the PO belongs to at a glance.
      await base44.functions.invoke('sendPOEmail', { to: recipients, subject: `Purchase Order ${po.order_number} — ${po.customer_name}${storeLabel} from Tri Coast Renovations`, body, po_html: poHtml, po_filename: `${po.order_number}.pdf`, quote_number: po.order_number, customer_name: po.customer_name });
      // Stamp the sent standalone PO line items + mark the PO-level send date.
      const sentIds = poMaterials.map(m => m.id).filter(Boolean);
      if (sentIds.length > 0) {
        const now = new Date().toISOString();
        try {
          await base44.entities.MaterialLineItem.bulkUpdate(sentIds.map(id => ({ id, po_sent_date: now, po_sent_to: toEmail || '' })));
        } catch { /* non-fatal */ }
      }
      try {
        await base44.entities.MaterialOrder.update(po.id, { po_email_sent_date: new Date().toISOString().split('T')[0] });
        queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
        queryClient.invalidateQueries({ queryKey: ['purchasing-checklist-orders'] });
        queryClient.invalidateQueries({ queryKey: ['purchasing-checklist-line-items'] });
      } catch { /* non-fatal */ }
      toast.success(`PO sent to ${recipients.join(', ')}`);
    } catch { toast.error('Failed to send PO'); } finally { setSendingEmail(null); }
  };

  const buildPOHtml = (q, mats, storeInfo = null, vendor = null, brand = 'TriCoast') => {
    const b = getPOBrand(brand);
    const totalAllowance = mats.reduce((s, m) => s + ((m.unit_price || 0) * (m.quantity || 1)), 0);
    const rows = mats.map((m, i) => `<tr style="background:${i%2===0?'white':'#f8f9fa'}"><td style="padding:8px 12px;font-size:12px;border-bottom:1px solid #eee;font-weight:500">${m.material}</td><td style="padding:8px 12px;font-size:11px;border-bottom:1px solid #eee;font-family:monospace;color:#555">${m.sku||'—'}</td><td style="padding:8px 12px;font-size:11px;border-bottom:1px solid #eee;color:#555">${m.store||'—'}</td><td style="padding:8px 12px;font-size:11px;color:#666;border-bottom:1px solid #eee">${m.description||''}</td><td style="padding:8px 12px;font-size:12px;text-align:center;border-bottom:1px solid #eee">${m.quantity}<span style="font-size:10px;color:#888;margin-left:2px">${m.qty_unit || 'Each'}</span></td><td style="padding:8px 12px;font-size:12px;text-align:right;border-bottom:1px solid #eee">$${(m.unit_price||0).toFixed(2)}</td><td style="padding:8px 12px;font-size:12px;text-align:right;border-bottom:1px solid #eee">$${(m.material_allowance||0).toFixed(2)}</td><td style="padding:8px 12px;font-size:12px;text-align:right;border-bottom:1px solid #eee;font-weight:600">$${((m.unit_price||0)*(m.quantity||1)).toFixed(2)}</td></tr>`).join('');
    const storeLine = storeInfo ? `Store #: ${storeInfo.store_number} — ${storeInfo.store_name}${storeInfo.district ? ` (${storeInfo.district})` : ''}` : (q.store_number ? `Store #: ${q.store_number}` : '');
    const vendorLines = vendor ? `<p style="font-size:11px;color:#444;margin:4px 0 0"><strong>Vendor:</strong> ${vendor.name}</p>${vendor.address?`<p style="font-size:11px;color:#666;margin:1px 0">${vendor.address}</p>`:''}${vendor.contact_person?`<p style="font-size:11px;color:#666;margin:1px 0">Attn: ${vendor.contact_person}</p>`:''}${vendor.phone?`<p style="font-size:11px;color:#666;margin:1px 0">Tel: ${vendor.phone}</p>`:''}${vendor.email?`<p style="font-size:11px;color:#666;margin:1px 0">${vendor.email}</p>`:''}` : (storeLine ? `<p style="font-size:11px;color:#888;margin:4px 0 0">${storeLine}</p>` : '');
    return `<div style="font-family:'Inter',-apple-system,sans-serif;color:#1a1a2e;font-size:12px;margin-bottom:48px"><div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px;border-bottom:3px solid ${b.accent};padding-bottom:16px"><div>${getPOBrandHeaderHtml(brand, { poTypeLabel: 'Finished Materials PO' })}</div><div style="text-align:right"><p style="font-size:12px;font-weight:600;margin:0">${q.quote_number}</p><p style="font-size:11px;color:#666;margin:2px 0">${q.customer_name}</p>${q.customer_address?`<p style="font-size:11px;color:#666;margin:2px 0">${q.customer_address}</p>`:''}${q.quote_date?`<p style="font-size:11px;color:#888;margin:2px 0">${format(new Date(q.quote_date),'MMM d, yyyy')}</p>`:''}${vendorLines}</div></div><table style="width:100%;border-collapse:collapse;margin-bottom:16px"><thead><tr><th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">Material</th><th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">SKU</th><th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">Store</th><th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">Description</th><th style="background:#1B2A4A;color:white;text-align:center;padding:8px 12px;font-size:11px">Qty / Unit</th><th style="background:#1B2A4A;color:white;text-align:right;padding:8px 12px;font-size:11px">Unit Price</th><th style="background:#1B2A4A;color:white;text-align:right;padding:8px 12px;font-size:11px">Allowance</th><th style="background:#1B2A4A;color:white;text-align:right;padding:8px 12px;font-size:11px">Total</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td colspan="7" style="padding:10px 12px;font-weight:700;background:#1B2A4A;color:white;font-size:12px">Total</td><td style="padding:10px 12px;text-align:right;font-weight:700;background:#1B2A4A;color:white;font-size:12px">$${totalAllowance.toFixed(2)}</td></tr></tfoot></table></div>`;
  };

  const handleBatchSend = async (toEmail, ccEmails) => {
    setShowBatchDialog(false);
    setBatchSending(true);
    const selectedQuotes = paginatedQuotes.filter(q => selectedIds.has(q.id));
    let sent = 0;
    for (const q of selectedQuotes) {
      const mats = (groupedMaterials[q.id] || []).filter(m => m.material);
      const poHtml = buildPOHtml(q, mats);
      const body = `<p style="font-family:sans-serif;font-size:14px;color:#333">Please find the Finished Materials Purchase Order for quote <strong>${q.quote_number}</strong> — <strong>${q.customer_name}</strong> below.</p>${poHtml}<p style="font-family:sans-serif;font-size:13px;color:#555">Best regards,<br/>Tri Coast Renovations</p>`;
      const recipients = [toEmail, ...ccEmails].filter(Boolean);
      await base44.functions.invoke('sendPOEmail', { to: recipients, subject: `Finished Materials PO — ${q.quote_number} (${q.customer_name})`, body, quote_number: q.quote_number, customer_name: q.customer_name });
      // Stamp the sent line items for this quote (full finished PO send).
      const bSentIds = mats.map(m => m.id).filter(Boolean);
      if (bSentIds.length > 0) {
        const now = new Date().toISOString();
        try { await base44.entities.MaterialLineItem.bulkUpdate(bSentIds.map(id => ({ id, po_sent_date: now, po_sent_to: toEmail || '' }))); } catch { /* non-fatal */ }
      }
      sent++;
    }
    queryClient.invalidateQueries({ queryKey: ['allMaterials'] });
    queryClient.invalidateQueries({ queryKey: ['purchasing-checklist-line-items'] });
    setBatchSending(false);
    setSelectedIds(new Set());
    toast.success(`Sent ${sent} PO${sent !== 1 ? 's' : ''}`);
  };

  const exportCSV = () => {
    const headers = ['Quote #', 'Customer', 'Store', 'Reno Type', 'Status', 'Material', 'SKU', 'Qty', 'Unit Price', 'Allowance', 'Total Allowance', 'Description'];
    const rows = [];
    filteredQuotes.forEach(q => {
      (groupedMaterials[q.id] || []).forEach(m => {
        rows.push([q.quote_number, q.customer_name, q.store_name, q.renovation_type, q.status, m.material, m.sku, m.quantity || 1, (m.unit_price || 0).toFixed(2), (m.material_allowance || 0).toFixed(2), (m.total_allowance || 0).toFixed(2), m.description]);
      });
    });
    const csv = [headers.map(h => `"${h}"`).join(','), ...rows.map(r => r.map(v => `"${v ?? ''}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `material-orders-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>

      {/* Duplicate PO Alert */}
      {!isLoading && <PODuplicateAlert materialOrders={materialOrders} />}

      {/* Orders by Store */}
      {!isLoading && (
        <div className="mb-6">
          <Card className="p-4">
            <button className="flex items-center justify-between w-full text-left" onClick={() => setStoreTableCollapsed(c => !c)}>
              <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Orders by Store</div>
              {storeTableCollapsed ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronUp className="w-4 h-4 text-muted-foreground" />}
            </button>
            {!storeTableCollapsed && (() => {
              const allDistricts = ['All', ...new Set(quotes.filter(q => groupedMaterials[q.id]?.length > 0 && q.district).map(q => q.district))].sort();
              const storeMap = {};
              quotes.filter(q => groupedMaterials[q.id]?.length > 0).forEach(q => {
                if (storeDistrictFilter !== 'All' && q.district !== storeDistrictFilter) return;
                const key = q.store_name ? `${q.store_name}${q.store_number ? ' #' + q.store_number : ''}` : 'No Store';
                if (!storeMap[key]) storeMap[key] = { count: 0, total: 0 };
                storeMap[key].count += 1;
                storeMap[key].total += (groupedMaterials[q.id] || []).reduce((s, m) => s + (m.total_allowance || 0), 0);
              });
              return (
                <div className="mt-3">
                  {allDistricts.length > 2 && (
                    <div className="flex flex-wrap gap-1.5 mb-3">
                      {allDistricts.map(d => (
                        <button
                          key={d}
                          onClick={() => setStoreDistrictFilter(d)}
                          className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all ${storeDistrictFilter === d ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
                        >
                          {d}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {Object.entries(storeMap).sort((a, b) => b[1].total - a[1].total).map(([store, { count, total }]) => (
                      <div key={store} className="flex items-center justify-between">
                        <span className="text-sm text-foreground truncate max-w-[55%]" title={store}>{store}</span>
                        <div className="flex items-center gap-3 text-sm shrink-0">
                          <span className="text-muted-foreground">{count} order{count !== 1 ? 's' : ''}</span>
                          <span className="font-semibold">${total.toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                        </div>
                      </div>
                    ))}
                    {Object.keys(storeMap).length === 0 && (
                      <p className="text-xs text-muted-foreground text-center py-4">No orders for this district.</p>
                    )}
                  </div>
                </div>
              );
            })()}
          </Card>
        </div>
      )}

      {/* ETA Timeline */}
      {!isLoading && (
        <MaterialETATimeline materials={materials} quotes={quotes} />
      )}

      {/* Sub-tabs: Job Materials vs Standalone POs */}
      {!isSalesRep && (
        <div className="flex gap-1 border-b mb-5">
          <button
            onClick={() => setSubTab('jobs')}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap ${
              subTab === 'jobs'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground hover:border-muted-foreground/40'
            }`}
          >
            <Package className="w-4 h-4" /> Job Materials
            <span className="text-xs opacity-70">({filteredQuotes.length})</span>
          </button>
          <button
            onClick={() => setSubTab('standalone')}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap ${
              subTab === 'standalone'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground hover:border-muted-foreground/40'
            }`}
          >
            <FileText className="w-4 h-4" /> Standalone POs
            <span className="text-xs opacity-70">({allStandalonePOs.length})</span>
          </button>
          <button
            onClick={() => setSubTab('addons')}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors whitespace-nowrap ${
              subTab === 'addons'
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground hover:border-muted-foreground/40'
            }`}
          >
            <Layers className="w-4 h-4" /> Add-Ons
            <span className="text-xs opacity-70">({addonQuotes.length})</span>
          </button>
        </div>
      )}

      {/* Filters */}
      <Card className={`p-4 mb-6 ${subTab === 'jobs' ? '' : 'hidden'}`}>
        {/* Primary filters row */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3">
          <div className="relative flex-1 sm:flex-[2] min-w-[240px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Search by quote, customer, store, or rep..." value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} className="pl-9" />
          </div>
          <Select value={showAllSoldJobs ? 'all' : 'p1'} onValueChange={v => { setShowAllSoldJobs(v === 'all'); setPage(1); }}>
            <SelectTrigger className="w-full sm:w-48"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="p1">P1 Verified Only</SelectItem>
              <SelectItem value="all">All Sold Jobs</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filterStatus} onValueChange={v => { setFilterStatus(v); setPage(1); }}>
            <SelectTrigger className="w-full sm:w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="All">All Status</SelectItem>
              <SelectItem value="Sold">Sold</SelectItem>
              <SelectItem value="Sold Paid in Full">Sold Paid in Full</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filterRenoType} onValueChange={v => { setFilterRenoType(v); setPage(1); }}>
            <SelectTrigger className="w-full sm:w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="All">All Reno Types</SelectItem>
              {renoTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={sortBy} onValueChange={setSortBy}>
            <SelectTrigger className="w-full sm:w-48">
              <ArrowUpDown className="w-3.5 h-3.5 mr-1.5 opacity-50" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="date_desc">Newest First</SelectItem>
              <SelectItem value="date_asc">Oldest First</SelectItem>
              <SelectItem value="customer_asc">Customer A–Z</SelectItem>
              <SelectItem value="customer_desc">Customer Z–A</SelectItem>
              <SelectItem value="total_desc">Highest Total</SelectItem>
              <SelectItem value="total_asc">Lowest Total</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filterAddOn} onValueChange={v => { setFilterAddOn(v); setPage(1); }}>
            <SelectTrigger className="w-full sm:w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="All">All Job Types</SelectItem>
              <SelectItem value="standard">Standard Jobs</SelectItem>
              <SelectItem value="add_on">All Add-ons</SelectItem>
              <SelectItem value="afs">AFS Only</SelectItem>
              <SelectItem value="credit">Credit (CR) Only</SelectItem>
              <SelectItem value="addon">Add-on (A+) Only</SelectItem>
            </SelectContent>
          </Select>
          <Button onClick={exportCSV} variant="outline" className="gap-2"><Download className="w-4 h-4" /> Export CSV</Button>
        </div>

        {/* Advanced filters toggle */}
        <div className="mt-3 pt-3 border-t">
          <button
            onClick={() => setShowAdvancedFilters(f => !f)}
            className="flex items-center gap-2 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            {showAdvancedFilters ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            Advanced Filters
            {activeFilterCount > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded-full bg-primary text-primary-foreground text-xs font-semibold">{activeFilterCount}</span>
            )}
          </button>
          {showAdvancedFilters && (
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {/* Store */}
              <Select value={filterStore} onValueChange={v => { setFilterStore(v); setPage(1); }}>
                <SelectTrigger><SelectValue placeholder="All Stores" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Stores</SelectItem>
                  {storeOptions.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
              {/* District */}
              <Select value={filterDistrict} onValueChange={v => { setFilterDistrict(v); setPage(1); }}>
                <SelectTrigger><SelectValue placeholder="All Districts" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Districts</SelectItem>
                  {districtOptions.map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                </SelectContent>
              </Select>
              {/* Sales Rep */}
              <Select value={filterSalesRep} onValueChange={v => { setFilterSalesRep(v); setPage(1); }}>
                <SelectTrigger><SelectValue placeholder="All Sales Reps" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Sales Reps</SelectItem>
                  {salesRepOptions.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
              {/* Delivery / ETA window */}
              <Select value={filterDelivery} onValueChange={v => { setFilterDelivery(v); setPage(1); }}>
                <SelectTrigger><SelectValue placeholder="Delivery Window" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Delivery Dates</SelectItem>
                  <SelectItem value="this_week">ETA This Week</SelectItem>
                  <SelectItem value="overdue">ETA Overdue</SelectItem>
                  <SelectItem value="no_eta">Missing ETA</SelectItem>
                </SelectContent>
              </Select>
              {/* Online order status */}
              <Select value={filterOnlineStatus} onValueChange={v => { setFilterOnlineStatus(v); setPage(1); }}>
                <SelectTrigger><SelectValue placeholder="Online Order Status" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Online Status</SelectItem>
                  <SelectItem value="Ordered">Ordered</SelectItem>
                  <SelectItem value="Shipped">Shipped</SelectItem>
                  <SelectItem value="Delivered">Delivered</SelectItem>
                </SelectContent>
              </Select>
              {activeFilterCount > 0 && (
                <button
                  onClick={() => { setFilterStore('All'); setFilterDistrict('All'); setFilterSalesRep('All'); setFilterDelivery('All'); setFilterOnlineStatus('All'); setFilterAddOn('All'); setPage(1); }}
                  className="text-xs text-destructive hover:text-destructive/80 text-left col-span-full"
                >
                  Clear advanced filters
                </button>
              )}
            </div>
          )}
        </div>
      </Card>

      {/* Batch Actions */}
      {!isSalesRep && selectedIds.size > 0 && subTab === 'jobs' && (
        <div className="flex items-center gap-3 mb-4 p-3 bg-primary/5 border border-primary/20 rounded-lg">
          <span className="text-sm font-medium">{selectedIds.size} selected</span>
          <Button size="sm" variant="outline" onClick={() => setShowBatchDialog(true)} disabled={batchSending} className="gap-1.5">
            {batchSending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            {batchSending ? 'Sending...' : 'Send Selected POs'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set())} className="text-muted-foreground">Clear</Button>
        </div>
      )}

      {subTab !== 'jobs' ? null : isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filteredQuotes.length === 0 ? (
        <Card className="p-12 text-center">
          <Package className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">No material orders found</p>
        </Card>
      ) : (
        <>
          <div className="flex items-center justify-between mb-3 px-1 gap-2">
            {!isSalesRep && paginatedTopQuotes.length > 0 ? (
              <div className="flex items-center gap-2">
                <Checkbox checked={selectedIds.size === paginatedTopQuotes.length && paginatedTopQuotes.length > 0} onCheckedChange={toggleSelectAll} />
                <span className="text-sm text-muted-foreground">Select all visible ({paginatedTopQuotes.length})</span>
              </div>
            ) : <span />}
            <button
              onClick={() => setGroupByParent(v => !v)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${groupByParent ? 'bg-primary/10 text-primary border-primary/30' : 'bg-card border-border text-muted-foreground hover:border-primary/40'}`}
              title="When on, add-on / AFS quotes nest under their parent quote card"
            >
              {groupByParent ? '✓ ' : ''}Group add-ons under parent
            </button>
          </div>
          <div className="space-y-2">
            {paginatedTopQuotes.map(quote => {
              const childAddons = groupByParent
                ? (childAddonsByParent[quote.id] || []).filter(cq => filteredQuotes.some(fq => fq.id === cq.id))
                : [];
              return (
                <div key={quote.id} className="space-y-2">
                  <QuoteMaterialCard
                    quote={quote}
                    materials={groupedMaterials[quote.id] || []}
                    selected={selectedIds.has(quote.id)}
                    onSelect={() => toggleSelect(quote.id)}
                    isSalesRep={isSalesRep}
                    isPurchasing={isPurchasing}
                    onQuoteStatusChange={updateQuoteStatus}
                    materialOrders={materialOrders}
                    allPoMaterials={materials}
                    vendorMap={vendorMap}
                    vendors={vendors}
                    stores={storeCatalog}
                    quoteReport={payment1ByQuote[quote.id]}
                    currentUser={user}
                    onSaveComments={saveComments}
                    quoteComments={quoteCommentsByQuote[quote.id] || []}
                    onCommentOpen={openComments}
                  />
                  {childAddons.map(cq => (
                    <div key={cq.id} className="ml-6 border-l-2 border-l-primary/30 pl-3">
                      <QuoteMaterialCard
                        quote={cq}
                        materials={groupedMaterials[cq.id] || []}
                        selected={selectedIds.has(cq.id)}
                        onSelect={() => toggleSelect(cq.id)}
                        isSalesRep={isSalesRep}
                        isPurchasing={isPurchasing}
                        onQuoteStatusChange={updateQuoteStatus}
                        materialOrders={materialOrders}
                        allPoMaterials={materials}
                        vendorMap={vendorMap}
                        vendors={vendors}
                        stores={storeCatalog}
                        quoteReport={payment1ByQuote[cq.id]}
                        currentUser={user}
                        onSaveComments={saveComments}
                        quoteComments={quoteCommentsByQuote[cq.id] || []}
                        onCommentOpen={openComments}
                      />
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
          {hasMoreTop && (
            <div className="flex justify-center mt-6">
              <Button variant="outline" onClick={() => setPage(p => p + 1)}>
                Load More ({topLevelQuotes.length - paginatedTopQuotes.length} remaining)
              </Button>
            </div>
          )}
        </>
      )}

      {/* Overdue Deliveries Banner */}
      {!isSalesRep && !isLoading && overdueDeliveryPOs.length > 0 && subTab === 'jobs' && (
        <div className="mt-8 mb-4 rounded-lg border border-red-300 bg-red-50 px-4 py-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-red-800">
                {overdueDeliveryPOs.length} overdue deliver{overdueDeliveryPOs.length !== 1 ? 'ies' : 'y'} — delivery date passed, not yet marked arrived
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {overdueDeliveryPOs.map(po => (
                  <Link
                    key={po.id}
                    to={`/material-order-edit/${po.id}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-100 border border-red-200 text-xs font-medium text-red-800 hover:bg-red-200 transition-colors"
                  >
                    <span className="font-semibold">{po.order_number}</span>
                    <span className="text-red-600">·</span>
                    <span>{po.customer_name}</span>
                    <span className="text-red-500">· was {format(new Date(po.delivery_date), 'MMM d')}</span>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Standalone POs */}
      {!isSalesRep && allStandalonePOs.length > 0 && subTab === 'standalone' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 mt-10 mb-4">
            <h2 className="text-lg font-semibold">Standalone Purchase Orders</h2>
            <div className="flex gap-1.5">
              {['All', 'Incomplete', 'Complete'].map(s => (
                <button
                  key={s}
                  onClick={() => setFilterPOStatus(s)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${filterPOStatus === s ? 'bg-secondary text-secondary-foreground shadow-sm' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
                >
                  {s} <span className="ml-1 opacity-60">{s === 'All' ? allStandalonePOs.length : allStandalonePOs.filter(p => p.status === s).length}</span>
                </button>
              ))}
            </div>
          </div>

          {selectedArrivedPOs.size > 0 && (
            <div className="flex items-center gap-3 mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
              <span className="text-sm font-medium text-emerald-900">{selectedArrivedPOs.size} order{selectedArrivedPOs.size !== 1 ? 's' : ''} ready to notify</span>
              <Button size="sm" onClick={notifySchedulingOfArrival} disabled={notifyingScheduling} className="gap-1.5 bg-emerald-600 hover:bg-emerald-700">
                {notifyingScheduling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bell className="w-3.5 h-3.5" />}
                {notifyingScheduling ? 'Notifying...' : 'Notify Scheduling'}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSelectedArrivedPOs(new Set())} className="text-muted-foreground">Clear</Button>
            </div>
          )}

          <div className="space-y-2">
            {filteredStandalonePOs.map(po => {
              const poQuote = quotes.find(q => q.quote_number === po.order_number);
              const poReport = poQuote ? payment1ByQuote[poQuote.id] : null;
              return (
                <StandalonePOCard
                  key={po.id}
                  po={po}
                  poMaterials={standalonePOLineItems.filter(m => m.material_order_id === po.id)}
                  onSend={(po) => { sendDialogPORef.current = po; setSendDialogPO(po); }}
                  onDelete={async (id) => { setDeletingId(id); await deleteMutation.mutateAsync(id); setDeletingId(null); }}
                  onStatusChange={updatePOStatus}
                  isPurchasing={isPurchasing}
                  sendingEmail={sendingEmail}
                  deletingId={deletingId}
                  vendorMap={vendorMap}
                  buildPOHtml={buildPOHtml}
                  isSelected={selectedArrivedPOs.has(po.id)}
                  onToggleSelect={() => toggleSelectArrivedPO(po.id)}
                  quoteReport={poReport}
                  currentUser={user}
                  onSaveComments={saveComments}
                />
              );
            })}
          </div>
        </>
      )}

      {/* Add-On Material Orders */}
      {!isSalesRep && subTab === 'addons' && (
        <>
          <div className="flex items-center justify-between mt-10 mb-4">
            <h2 className="text-lg font-semibold">Add-On Material Orders</h2>
            <span className="text-sm text-muted-foreground">{addonQuotes.length} add-on job{addonQuotes.length !== 1 ? 's' : ''}</span>
          </div>
          {isLoading ? (
            <div className="flex justify-center py-20">
              <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
            </div>
          ) : addonQuotes.length === 0 ? (
            <Card className="p-12 text-center">
              <Layers className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
              <p className="text-muted-foreground">No add-on material orders</p>
            </Card>
          ) : (
            <div className="space-y-2">
              {addonQuotes.map(quote => (
                <QuoteMaterialCard
                  key={quote.id}
                  quote={quote}
                  materials={groupedMaterials[quote.id] || []}
                  selected={selectedIds.has(quote.id)}
                  onSelect={() => toggleSelect(quote.id)}
                  isSalesRep={isSalesRep}
                  isPurchasing={isPurchasing}
                  onQuoteStatusChange={updateQuoteStatus}
                  materialOrders={materialOrders}
                  allPoMaterials={materials}
                  vendorMap={vendorMap}
                  vendors={vendors}
                  stores={storeCatalog}
                  quoteReport={payment1ByQuote[quote.id]}
                  currentUser={user}
                  onSaveComments={saveComments}
                  quoteComments={quoteCommentsByQuote[quote.id] || []}
                  onCommentOpen={openComments}
                />
              ))}
            </div>
          )}
        </>
      )}

      <SendPODialog
        open={!!sendDialogPO}
        onClose={() => setSendDialogPO(null)}
        onSend={sendPOEmail}
        sending={!!sendingEmail}
        defaultEmail={sendDialogPO?.customer_email || ''}
        poNumber={sendDialogPO?.order_number || ''}
        poDetails={sendDialogPO ? {
          quoteNumber: sendDialogPO.order_number,
          customerName: sendDialogPO.customer_name,
          total: standalonePOLineItems.filter(m => m.material_order_id === sendDialogPO.id).reduce((s, m) => s + (m.total_allowance || 0), 0),
          itemCount: standalonePOLineItems.filter(m => m.material_order_id === sendDialogPO.id).length,
        } : null}
        vendors={vendors.filter(v => v.email)}
        stores={storeCatalog}
        defaultCustomerAddress={sendDialogPO?.customer_address || ''}
        onBuildPreview={(selectedStore, selectedVendor, customerAddress) => {
          if (!sendDialogPO) return '<p style="font-family:Arial;padding:24px;color:#888">No PO selected.</p>';
          const poMats = standalonePOLineItems.filter(m => m.material_order_id === sendDialogPO.id);
          if (poMats.length === 0) return '<p style="font-family:Arial;padding:24px;color:#888">No materials on this PO.</p>';
          const effectiveStoreNumber = selectedStore?.store_number || sendDialogPO.target_store_number;
          return buildPOHtml(
            { quote_number: sendDialogPO.order_number, customer_name: sendDialogPO.customer_name, customer_address: customerAddress != null ? customerAddress : sendDialogPO.customer_address, order_date: sendDialogPO.order_date, store_number: effectiveStoreNumber },
            poMats,
            selectedStore,
            resolveStandaloneVendor(sendDialogPO, poMats, selectedVendor),
            sendDialogPO.brand || 'TriCoast'
          );
        }}
      />
      <SendPODialog
        open={showBatchDialog}
        onClose={() => setShowBatchDialog(false)}
        onSend={handleBatchSend}
        sending={batchSending}
        defaultEmail=""
        poNumber={`${selectedIds.size} selected PO${selectedIds.size !== 1 ? 's' : ''}`}
        vendors={vendors.filter(v => v.email)}
      />
    </div>
  );
}