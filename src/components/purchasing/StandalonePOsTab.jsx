import React, { useState, useMemo, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { usePurchasingMaterialOrders } from '@/lib/purchasingData';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { fetchAllVendors } from '@/lib/vendorList';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search, FileText, Edit, Send, Trash2, Loader2, ChevronDown, ChevronUp, MessageSquare, AlertTriangle, Plus } from 'lucide-react';
import { getPOBrand, getPOBrandHeaderHtml } from '@/lib/poBrands';
import SendPODialog from '@/components/materialorders/SendPODialog';
import POModalPreview from '@/components/materialorders/POModalPreview';
import SourceBadge from '@/components/materialorders/SourceBadge';

const STATUS_STYLES = {
  Incomplete: { bg: 'bg-amber-50', text: 'text-amber-700', dot: 'bg-amber-400' },
  Complete: { bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-400' },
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

function getPOValidationIssues(po, poMaterials) {
  const issues = [];
  if (!po.delivery_date) issues.push('Missing delivery date');
  if (!po.customer_address) issues.push('Missing delivery address');
  const onlineMissingEta = poMaterials.filter(m => m.source === 'Online' && !m.eta);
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

function buildStandalonePOHtml(po, mats, storeInfo = null, vendor = null) {
  const brand = po.brand || 'TriCoast';
  const b = getPOBrand(brand);
  const totalAllowance = mats.reduce((s, m) => s + ((m.unit_price || 0) * (m.quantity || 1)), 0);
  const rows = mats.map((m, i) => `<tr style="background:${i % 2 === 0 ? 'white' : '#f8f9fa'}"><td style="padding:8px 12px;font-size:12px;border-bottom:1px solid #eee;font-weight:500">${m.material}</td><td style="padding:8px 12px;font-size:11px;border-bottom:1px solid #eee;font-family:monospace;color:#555">${m.sku || '—'}</td><td style="padding:8px 12px;font-size:11px;border-bottom:1px solid #eee;color:#555">${m.description || ''}</td><td style="padding:8px 12px;font-size:12px;text-align:center;border-bottom:1px solid #eee">${m.quantity}<span style="font-size:10px;color:#888;margin-left:2px">${m.qty_unit || 'Each'}</span></td><td style="padding:8px 12px;font-size:12px;text-align:right;border-bottom:1px solid #eee">$${(m.unit_price || 0).toFixed(2)}</td><td style="padding:8px 12px;font-size:12px;text-align:right;border-bottom:1px solid #eee;font-weight:600">$${((m.unit_price || 0) * (m.quantity || 1)).toFixed(2)}</td></tr>`).join('');
  const storeLine = storeInfo ? `Store #: ${storeInfo.store_number} — ${storeInfo.store_name}${storeInfo.district ? ` (${storeInfo.district})` : ''}` : (po.target_store_number ? `Store #: ${po.target_store_number}` : '');
  const vendorLines = vendor ? `<p style="font-size:11px;color:#444;margin:4px 0 0"><strong>Vendor:</strong> ${vendor.name}</p>${vendor.address ? `<p style="font-size:11px;color:#666;margin:1px 0">${vendor.address}</p>` : ''}${vendor.phone ? `<p style="font-size:11px;color:#666;margin:1px 0">Tel: ${vendor.phone}</p>` : ''}${vendor.email ? `<p style="font-size:11px;color:#666;margin:1px 0">${vendor.email}</p>` : ''}` : (storeLine ? `<p style="font-size:11px;color:#888;margin:4px 0 0">${storeLine}</p>` : '');
  return `<div style="font-family:'Inter',-apple-system,sans-serif;color:#1a1a2e;font-size:12px;margin-bottom:48px"><div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px;border-bottom:3px solid ${b.accent};padding-bottom:16px"><div>${getPOBrandHeaderHtml(brand, { poTypeLabel: 'Finished Materials PO' })}</div><div style="text-align:right"><p style="font-size:12px;font-weight:600;margin:0">${po.order_number}</p><p style="font-size:11px;color:#666;margin:2px 0">${po.customer_name}</p>${po.customer_address ? `<p style="font-size:11px;color:#666;margin:2px 0">${po.customer_address}</p>` : ''}${po.order_date ? `<p style="font-size:11px;color:#888;margin:2px 0">${format(new Date(po.order_date), 'MMM d, yyyy')}</p>` : ''}${vendorLines}</div></div><table style="width:100%;border-collapse:collapse;margin-bottom:16px"><thead><tr><th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">Material</th><th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">SKU</th><th style="background:#1B2A4A;color:white;text-align:left;padding:8px 12px;font-size:11px">Description</th><th style="background:#1B2A4A;color:white;text-align:center;padding:8px 12px;font-size:11px">Qty / Unit</th><th style="background:#1B2A4A;color:white;text-align:right;padding:8px 12px;font-size:11px">Unit Price</th><th style="background:#1B2A4A;color:white;text-align:right;padding:8px 12px;font-size:11px">Total</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td colspan="5" style="padding:10px 12px;font-weight:700;background:#1B2A4A;color:white;font-size:12px">Total</td><td style="padding:10px 12px;text-align:right;font-weight:700;background:#1B2A4A;color:white;font-size:12px">$${totalAllowance.toFixed(2)}</td></tr></tfoot></table></div>`;
}

function StandalonePOCard({ po, poMaterials, vendorMap, onSend, onDelete, onStatusChange, sendingEmail, deletingId, isPurchasing, currentUser, onPreview, onAddComment, commentDraft, setCommentDraft, onToggleExpand, expanded }) {
  const totalAllowance = poMaterials.reduce((sum, m) => sum + ((m.unit_price || 0) * (m.quantity || 1)), 0);
  const validationIssues = useMemo(() => getPOValidationIssues(po, poMaterials), [po, poMaterials]);
  const visibleMaterials = expanded ? poMaterials : poMaterials.slice(0, 4);
  const sentVendorName = useMemo(() => {
    if (po.vendor_name) return po.vendor_name;
    const sent = poMaterials.filter(m => m.po_sent_to).sort((a, b) => new Date(b.po_sent_date || 0) - new Date(a.po_sent_date || 0))[0];
    const email = sent?.po_sent_to;
    if (email) {
      const v = Object.values(vendorMap).find(v => v.email && v.email.toLowerCase() === email.toLowerCase());
      return v?.name || email;
    }
    const tagged = poMaterials.find(m => m.vendor_id || m.vendor_name);
    if (tagged) {
      const v = vendorMap[tagged.vendor_id] || vendorMap[tagged.vendor_name];
      return v?.name || tagged.vendor_name || '';
    }
    return '';
  }, [poMaterials, vendorMap, po.vendor_name]);
  const commentCount = po.comments?.length || 0;

  return (
    <div className="border rounded-lg bg-card overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-3 bg-muted/30 border-b">
        <div className="flex flex-1 flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
          <Link to={`/material-order-edit/${po.id}`} className="text-sm font-semibold hover:text-primary transition-colors shrink-0">
            {po.order_number}
          </Link>
          <span className="text-sm text-muted-foreground font-medium truncate">{po.customer_name}</span>
          {po.order_date && <span className="text-xs text-muted-foreground hidden sm:inline">{format(new Date(po.order_date), 'MMM d, yyyy')}</span>}
          {po.delivery_date && <span className="text-xs text-amber-600 font-medium">Del: {format(new Date(po.delivery_date), 'MMM d, yyyy')}</span>}
          {po.materials_arrived_date && (
            <span className="text-xs bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded">Arrived: {format(new Date(po.materials_arrived_date), 'MMM d, yyyy')}</span>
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
          {isPurchasing && (
            <Select value={po.status} onValueChange={val => onStatusChange(po.id, val)}>
              <SelectTrigger className="h-6 text-xs px-1 w-auto border-none shadow-none p-0 focus:ring-0">
                <StatusPill status={po.status} />
              </SelectTrigger>
              <SelectContent>
                {['Incomplete', 'Complete'].map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          {!isPurchasing && <StatusPill status={po.status} />}
        </div>
        <div className="flex gap-1 shrink-0 items-center">
          <span className="text-sm font-semibold text-primary mr-1">${totalAllowance.toFixed(2)}</span>
          <Button variant="ghost" size="sm" className="h-7 px-2 gap-1 text-xs" onClick={() => onPreview(po)}>
            <FileText className="w-3.5 h-3.5" /><span className="hidden sm:inline">Preview</span>
          </Button>
          <Link to={`/material-order-edit/${po.id}`}>
            <Button variant="ghost" size="sm" className="h-7 px-2 gap-1 text-xs"><Edit className="w-3.5 h-3.5" /><span className="hidden sm:inline">Edit</span></Button>
          </Link>
          {isPurchasing && (
            <Button variant="ghost" size="sm" onClick={() => onSend(po)} disabled={sendingEmail === po.id} className="h-7 px-2 gap-1 text-xs">
              {sendingEmail === po.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">Send</span>
            </Button>
          )}
          {isPurchasing && (
            <Button variant="ghost" size="sm" onClick={() => onDelete(po.id)} disabled={deletingId === po.id} className="h-7 px-2 text-destructive hover:text-destructive">
              {deletingId === po.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            </Button>
          )}
          <button onClick={() => onToggleExpand(po.id)} className="p-1 rounded hover:bg-muted transition-colors ml-1">
            {expanded ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
          </button>
        </div>
      </div>

      {expanded && (
        <div>
          {poMaterials.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/20">
                    <th className="text-left px-3 py-2 font-medium text-xs text-muted-foreground">Material</th>
                    <th className="text-left px-3 py-2 font-medium text-xs text-muted-foreground">SKU</th>
                    <th className="text-center px-3 py-2 font-medium text-xs text-muted-foreground">Qty / Unit</th>
                    <th className="text-right px-3 py-2 font-medium text-xs text-muted-foreground">Unit</th>
                    <th className="text-right px-3 py-2 font-medium text-xs text-muted-foreground">Total</th>
                    <th className="text-center px-3 py-2 font-medium text-xs text-muted-foreground">Source</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleMaterials.map((m, idx) => (
                    <tr key={idx} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                      <td className="px-3 py-2 font-medium">{m.material}</td>
                      <td className="px-3 py-2 text-muted-foreground font-mono text-xs">{m.sku || '—'}</td>
                      <td className="px-3 py-2 text-center">{m.quantity || 1}{m.qty_unit && m.qty_unit !== 'Each' ? <span className="ml-1 text-xs text-muted-foreground">{m.qty_unit}</span> : null}</td>
                      <td className="px-3 py-2 text-right">${(m.unit_price || 0).toFixed(2)}</td>
                      <td className="px-3 py-2 text-right font-semibold">${((m.unit_price || 0) * (m.quantity || 1)).toFixed(2)}</td>
                      <td className="px-3 py-2 text-center"><SourceBadge source={m.source} itemId={m.id} eta={m.eta} materialName={m.material} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {poMaterials.length > 4 && (
                <div className="px-4 py-2 border-t bg-muted/10">
                  <button className="text-xs text-primary hover:underline flex items-center gap-1" onClick={() => onToggleExpand(po.id)}>
                    <ChevronUp className="w-3.5 h-3.5" /> Show less
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="px-4 py-6 text-center text-sm text-muted-foreground">No materials on this PO yet. <Link to={`/material-order-edit/${po.id}`} className="text-primary hover:underline">Add materials</Link>.</div>
          )}

          {/* Comments */}
          <div className="px-4 py-3 border-t bg-muted/10">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5" /> Comments {po.comments?.length > 0 && `(${po.comments.length})`}
            </p>
            {po.comments?.length > 0 && (
              <div className="space-y-2 mb-3 max-h-40 overflow-y-auto">
                {po.comments.map((c, i) => (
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
            {isPurchasing && (
              <div className="flex gap-2 items-end">
                <Textarea
                  placeholder="Add a comment..."
                  value={commentDraft[po.id] || ''}
                  onChange={e => setCommentDraft(prev => ({ ...prev, [po.id]: e.target.value }))}
                  className="text-xs min-h-[60px] resize-none flex-1"
                />
                <Button size="sm" onClick={() => onAddComment(po)} disabled={!(commentDraft[po.id] || '').trim()} className="gap-1.5 shrink-0">
                  <MessageSquare className="w-3.5 h-3.5" /> Post
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function StandalonePOsTab() {
  const { user } = useAuth();
  const isPurchasing = user?.role === 'po_orderer' || user?.role === 'admin';
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('All');
  const [expandedIds, setExpandedIds] = useState(new Set());
  const [sendingEmail, setSendingEmail] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  const [previewPO, setPreviewPO] = useState(null);
  const [sendDialogPO, setSendDialogPO] = useState(null);
  const sendDialogPORef = useRef(null);
  const [commentDraft, setCommentDraft] = useState({});

  const { data: materialOrders = [], isLoading: loadingPOs } = usePurchasingMaterialOrders();

  // Standalone POs = MaterialOrders not linked to a quote.
  const standalonePOs = useMemo(() => materialOrders.filter(po => !po.quote_id), [materialOrders]);
  const standaloneIds = useMemo(() => standalonePOs.map(p => p.id), [standalonePOs]);

  const { data: lineItems = [], isLoading: loadingLines } = useQuery({
    queryKey: ['standalonePOLineItems-tab', standaloneIds.join(',')],
    queryFn: async () => {
      if (!standaloneIds.length) return [];
      return base44.entities.MaterialLineItem.filter({ material_order_id: { $in: standaloneIds } }, '-created_date', 2000);
    },
    enabled: standaloneIds.length > 0,
  });

  const { data: vendors = [] } = useQuery({
    queryKey: ['vendors'],
    queryFn: fetchAllVendors,
  });

  const vendorMap = useMemo(() => {
    const map = {};
    vendors.forEach(v => { map[v.id] = v; if (v.name) map[v.name] = v; });
    return map;
  }, [vendors]);

  const materialsByPO = useMemo(() => {
    const m = {};
    lineItems.forEach(li => {
      if (!m[li.material_order_id]) m[li.material_order_id] = [];
      m[li.material_order_id].push(li);
    });
    return m;
  }, [lineItems]);

  const filtered = useMemo(() => {
    return standalonePOs.filter(po => {
      if (filterStatus !== 'All' && po.status !== filterStatus) return false;
      if (search) {
        const s = search.toLowerCase();
        return po.order_number?.toLowerCase().includes(s)
          || po.customer_name?.toLowerCase().includes(s)
          || po.vendor_name?.toLowerCase().includes(s);
      }
      return true;
    });
  }, [standalonePOs, filterStatus, search]);

  const counts = useMemo(() => ({
    All: standalonePOs.length,
    Incomplete: standalonePOs.filter(p => p.status === 'Incomplete').length,
    Complete: standalonePOs.filter(p => p.status === 'Complete').length,
  }), [standalonePOs]);

  const toggleExpand = (id) => setExpandedIds(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.MaterialOrder.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      queryClient.invalidateQueries({ queryKey: ['standalonePOLineItems-tab'] });
      toast.success('Purchase order deleted');
    },
  });

  const handleDelete = async (id) => {
    setDeletingId(id);
    try { await deleteMutation.mutateAsync(id); } finally { setDeletingId(null); }
  };

  const handleStatusChange = async (poId, status) => {
    await base44.entities.MaterialOrder.update(poId, { status });
    queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
    toast.success('Status updated');
  };

  const handleAddComment = async (po) => {
    const text = (commentDraft[po.id] || '').trim();
    if (!text) return;
    const newComment = {
      text,
      author: user?.full_name || user?.email || 'Unknown',
      author_email: user?.email || '',
      timestamp: new Date().toISOString(),
    };
    const updated = [...(po.comments || []), newComment];
    await base44.entities.MaterialOrder.update(po.id, { comments: updated });
    setCommentDraft(prev => { const n = { ...prev }; delete n[po.id]; return n; });
    queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
  };

  const resolveStandaloneVendor = (po, poMats, selectedVendor) => {
    if (selectedVendor) return selectedVendor;
    if (po?.vendor_name) {
      return vendorMap[po.vendor_name] || { name: po.vendor_name, email: po?.vendor_email || null, phone: null, address: null };
    }
    const withVendor = (poMats || []).find(m => m.vendor_id || m.vendor_name);
    if (!withVendor) return null;
    return vendorMap[withVendor.vendor_id] || vendorMap[withVendor.vendor_name] || (withVendor.vendor_name ? { name: withVendor.vendor_name, phone: null, email: null } : null);
  };

  const sendPOEmail = async (toEmail, ccEmails, message, selectedStore, selectedVendor, customerAddress) => {
    const po = sendDialogPORef.current;
    if (!po) return;
    setSendDialogPO(null);
    setSendingEmail(po.id);
    try {
      const poMaterials = materialsByPO[po.id] || [];
      const effectiveVendor = resolveStandaloneVendor(po, poMaterials, selectedVendor);
      const storeLabel = selectedStore ? ` — Store #${selectedStore.store_number} ${selectedStore.store_name}` : '';
      const messageBlock = message ? `<p style="background:#f8f9fa;border-left:3px solid #F26522;padding:10px 14px;margin:16px 0;font-style:italic;color:#444">${message}</p>` : '';
      const vendorBlock = effectiveVendor ? `<p><strong>Vendor:</strong> ${effectiveVendor.name}${effectiveVendor.phone ? ` &middot; ${effectiveVendor.phone}` : ''}${effectiveVendor.email ? ` &middot; ${effectiveVendor.email}` : ''}</p>` : '';
      const body = `<p>Please find the attached Purchase Order <strong>${po.order_number}</strong> for <strong>${po.customer_name}</strong>.</p>${vendorBlock}${messageBlock}<p>Best regards,<br/>Tri Coast Renovations<br/>+1 (888) 510-7366</p>`;
      const poHtml = buildStandalonePOHtml(
        { ...po, customer_address: customerAddress != null ? customerAddress : po.customer_address },
        poMaterials,
        selectedStore,
        effectiveVendor
      );
      const recipients = [toEmail, ...ccEmails].filter(Boolean);
      if (effectiveVendor) {
        try {
          await base44.entities.MaterialOrder.update(po.id, { vendor_name: effectiveVendor.name, vendor_email: effectiveVendor.email || '' });
          queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
        } catch { /* non-fatal */ }
      }
      // The PO waits out its undo window: the backend marks the lines and the order
      // as sent when the email genuinely leaves, so an undo leaves them untouched.
      const res = await base44.functions.invoke('sendPOEmail', {
        to: recipients,
        subject: `Purchase Order ${po.order_number} — ${po.customer_name}${storeLabel} from Tri Coast Renovations`,
        body,
        po_html: poHtml,
        po_filename: `${po.order_number}.pdf`,
        quote_number: po.order_number,
        customer_name: po.customer_name,
        post_send: {
          material_ids: poMaterials.map(m => m.id).filter(Boolean),
          order_ids: po.id ? [po.id] : [],
          recipient: recipients.join(', '),
        },
      });
      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      toast.success(res?.data?.queued
        ? `PO queued for ${recipients.join(', ')} — ${res.data.delay_seconds ?? 45}s to undo`
        : `PO sent to ${recipients.join(', ')}`);
    } catch { toast.error('Failed to send PO'); } finally { setSendingEmail(null); }
  };

  const previewHtml = useMemo(() => {
    if (!previewPO) return '';
    const poMaterials = materialsByPO[previewPO.id] || [];
    if (!poMaterials.length) return '';
    const vendor = previewPO.vendor_name ? (vendorMap[previewPO.vendor_name] || { name: previewPO.vendor_name, email: previewPO.vendor_email || null, phone: null, address: null }) : null;
    return buildStandalonePOHtml(previewPO, poMaterials, null, vendor);
  }, [previewPO, materialsByPO, vendorMap]);

  const isLoading = loadingPOs || loadingLines;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <FileText className="w-5 h-5 text-primary" />
            Standalone POs
          </h2>
          <p className="text-xs text-muted-foreground">Purchase orders not linked to a job</p>
        </div>
        {isPurchasing && (
          <Button size="sm" className="gap-1.5 h-8" onClick={() => window.location.href = '/material-order-create'}>
            <Plus className="w-3.5 h-3.5" /> Create PO
          </Button>
        )}
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Search by order #, customer, or vendor..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
          </div>
          <div className="flex gap-1.5">
            {['All', 'Incomplete', 'Complete'].map(s => (
              <button
                key={s}
                onClick={() => setFilterStatus(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${filterStatus === s ? 'bg-primary text-primary-foreground shadow-sm' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}
              >
                {s} <span className="ml-1 opacity-70">{counts[s]}</span>
              </button>
            ))}
          </div>
        </div>
      </Card>

      {/* List */}
      {isLoading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <FileText className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">{search || filterStatus !== 'All' ? 'No standalone POs match your filters.' : 'No standalone purchase orders yet.'}</p>
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map(po => (
            <StandalonePOCard
              key={po.id}
              po={po}
              poMaterials={materialsByPO[po.id] || []}
              vendorMap={vendorMap}
              onSend={(po) => { sendDialogPORef.current = po; setSendDialogPO(po); }}
              onDelete={handleDelete}
              onStatusChange={handleStatusChange}
              sendingEmail={sendingEmail}
              deletingId={deletingId}
              isPurchasing={isPurchasing}
              currentUser={user}
              onPreview={setPreviewPO}
              onAddComment={handleAddComment}
              commentDraft={commentDraft}
              setCommentDraft={setCommentDraft}
              onToggleExpand={toggleExpand}
              expanded={expandedIds.has(po.id)}
            />
          ))}
        </div>
      )}

      {/* Send dialog */}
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
          total: (materialsByPO[sendDialogPO.id] || []).reduce((s, m) => s + (m.total_allowance || 0), 0),
          itemCount: (materialsByPO[sendDialogPO.id] || []).length,
        } : null}
        vendors={vendors}
        defaultCustomerAddress={sendDialogPO?.customer_address || ''}
        onBuildPreview={(selectedStore, selectedVendor, customerAddress) => {
          if (!sendDialogPO) return '<p style="font-family:Arial;padding:24px;color:#888">No PO selected.</p>';
          const poMats = materialsByPO[sendDialogPO.id] || [];
          if (poMats.length === 0) return '<p style="font-family:Arial;padding:24px;color:#888">No materials on this PO.</p>';
          return buildStandalonePOHtml(
            { ...sendDialogPO, customer_address: customerAddress != null ? customerAddress : sendDialogPO.customer_address },
            poMats,
            selectedStore,
            resolveStandaloneVendor(sendDialogPO, poMats, selectedVendor)
          );
        }}
      />

      {/* Preview modal */}
      <POModalPreview
        open={!!previewPO}
        onClose={() => setPreviewPO(null)}
        poHtml={previewHtml}
        title={previewPO ? `Finished PO — ${previewPO.order_number} (${previewPO.customer_name})` : ''}
      />
    </div>
  );
}