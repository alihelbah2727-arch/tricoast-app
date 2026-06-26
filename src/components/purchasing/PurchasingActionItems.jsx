import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { format, isToday, isPast, parseISO } from 'date-fns';
import {
  AlertTriangle, CheckCircle2, Clock, Package, Truck,
  ChevronDown, ChevronRight, Zap, ExternalLink, ClipboardList
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

const isMaterialComplete = (m) =>
  m.material && m.material.trim() !== '' &&
  m.sku && m.sku.trim() !== '' &&
  ((m.unit_price || 0) > 0 || (m.material_allowance || 0) > 0);

function ActionRow({ icon: Icon, iconBg, iconColor, label, sub, linkTo, onClick, badge, badgeColor }) {
  const inner = (
    <div
      className="flex items-center gap-2.5 px-3 py-2 rounded-lg hover:bg-muted/60 transition-colors group cursor-pointer"
      onClick={onClick}
    >
      <div className={`p-1.5 rounded-md ${iconBg} shrink-0`}>
        <Icon className={`w-3.5 h-3.5 ${iconColor}`} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium text-foreground truncate">{label}</p>
        {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
      </div>
      {badge && (
        <span className={`text-xs font-semibold px-1.5 py-0.5 rounded-full ${badgeColor}`}>{badge}</span>
      )}
      <ExternalLink className="w-3 h-3 text-muted-foreground shrink-0 opacity-0 group-hover:opacity-60 transition-opacity" />
    </div>
  );

  if (linkTo) return <Link to={linkTo}>{inner}</Link>;
  return inner;
}

export default function PurchasingActionItems({ onTabChange }) {
  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState('urgent');
  const navigate = useNavigate();

  const { data: orders = [] } = useQuery({
    queryKey: ['purchasing-action-orders'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 500),
    staleTime: 60000,
  });

  const { data: quotes = [] } = useQuery({
    queryKey: ['purchasing-action-quotes'],
    queryFn: () => base44.entities.Quote.filter({ status: 'Sold' }, '-created_date', 300),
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

  const urgentItems = [
    ...overduePos.map(o => ({
      id: `overdue-${o.id}`,
      icon: AlertTriangle,
      iconBg: 'bg-red-50',
      iconColor: 'text-red-600',
      label: `Overdue PO — ${o.vendor_name || 'Unknown vendor'}`,
      sub: `Expected ${format(parseISO(o.expected_delivery_date), 'MMM d')} · ${o.customer_name || o.quote_number || ''}`,
      linkTo: `/material-order/${o.id}`,
      badge: 'Overdue',
      badgeColor: 'bg-red-100 text-red-700',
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
        sub: `${incomplete} item${incomplete !== 1 ? 's' : ''} missing info · Lead #${lead?.lead_number || q.lead_id?.slice(-6) || q.quote_number}`,
        linkTo: `/quote/${q.id}`,
        badge: `${incomplete} missing`,
        badgeColor: 'bg-amber-100 text-amber-700',
      };
    }),
    ...missingEtaQuotes.map(q => {
      const online = (materialsByQuote[q.id] || []).filter(m => m.source === 'Online' && !m.eta);
      const lead = q.lead_id ? leadByQuoteId[q.lead_id] : null;
      return {
        id: `eta-${q.id}`,
        icon: Clock,
        iconBg: 'bg-blue-50',
        iconColor: 'text-blue-600',
        label: `Missing ETAs — ${q.customer_name}`,
        sub: `${online.length} online item${online.length !== 1 ? 's' : ''} need ETAs · Lead #${lead?.lead_number || q.lead_id?.slice(-6) || q.quote_number}`,
        linkTo: `/quote/${q.id}`,
        badge: `${online.length} ETAs`,
        badgeColor: 'bg-blue-100 text-blue-700',
      };
    }),
    ...draftPos.map(o => ({
      id: `draft-${o.id}`,
      icon: ClipboardList,
      iconBg: 'bg-slate-50',
      iconColor: 'text-slate-500',
      label: `Draft PO not yet sent — ${o.vendor_name || 'Unknown vendor'}`,
      sub: o.customer_name || o.quote_number || '',
      linkTo: `/material-order/${o.id}`,
      badge: 'Draft',
      badgeColor: 'bg-slate-100 text-slate-600',
    })),
  ];

  const pendingItems = pendingDeliveries.map(o => ({
    id: `pending-${o.id}`,
    icon: Truck,
    iconBg: 'bg-indigo-50',
    iconColor: 'text-indigo-600',
    label: `Awaiting delivery — ${o.vendor_name || 'Unknown vendor'}`,
    sub: `${o.status === 'partial' ? 'Partial' : 'Sent'} · ${o.customer_name || o.quote_number || ''}${o.expected_delivery_date ? ` · Due ${format(parseISO(o.expected_delivery_date), 'MMM d')}` : ''}`,
    linkTo: `/material-order/${o.id}`,
  }));

  const urgentCount = urgentItems.length;
  const pendingCount = pendingItems.length;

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
          </div>
        </div>
      )}
    </div>
  );
}