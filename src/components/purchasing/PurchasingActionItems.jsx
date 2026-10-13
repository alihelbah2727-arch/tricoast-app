import React, { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { format, parseISO, isPast } from 'date-fns';
import {
  AlertTriangle, CheckCircle2, Clock, Package, Truck,
  ChevronDown, ChevronRight, Zap, ClipboardList,
  Edit, CheckCheck, ArrowRight, Loader2, PencilLine, Sparkles,
  FileCheck, ShieldCheck, Send, X, Hammer
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { computeEditedSoldQuotes } from '@/lib/editedSoldQuotes';
import { getAddOnType } from '@/lib/quoteUtils';

const APPROVAL_THRESHOLD = 5000;
const canComplete = (m) =>
  m.material && m.material.trim() !== '' &&
  m.sku && m.sku.trim() !== '' &&
  ((m.unit_price || 0) > 0 || (m.material_allowance || 0) > 0);
const money = (n) => '$' + Math.round(n || 0).toLocaleString('en-CA');
const todayStr = () => new Date().toISOString().split('T')[0];
const nowIso = () => new Date().toISOString();

function ActionRow({ icon: Icon, iconBg, iconColor, label, sub, badge, badgeColor, actions = [], expandable }) {
  return (
    <div className="px-3 py-2 rounded-lg hover:bg-muted/40 transition-colors">
      <div className="flex items-center gap-2">
        <div className={`p-1.5 rounded-md ${iconBg} shrink-0`}>
          <Icon className={`w-3.5 h-3.5 ${iconColor}`} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium text-foreground truncate">{label}</p>
          {sub && <p className="text-xs text-muted-foreground truncate">{sub}</p>}
        </div>
        {badge && <span className={`text-xs font-semibold px-1.5 py-0.5 rounded-full shrink-0 ${badgeColor}`}>{badge}</span>}
        <div className="flex gap-1 shrink-0 items-center flex-wrap justify-end">
          {actions.map((a, i) => a.to ? (
            <Link key={i} to={a.to}>
              <button className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-colors ${a.className || 'bg-muted hover:bg-muted/80 text-foreground'}`}>
                {a.icon && <a.icon className="w-3 h-3" />}{a.label}
              </button>
            </Link>
          ) : (
            <button key={i} onClick={(e) => { e.stopPropagation(); a.onClick?.(); }} disabled={a.loading}
              className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-colors disabled:opacity-50 ${a.className || 'bg-muted hover:bg-muted/80 text-foreground'}`}>
              {a.loading ? <Loader2 className="w-3 h-3 animate-spin" /> : a.icon && <a.icon className="w-3 h-3" />}{a.label}
            </button>
          ))}
        </div>
      </div>
      {expandable}
    </div>
  );
}

export default function PurchasingActionItems({ onTabChange }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState('needs');
  const [busy, setBusy] = useState(null);
  const [reasonEditor, setReasonEditor] = useState(null); // { type, id }
  const [reasonText, setReasonText] = useState('');

  const canApprove = ['admin', 'finance', 'contract_admin'].includes(user?.role);
  const canOrder = ['admin', 'po_orderer', 'project_manager'].includes(user?.role);

  const { data: orders = [] } = useQuery({
    queryKey: ['purchasing-action-orders'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 1000),
    staleTime: 60000,
  });
  const { data: quotes = [] } = useQuery({
    queryKey: ['purchasing-action-quotes'],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full'] } }, '-created_date', 2000),
    staleTime: 60000,
  });
  const { data: materialLineItems = [] } = useQuery({
    queryKey: ['purchasing-action-materials'],
    queryFn: () => base44.entities.MaterialLineItem.list('-created_date', 3000),
    staleTime: 60000,
  });
  const { data: materialLogs = [] } = useQuery({
    queryKey: ['purchasing-action-material-logs'],
    queryFn: () => base44.entities.MaterialLineItemLog.list('-created_date', 2000),
    staleTime: 0, refetchOnMount: true, refetchOnWindowFocus: true,
  });

  const { data: roughLists = [] } = useQuery({
    queryKey: ['purchasing-action-rough-lists'],
    queryFn: () => base44.entities.RoughMaterialList.filter({ status: 'approved' }, '-updated_date', 500),
    staleTime: 60000,
  });

  const materialsByQuote = useMemo(() => {
    const m = {};
    materialLineItems.forEach(i => { if (i.quote_id) (m[i.quote_id] = m[i.quote_id] || []).push(i); });
    return m;
  }, [materialLineItems]);

  const today = new Date(); today.setHours(0, 0, 0, 0);

  // Needs Action
  const incompleteMaterialQuotes = useMemo(() => quotes.filter(q => {
    const mats = materialsByQuote[q.id] || [];
    return mats.length > 0 && mats.some(m => !canComplete(m));
  }), [quotes, materialsByQuote]);

  const missingEtaQuotes = useMemo(() => quotes.filter(q => {
    const online = (materialsByQuote[q.id] || []).filter(m => m.source === 'Online');
    return online.length > 0 && online.some(m => !m.eta);
  }), [quotes, materialsByQuote]);

  const draftPos = useMemo(() => orders.filter(o => !o.po_email_sent_date && (o.total_amount || 0) > 0), [orders]);
  const editedSoldQuotes = useMemo(() => computeEditedSoldQuotes(quotes, materialLogs), [quotes, materialLogs]);

  // Approvals
  const approvalPendingPos = useMemo(() => orders.filter(o => o.approval_status === 'pending_approval'), [orders]);
  const approvalNeededPos = useMemo(() => orders.filter(o =>
    (o.total_amount || 0) >= APPROVAL_THRESHOLD && o.approval_status === 'not_required' && !o.po_email_sent_date
  ), [orders]);

  // Delivery
  const awaitingDelivery = useMemo(() => orders.filter(o => o.po_email_sent_date && !o.materials_arrived_date), [orders]);
  const overdueDelivery = useMemo(() => orders.filter(o =>
    o.po_email_sent_date && !o.materials_arrived_date && o.delivery_date && isPast(parseISO(o.delivery_date))
  ), [orders]);
  const onlineConfirmOrders = useMemo(() => {
    const withOnlineEta = new Set(materialLineItems.filter(m => m.source === 'Online' && m.eta).map(m => m.quote_id));
    return orders.filter(o => withOnlineEta.has(o.quote_id) && !o.online_order_received);
  }, [orders, materialLineItems]);

  // New add-ons
  const newAddOnQuotes = useMemo(() => quotes.filter(q => getAddOnType(q) && (materialsByQuote[q.id] || []).length === 0), [quotes, materialsByQuote]);

  // Approved rough materials (approved by PM) awaiting purchasing — most recent first, last 60 days
  const approvedRoughItems = useMemo(() => {
    const cutoff = Date.now() - 60 * 24 * 60 * 60 * 1000;
    return roughLists
      .filter(l => l.status === 'approved' && new Date(l.approved_at || l.updated_date || l.created_date).getTime() >= cutoff)
      .sort((a, b) => new Date(b.approved_at || b.updated_date) - new Date(a.approved_at || a.updated_date));
  }, [roughLists]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['purchasing-action-orders'] });
    queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
  };

  // --- Inline actions ---
  const markArrived = async (o) => {
    setBusy(`arrived-${o.id}`);
    try { await base44.entities.MaterialOrder.update(o.id, { materials_arrived_date: todayStr() }); toast.success('Marked as arrived'); invalidate(); }
    catch { toast.error('Failed to update'); }
    setBusy(null);
  };

  const submitForApproval = async (o) => {
    setBusy(`submit-${o.id}`);
    try {
      await base44.entities.MaterialOrder.update(o.id, {
        approval_status: 'pending_approval', approval_requested_by: user?.email, approval_requested_at: nowIso(),
      });
      toast.success('Submitted for approval'); invalidate();
      base44.functions.invoke('notifyPOApprovalRequest', {
        po_id: o.id,
        order_number: o.order_number,
        customer_name: o.customer_name,
        total_amount: o.total_amount,
        submitter_email: user?.email,
        submitter_name: user?.full_name,
      }).catch(() => {});
    } catch { toast.error('Failed to submit'); }
    setBusy(null);
  };

  const approvePO = async (o) => {
    setBusy(`approve-${o.id}`);
    try {
      await base44.entities.MaterialOrder.update(o.id, {
        approval_status: 'approved', approved_by: user?.email, approved_at: nowIso(),
      });
      toast.success('PO approved'); invalidate();
      if (o.approval_requested_by && o.approval_requested_by !== user?.email) {
        base44.functions.invoke('notifyApprovalDecision', {
          requester_email: o.approval_requested_by,
          decision: 'approved',
          item_type: 'Purchase Order',
          item_label: o.order_number || '',
          customer_name: o.customer_name,
          reviewed_by: user?.full_name || user?.email,
          link_url: `${window.location.origin}/material-order/${o.id}`,
        }).catch(() => {});
      }
    } catch { toast.error('Failed to approve'); }
    setBusy(null);
  };

  const saveReject = async (o) => {
    if (!reasonText.trim()) return;
    setBusy(`reject-${o.id}`);
    try {
      await base44.entities.MaterialOrder.update(o.id, {
        approval_status: 'rejected', approved_by: user?.email, approved_at: nowIso(), approval_notes: reasonText.trim(),
      });
      toast.success('PO rejected'); setReasonEditor(null); setReasonText(''); invalidate();
      if (o.approval_requested_by && o.approval_requested_by !== user?.email) {
        base44.functions.invoke('notifyApprovalDecision', {
          requester_email: o.approval_requested_by,
          decision: 'rejected',
          item_type: 'Purchase Order',
          item_label: o.order_number || '',
          customer_name: o.customer_name,
          notes: reasonText.trim(),
          reviewed_by: user?.full_name || user?.email,
          link_url: `${window.location.origin}/material-order/${o.id}`,
        }).catch(() => {});
      }
    } catch { toast.error('Failed to reject'); }
    setBusy(null);
  };

  const confirmOnlineReceived = async (o) => {
    setBusy(`online-${o.id}`);
    try {
      await base44.entities.MaterialOrder.update(o.id, {
        online_order_received: true, online_order_not_received_reason: '', online_order_received_at: nowIso(),
      });
      toast.success('Online order confirmed received'); invalidate();
    } catch { toast.error('Failed to update'); }
    setBusy(null);
  };

  const saveNotReceived = async (o) => {
    if (!reasonText.trim()) return;
    setBusy(`notrecv-${o.id}`);
    try {
      await base44.entities.MaterialOrder.update(o.id, {
        online_order_received: false, online_order_not_received_reason: reasonText.trim(), online_order_received_at: nowIso(),
      });
      toast.success('Not-received reason saved'); setReasonEditor(null); setReasonText(''); invalidate();
    } catch { toast.error('Failed to update'); }
    setBusy(null);
  };

  const reasonForm = (onSave, busyKey) => (
    <div className="flex items-center gap-1.5 mt-1.5 pl-8">
      <input
        autoFocus value={reasonText} onChange={e => setReasonText(e.target.value)} placeholder="Reason (e.g. backorder, cancelled, wrong item)…"
        className="h-7 text-xs rounded border border-input px-2 flex-1 min-w-[140px] bg-background"
        onKeyDown={e => { if (e.key === 'Escape') { setReasonEditor(null); setReasonText(''); } }}
      />
      <button onClick={onSave} disabled={busy === busyKey || !reasonText.trim()}
        className="px-2 py-1 rounded text-xs font-medium bg-destructive text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50">Save</button>
      <button onClick={() => { setReasonEditor(null); setReasonText(''); }}
        className="px-2 py-1 rounded text-xs font-medium bg-muted hover:bg-muted/80">Cancel</button>
    </div>
  );

  // --- Build tab items ---
  const quoteByNumber = useMemo(() => {
    const m = {};
    quotes.forEach(q => { if (q.quote_number) m[q.quote_number] = q; });
    return m;
  }, [quotes]);

  const needsItems = [
    ...approvedRoughItems.map(l => {
      const q = (l.quote_id && quotes.find(x => x.id === l.quote_id)) || quoteByNumber[l.quote_number];
      const when = l.approved_at || l.updated_date;
      return {
        key: `rough-approved-${l.id}`, icon: Hammer, iconBg: 'bg-emerald-50', iconColor: 'text-emerald-600',
        label: `Rough materials approved — ${l.customer_name}${l.is_delta ? ' (scope change)' : ''}`,
        sub: `${l.item_count || 0} item${l.item_count !== 1 ? 's' : ''} · approved${l.approved_by ? ' by ' + l.approved_by : ''}${when ? ' · ' + format(parseISO(when), 'MMM d') : ''} · ${l.quote_number || ''}`,
        badge: 'Approved', badgeColor: 'bg-emerald-100 text-emerald-700',
        actions: [
          ...(q ? [{ label: 'Review & Order', icon: ArrowRight, to: `/material-order/${q.id}`, className: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' }] : []),
          { label: 'Rough List', icon: FileCheck, to: '/rough-materials-advisor', className: 'bg-muted hover:bg-muted/80 text-foreground' },
        ],
      };
    }),
    ...incompleteMaterialQuotes.map(q => {
      const n = (materialsByQuote[q.id] || []).filter(m => !canComplete(m)).length;
      return {
        key: `incomplete-${q.id}`, icon: Package, iconBg: 'bg-amber-50', iconColor: 'text-amber-600',
        label: `Incomplete materials — ${q.customer_name}`, sub: `${n} item${n !== 1 ? 's' : ''} missing info · ${q.quote_number}`,
        badge: `${n} missing`, badgeColor: 'bg-amber-100 text-amber-700',
        actions: [{ label: 'Fix Materials', icon: Edit, to: `/quote/${q.id}`, className: 'bg-amber-50 text-amber-700 hover:bg-amber-100' }],
      };
    }),
    ...missingEtaQuotes.map(q => {
      const n = (materialsByQuote[q.id] || []).filter(m => m.source === 'Online' && !m.eta).length;
      return {
        key: `eta-${q.id}`, icon: Clock, iconBg: 'bg-blue-50', iconColor: 'text-blue-600',
        label: `Missing ETAs — ${q.customer_name}`, sub: `${n} online item${n !== 1 ? 's' : ''} need ETAs · ${q.quote_number}`,
        badge: `${n} ETAs`, badgeColor: 'bg-blue-100 text-blue-700',
        actions: [{ label: 'Add ETAs', icon: Clock, to: `/quote/${q.id}`, className: 'bg-blue-50 text-blue-700 hover:bg-blue-100' }],
      };
    }),
    ...draftPos.map(o => ({
      key: `draft-${o.id}`, icon: ClipboardList, iconBg: 'bg-slate-50', iconColor: 'text-slate-500',
      label: `PO not sent — ${o.vendor_name || o.customer_name || o.order_number}`,
      sub: `${o.customer_name || o.order_number || ''}${o.total_amount ? ' · ' + money(o.total_amount) : ''}`,
      badge: 'Not sent', badgeColor: 'bg-slate-100 text-slate-600',
      actions: [{ label: 'Send PO', icon: Send, to: `/material-order-edit/${o.id}`, className: 'bg-primary/10 text-primary hover:bg-primary/20' }],
    })),
    ...editedSoldQuotes.map(({ quote: q, count, latest }) => ({
      key: `edited-${q.id}`, icon: PencilLine, iconBg: 'bg-purple-50', iconColor: 'text-purple-700',
      label: `Materials edited — ${q.customer_name}`,
      sub: `${count} change${count !== 1 ? 's' : ''} since sold${latest ? ' · last ' + format(parseISO(latest), 'MMM d') : ''} · ${q.quote_number}`,
      badge: `${count} edit${count !== 1 ? 's' : ''}`, badgeColor: 'bg-purple-100 text-purple-700',
      actions: [{ label: 'Review', icon: ArrowRight, to: `/material-order/${q.id}`, className: 'bg-purple-50 text-purple-700 hover:bg-purple-100' }],
    })),
  ];

  const approvalItems = [
    ...approvalPendingPos.map(o => ({
      key: `pending-${o.id}`, icon: FileCheck, iconBg: 'bg-purple-50', iconColor: 'text-purple-600',
      label: `PO awaiting approval — ${o.vendor_name || o.customer_name || o.order_number}`,
      sub: `${o.order_number || ''} · ${money(o.total_amount)}`,
      badge: 'Pending', badgeColor: 'bg-purple-100 text-purple-700',
      actions: [
        ...(canApprove ? [
          { label: 'Approve', icon: CheckCircle2, loading: busy === `approve-${o.id}`, onClick: () => approvePO(o), className: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' },
          { label: 'Reject', icon: X, onClick: () => { setReasonEditor({ type: 'reject', id: o.id }); setReasonText(''); }, className: 'bg-red-50 text-red-700 hover:bg-red-100' },
        ] : []),
        { label: 'View', icon: ArrowRight, to: `/material-order-edit/${o.id}`, className: 'bg-muted hover:bg-muted/80 text-foreground' },
      ],
      expandable: reasonEditor?.type === 'reject' && reasonEditor.id === o.id ? reasonForm(() => saveReject(o), `reject-${o.id}`) : null,
    })),
    ...approvalNeededPos.map(o => ({
      key: `submit-${o.id}`, icon: ShieldCheck, iconBg: 'bg-amber-50', iconColor: 'text-amber-600',
      label: `Submit for approval — ${o.vendor_name || o.customer_name || o.order_number}`,
      sub: `${o.order_number || ''} · ${money(o.total_amount)} (≥ $5,000)`,
      badge: 'Action needed', badgeColor: 'bg-amber-100 text-amber-700',
      actions: canOrder ? [
        { label: 'Submit', icon: ShieldCheck, loading: busy === `submit-${o.id}`, onClick: () => submitForApproval(o), className: 'bg-primary/10 text-primary hover:bg-primary/20' },
        { label: 'View', icon: ArrowRight, to: `/material-order-edit/${o.id}`, className: 'bg-muted hover:bg-muted/80 text-foreground' },
      ] : [{ label: 'View', icon: ArrowRight, to: `/material-order-edit/${o.id}`, className: 'bg-muted hover:bg-muted/80 text-foreground' }],
    })),
  ];

  const deliveryItems = [
    ...overdueDelivery.map(o => ({
      key: `overdue-${o.id}`, icon: AlertTriangle, iconBg: 'bg-red-50', iconColor: 'text-red-600',
      label: `Delivery overdue — ${o.vendor_name || o.customer_name || o.order_number}`,
      sub: `Due ${format(parseISO(o.delivery_date), 'MMM d')} · ${o.customer_name || o.order_number || ''}`,
      badge: 'Overdue', badgeColor: 'bg-red-100 text-red-700',
      actions: [
        { label: 'Mark Arrived', icon: CheckCheck, loading: busy === `arrived-${o.id}`, onClick: () => markArrived(o), className: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' },
        { label: 'View', icon: ArrowRight, to: `/material-order-edit/${o.id}`, className: 'bg-muted hover:bg-muted/80 text-foreground' },
      ],
    })),
    ...awaitingDelivery.filter(o => !overdueDelivery.includes(o)).map(o => ({
      key: `await-${o.id}`, icon: Truck, iconBg: 'bg-indigo-50', iconColor: 'text-indigo-600',
      label: `Awaiting delivery — ${o.vendor_name || o.customer_name || o.order_number}`,
      sub: `${o.customer_name || o.order_number || ''}${o.delivery_date ? ' · due ' + format(parseISO(o.delivery_date), 'MMM d') : ''}`,
      actions: [
        { label: 'Mark Arrived', icon: CheckCheck, loading: busy === `arrived-${o.id}`, onClick: () => markArrived(o), className: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' },
        { label: 'View', icon: ArrowRight, to: `/material-order-edit/${o.id}`, className: 'bg-muted hover:bg-muted/80 text-foreground' },
      ],
    })),
    ...onlineConfirmOrders.map(o => ({
      key: `online-${o.id}`, icon: CheckCircle2, iconBg: 'bg-teal-50', iconColor: 'text-teal-600',
      label: `Confirm online order — ${o.customer_name || o.order_number}`,
      sub: `Online ETA set · awaiting receipt confirmation${o.online_order_not_received_reason ? ' · ' + o.online_order_not_received_reason : ''}`,
      badge: 'Confirm', badgeColor: 'bg-teal-100 text-teal-700',
      actions: [
        { label: 'Received', icon: CheckCircle2, loading: busy === `online-${o.id}`, onClick: () => confirmOnlineReceived(o), className: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' },
        { label: 'Not Received', icon: X, onClick: () => { setReasonEditor({ type: 'notreceived', id: o.id }); setReasonText(''); }, className: 'bg-red-50 text-red-700 hover:bg-red-100' },
      ],
      expandable: reasonEditor?.type === 'notreceived' && reasonEditor.id === o.id ? reasonForm(() => saveNotReceived(o), `notrecv-${o.id}`) : null,
    })),
  ];

  const addOnItems = newAddOnQuotes.map(q => {
    const t = getAddOnType(q);
    const label = t === 'afs' ? 'AFS' : t === 'credit' ? 'Credit (CR)' : 'Add-on (A+)';
    return {
      key: `addon-${q.id}`, icon: Sparkles, iconBg: 'bg-orange-50', iconColor: 'text-orange-600',
      label: `New ${label} — ${q.customer_name}`, sub: `No materials set up · ${q.quote_number}`,
      badge: 'NEW', badgeColor: 'bg-orange-100 text-orange-700',
      actions: [{ label: 'Set Up Materials', icon: ArrowRight, to: `/material-order-create?quoteId=${q.id}`, className: 'bg-orange-50 text-orange-700 hover:bg-orange-100' }],
    };
  });

  const tabs = [
    { id: 'needs', label: 'Needs Action', items: needsItems },
    { id: 'approvals', label: 'Approvals', items: approvalItems },
    { id: 'delivery', label: 'Delivery', items: deliveryItems },
    { id: 'new-addons', label: 'New Add-ons', items: addOnItems },
  ];
  const total = tabs.reduce((s, t) => s + t.items.length, 0);
  const activeTab = tabs.find(t => t.id === tab) || tabs[0];

  return (
    <div className="border rounded-xl bg-card shadow-sm mb-6">
      <button className="w-full flex items-center justify-between px-4 py-3 text-left" onClick={() => setOpen(o => !o)}>
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-primary/10"><Zap className="w-4 h-4 text-primary" /></div>
          <div>
            <p className="text-sm font-semibold text-foreground">Purchasing Action Items</p>
            <p className="text-xs text-muted-foreground">Inline actions — complete items without leaving the hub</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {total > 0
            ? <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 text-xs font-semibold">{total} action{total !== 1 ? 's' : ''}</span>
            : <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold">All clear</span>}
          {open ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
        </div>
      </button>

      {open && (
        <div className="border-t">
          <div className="flex gap-0 border-b px-4 overflow-x-auto">
            {tabs.map(t => (
              <button key={t.id} onClick={() => setTab(t.id)}
                className={`px-4 py-2 text-xs font-medium border-b-2 transition-all -mb-px whitespace-nowrap ${tab === t.id ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
                {t.label} ({t.items.length})
              </button>
            ))}
          </div>
          <div className="px-2 py-2 max-h-80 overflow-y-auto">
            {activeTab.items.length === 0
              ? <p className="text-xs text-muted-foreground text-center py-6">🎉 All caught up — nothing here right now.</p>
              : activeTab.items.map(it => <ActionRow key={it.key} {...it} />)}
          </div>
        </div>
      )}
    </div>
  );
}