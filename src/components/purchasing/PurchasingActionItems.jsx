import React, { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { format, isToday, isPast, parseISO } from 'date-fns';
import {
  AlertTriangle, CheckCircle2, Clock, Package, Truck,
  ChevronDown, ChevronRight, Zap, ExternalLink, ClipboardList,
  Edit, CheckCheck, ArrowRight, Loader2, PencilLine, Sparkles
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { computeEditedSoldQuotes } from '@/lib/editedSoldQuotes';
import { getAddOnType } from '@/lib/quoteUtils';
import { format as fmtDate, parseISO as fmtParseISO } from 'date-fns';

const isMaterialComplete = (m) =>
  m.material && m.material.trim() !== '' &&
  m.sku && m.sku.trim() !== '' &&
  ((m.unit_price || 0) > 0 || (m.material_allowance || 0) > 0);

function ActionRow({ icon: Icon, iconBg, iconColor, label, sub, linkTo, onClick, badge, badgeColor, actions = [] }) {
  return (
    <div className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-muted/40 transition-colors group">
      <div className={`p-1.5 rounded-md ${iconBg} shrink-0`}>
        <Icon className={`w-3.5 h-3.5 ${iconColor}`} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium text-foreground truncate">{label}</p>
        {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
      </div>
      {badge && (
        <span className={`text-xs font-semibold px-1.5 py-0.5 rounded-full shrink-0 ${badgeColor}`}>{badge}</span>
      )}
      <div className="flex gap-1 shrink-0 items-center">
        {actions.map((action, i) =>
          action.to ? (
            <Link key={i} to={action.to}>
              <button className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-colors ${action.className || 'bg-muted hover:bg-muted/80 text-foreground'}`}>
                {action.icon && <action.icon className="w-3 h-3" />}
                {action.label}
              </button>
            </Link>
          ) : (
            <button
              key={i}
              onClick={e => { e.stopPropagation(); action.onClick?.(); }}
              disabled={action.loading}
              className={`flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-colors disabled:opacity-50 ${action.className || 'bg-muted hover:bg-muted/80 text-foreground'}`}
            >
              {action.loading ? <Loader2 className="w-3 h-3 animate-spin" /> : action.icon && <action.icon className="w-3 h-3" />}
              {action.label}
            </button>
          )
        )}
      </div>
    </div>
  );
}

export default function PurchasingActionItems({ onTabChange }) {
  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState('urgent');
  const [markingArrived, setMarkingArrived] = useState(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: orders = [] } = useQuery({
    queryKey: ['purchasing-action-orders'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 500),
    staleTime: 60000,
  });

  const { data: quotes = [] } = useQuery({
    queryKey: ['purchasing-action-quotes'],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full'] } }, '-created_date', 2000),
    staleTime: 60000,
  });

  const { data: leads = [] } = useQuery({
    queryKey: ['purchasing-action-leads'],
    queryFn: () => base44.entities.Lead.list(null, 500),
    staleTime: 60000,
  });

  const leadByQuoteId = useMemo(() => {
    const map = {};
    leads.forEach(l => { if (l.id) map[l.id] = l; });
    return map;
  }, [leads]);

  const { data: materialLineItems = [] } = useQuery({
    queryKey: ['purchasing-action-materials'],
    queryFn: () => base44.entities.MaterialLineItem.list('-created_date', 2000),
    staleTime: 60000,
  });

  const { data: materialLogs = [] } = useQuery({
    queryKey: ['purchasing-action-material-logs'],
    queryFn: () => base44.entities.MaterialLineItemLog.list('-created_date', 2000),
    staleTime: 0,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
  });

  // --- Compute action items ---

  // 1. Overdue POs (sent/partial, past expected delivery)
  const overduePos = useMemo(() =>
    orders.filter(o =>
      (o.status === 'sent' || o.status === 'partial') &&
      o.expected_delivery_date &&
      isPast(parseISO(o.expected_delivery_date))
    ),
    [orders]
  );

  // 2. POs still in draft (never sent)
  const draftPos = useMemo(() =>
    orders.filter(o => o.status === 'draft' || !o.status),
    [orders]
  );

  // 3. Sold quotes with incomplete material info
  const soldQuoteIds = useMemo(() => new Set(quotes.map(q => q.id)), [quotes]);
  const quoteById = useMemo(() => {
    const m = {};
    quotes.forEach(q => { m[q.id] = q; });
    return m;
  }, [quotes]);

  const materialsByQuote = useMemo(() => {
    const m = {};
    materialLineItems.forEach(item => {
      if (!item.quote_id) return;
      if (!m[item.quote_id]) m[item.quote_id] = [];
      m[item.quote_id].push(item);
    });
    return m;
  }, [materialLineItems]);

  const incompleteMaterialQuotes = useMemo(() => {
    return quotes.filter(q => {
      const mats = materialsByQuote[q.id] || [];
      return mats.length > 0 && mats.some(m => !isMaterialComplete(m));
    });
  }, [quotes, materialsByQuote]);

  // 4. Online materials missing ETA
  const missingEtaQuotes = useMemo(() => {
    return quotes.filter(q => {
      const onlineItems = (materialsByQuote[q.id] || []).filter(m => m.source === 'Online');
      return onlineItems.length > 0 && onlineItems.some(m => !m.eta);
    });
  }, [quotes, materialsByQuote]);

  // 5. Materials not yet received (ordered/shipped)
  const pendingDeliveries = useMemo(() =>
    orders.filter(o => o.status === 'sent' || o.status === 'partial').slice(0, 8),
    [orders]
  );

  // 6. Materials edited on a sold job since it was sold
  const editedSoldQuotes = useMemo(
    () => computeEditedSoldQuotes(quotes, materialLogs),
    [quotes, materialLogs]
  );

  // 7. New Add-on / AFS quotes with no materials set up yet
  const newAddOnQuotes = useMemo(() => {
    return quotes.filter(q => {
      const addOnType = getAddOnType(q);
      if (!addOnType) return false;
      const mats = materialsByQuote[q.id] || [];
      return mats.length === 0;
    });
  }, [quotes, materialsByQuote]);

  const markArrived = async (orderId) => {
    setMarkingArrived(orderId);
    try {
      await base44.entities.MaterialOrder.update(orderId, { materials_arrived_date: new Date().toISOString().split('T')[0] });
      queryClient.invalidateQueries({ queryKey: ['purchasing-action-orders'] });
      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      toast.success('Marked as arrived');
    } catch { toast.error('Failed to update'); }
    setMarkingArrived(null);
  };

  const urgentItems = [
    ...overduePos.map(o => ({
      id: `overdue-${o.id}`,
      icon: AlertTriangle,
      iconBg: 'bg-red-50',
      iconColor: 'text-red-600',
      label: `Overdue PO — ${o.vendor_name || 'Unknown vendor'}`,
      sub: `Expected ${format(parseISO(o.expected_delivery_date), 'MMM d')} · ${o.customer_name || o.quote_number || ''}`,
      badge: 'Overdue',
      badgeColor: 'bg-red-100 text-red-700',
      actions: [
        { label: 'Mark Arrived', icon: CheckCheck, loading: markingArrived === o.id, onClick: () => markArrived(o.id), className: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' },
        { label: 'View PO', icon: ArrowRight, to: `/material-order-edit/${o.id}`, className: 'bg-muted hover:bg-muted/80 text-foreground' },
      ],
    })),
    ...incompleteMaterialQuotes.map(q => {
      const mats = materialsByQuote[q.id] || [];
      const incomplete = mats.filter(m => !isMaterialComplete(m)).length;
      const lead = q.lead_id ? leadByQuoteId[q.lead_id] : null;
      return {
        id: `incomplete-${q.id}`,
        icon: Package,
        iconBg: 'bg-amber-50',
        iconColor: 'text-amber-600',
        label: `Incomplete materials — ${q.customer_name}`,
        sub: `${incomplete} item${incomplete !== 1 ? 's' : ''} missing info · ${q.quote_number}`,
        badge: `${incomplete} missing`,
        badgeColor: 'bg-amber-100 text-amber-700',
        actions: [
          { label: 'Fix Materials', icon: Edit, to: `/quote/${q.id}`, className: 'bg-amber-50 text-amber-700 hover:bg-amber-100' },
        ],
      };
    }),
    ...missingEtaQuotes.map(q => {
      const online = (materialsByQuote[q.id] || []).filter(m => m.source === 'Online' && !m.eta);
      return {
        id: `eta-${q.id}`,
        icon: Clock,
        iconBg: 'bg-blue-50',
        iconColor: 'text-blue-600',
        label: `Missing ETAs — ${q.customer_name}`,
        sub: `${online.length} online item${online.length !== 1 ? 's' : ''} need ETAs · ${q.quote_number}`,
        badge: `${online.length} ETAs`,
        badgeColor: 'bg-blue-100 text-blue-700',
        actions: [
          { label: 'Add ETAs', icon: Clock, to: `/quote/${q.id}`, className: 'bg-blue-50 text-blue-700 hover:bg-blue-100' },
        ],
      };
    }),
    ...draftPos.map(o => ({
      id: `draft-${o.id}`,
      icon: ClipboardList,
      iconBg: 'bg-slate-50',
      iconColor: 'text-slate-500',
      label: `Draft PO not yet sent — ${o.vendor_name || 'Unknown vendor'}`,
      sub: o.customer_name || o.quote_number || '',
      badge: 'Draft',
      badgeColor: 'bg-slate-100 text-slate-600',
      actions: [
        { label: 'Edit & Send', icon: Edit, to: `/material-order-edit/${o.id}`, className: 'bg-primary/10 text-primary hover:bg-primary/20' },
      ],
    })),
    ...editedSoldQuotes.map(({ quote: q, count, latest }) => ({
      id: `edited-${q.id}`,
      icon: PencilLine,
      iconBg: 'bg-purple-50',
      iconColor: 'text-purple-700',
      label: `Materials edited — ${q.customer_name}`,
      sub: `${count} change${count !== 1 ? 's' : ''} since sold${latest ? ` · last ${fmtDate(fmtParseISO(latest), 'MMM d')}` : ''} · ${q.quote_number}`,
      badge: `${count} edit${count !== 1 ? 's' : ''}`,
      badgeColor: 'bg-purple-100 text-purple-700',
      actions: [
        { label: 'Review', icon: ArrowRight, to: `/material-order/${q.id}`, className: 'bg-purple-50 text-purple-700 hover:bg-purple-100' },
      ],
    })),
  ];

  const newAddOnItems = newAddOnQuotes.map(q => {
    const addOnType = getAddOnType(q);
    const typeLabel = addOnType === 'afs' ? 'AFS' : addOnType === 'credit' ? 'Credit (CR)' : 'Add-on (A+)';
    return {
      id: `new-addon-${q.id}`,
      icon: Sparkles,
      iconBg: 'bg-orange-50',
      iconColor: 'text-orange-600',
      label: `New ${typeLabel} — ${q.customer_name}`,
      sub: `No materials set up yet · ${q.quote_number}`,
      badge: 'NEW',
      badgeColor: 'bg-orange-100 text-orange-700',
      actions: [
        { label: 'Set Up Materials', icon: ArrowRight, to: `/material-order-create?quoteId=${q.id}`, className: 'bg-orange-50 text-orange-700 hover:bg-orange-100' },
      ],
    };
  });

  const pendingItems = pendingDeliveries.map(o => ({
    id: `pending-${o.id}`,
    icon: Truck,
    iconBg: 'bg-indigo-50',
    iconColor: 'text-indigo-600',
    label: `Awaiting delivery — ${o.vendor_name || 'Unknown vendor'}`,
    sub: `${o.status === 'partial' ? 'Partial' : 'Sent'} · ${o.customer_name || o.quote_number || ''}${o.expected_delivery_date ? ` · Due ${format(parseISO(o.expected_delivery_date), 'MMM d')}` : ''}`,
    actions: [
      { label: 'Mark Arrived', icon: CheckCheck, loading: markingArrived === o.id, onClick: () => markArrived(o.id), className: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' },
      { label: 'View', icon: ArrowRight, to: `/material-order-edit/${o.id}`, className: 'bg-muted hover:bg-muted/80 text-foreground' },
    ],
  }));

  const urgentCount = urgentItems.length;
  const pendingCount = pendingItems.length;
  const newAddOnCount = newAddOnItems.length;

  return (
    <div className="border rounded-xl bg-card shadow-sm mb-6">
      {/* Header */}
      <button
        className="w-full flex items-center justify-between px-4 py-3 text-left"
        onClick={() => setOpen(o => !o)}
      >
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-primary/10">
            <Zap className="w-4 h-4 text-primary" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">Purchasing Action Items</p>
            <p className="text-xs text-muted-foreground">Items requiring your attention</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {urgentCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 text-xs font-semibold">
              {urgentCount} urgent
            </span>
          )}
          {urgentCount === 0 && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold">
              All clear
            </span>
          )}
          {open ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
        </div>
      </button>

      {open && (
        <div className="border-t">
          {/* Tabs */}
          <div className="flex gap-0 border-b px-4">
            <button
              onClick={() => setTab('urgent')}
              className={`px-4 py-2 text-xs font-medium border-b-2 transition-all -mb-px ${tab === 'urgent' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
            >
              Needs Action ({urgentCount})
            </button>
            <button
              onClick={() => setTab('pending')}
              className={`px-4 py-2 text-xs font-medium border-b-2 transition-all -mb-px ${tab === 'pending' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
            >
              Awaiting Delivery ({pendingCount})
            </button>
            <button
              onClick={() => setTab('new-addons')}
              className={`px-4 py-2 text-xs font-medium border-b-2 transition-all -mb-px ${tab === 'new-addons' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
            >
              New Add-ons ({newAddOnCount})
            </button>
          </div>

          <div className="px-2 py-2 max-h-64 overflow-y-auto">
            {tab === 'urgent' && (
              urgentItems.length === 0
                ? <p className="text-xs text-muted-foreground text-center py-6">🎉 All caught up — no urgent purchasing actions!</p>
                : urgentItems.map(item => <ActionRow key={item.id} {...item} />)
            )}
            {tab === 'pending' && (
              pendingItems.length === 0
                ? <p className="text-xs text-muted-foreground text-center py-6">No orders currently awaiting delivery.</p>
                : pendingItems.map(item => <ActionRow key={item.id} {...item} />)
            )}
            {tab === 'new-addons' && (
              newAddOnItems.length === 0
                ? <p className="text-xs text-muted-foreground text-center py-6">No new add-on / AFS quotes awaiting material setup.</p>
                : newAddOnItems.map(item => <ActionRow key={item.id} {...item} />)
            )}
          </div>
        </div>
      )}
    </div>
  );
}