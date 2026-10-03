import React, { useState, useMemo } from 'react';
import { useQuery, useQueryClient, useMutation } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/use-toast';
import { Search, CheckCircle2, Circle, ChevronDown, ChevronRight, ExternalLink, PenLine, Undo2 } from 'lucide-react';
import AddOnTypeBadge from '@/components/quote/AddOnTypeBadge';

export const CHECKLIST_STEPS = [
  { key: 'p1_verified',            label: 'P1 Payment Verified',                     description: 'Finance has verified the first payment' },
  { key: 'po_sent',                label: 'PO Sent to Vendor',                       description: 'Purchase order emailed to supplier' },
  { key: 'quotes_received',        label: 'Quotes Received',                         description: 'Quotes received from Home Depot or vendor' },
  { key: 'online_order_placed',    label: 'Online Order Date Set',                   description: 'Online order date recorded; mark Received once confirmed, or log a reason code if not received' },
  { key: 'rough_materials',        label: 'Rough Materials Generated',               description: 'Rough material list created for this job' },
  { key: 'rough_approved',         label: 'Rough Materials Approved',                description: 'PM has reviewed and approved the rough materials list' },
  { key: 'final_order_sent',       label: 'Final Order Sent to Home Depot / Vendor', description: 'Final order submitted to Home Depot or vendor' },
  { key: 'order_confirmation',     label: 'Confirmation Received',                   description: 'Vendor/HD confirmed they received the order' },
  { key: 'materials_delivered',    label: 'Materials Delivered to Site',              description: 'Materials arrived date has been recorded' },
];

export function StepBadge({ state }) {
  if (state === 'done') return <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />;
  if (state === 'partial') return <Circle className="w-5 h-5 text-amber-500 fill-amber-400/25 shrink-0" />;
  return <Circle className="w-5 h-5 text-muted-foreground/40 shrink-0" />;
}

function QuoteChecklistRow({ quote, report, materialOrder, materialLineItems, roughMaterialLists, canEdit, onToggleStep, onSetOnlineOrderStatus }) {
  const [open, setOpen] = useState(false);
  const [showReason, setShowReason] = useState(false);
  const [reason, setReason] = useState('');
  const navigate = useNavigate();

  const { steps, poSentState } = useMemo(() => {
    // "PO Sent to Vendor" is tracked per material line item: a line is "sent"
    // once it has a po_sent_date (stamped by the Send PO / Send Selected flows).
    // The step is complete (green) when every material on the job has been sent.
    // It is partial (yellow) once at least one material is sent but not all.
    // Optional materials (is_optional) are not ordered, so exclude them from PO-sent readiness.
    const items = materialLineItems.filter(m => m.quote_id === quote.id && !m.is_optional);
    const poItems = items.filter(m => m.material);
    const poTotal = poItems.length;
    const poSent = poItems.filter(m => m.po_sent_date).length;
    const poComplete = poTotal > 0 && poSent === poTotal;
    const anyOrdered = !!materialOrder?.po_email_sent_date
      || !!materialOrder?.finished_vendor_order_date
      || !!materialOrder?.rough_vendor_order_date;
    const poDone = poComplete || anyOrdered;
    const poPartial = !poDone && poSent > 0;

    const onlineItems = items.filter(m => m.source === 'Online');
    const hasOnlineOrderDate = onlineItems.length > 0 && onlineItems.every(m => m.eta);
    const onlineReceived = !!materialOrder?.online_order_received;
    const hasRoughMaterials = roughMaterialLists.some(r => r.quote_id === quote.id);

    const roughApproved = roughMaterialLists.filter(r => r.quote_id === quote.id).some(r => r.status === 'approved') || !!materialOrder?.rough_materials_approved_date;

    return {
      steps: {
        p1_verified:         !!report?.payment_1_verified,
        po_sent:             poDone,
        quotes_received:     !!materialOrder?.quotes_received_date,
        online_order_placed: onlineItems.length === 0 || (hasOnlineOrderDate && onlineReceived),
        rough_materials:     hasRoughMaterials,
        rough_approved:      roughApproved,
        final_order_sent:    !!materialOrder?.final_order_sent_date || !!materialOrder?.finished_vendor_order_date || !!materialOrder?.rough_vendor_order_date,
        order_confirmation:  !!materialOrder?.order_confirmation_received_date,
        materials_delivered: !!materialOrder?.materials_arrived_date,
      },
      poSentState: {
        total: poTotal,
        sent: poSent,
        done: poDone,
        partial: poPartial,
        unsent: poItems.filter(m => !m.po_sent_date).map(m => m.material),
      },
    };
  }, [quote, report, materialOrder, materialLineItems, roughMaterialLists]); // eslint-disable-line

  const overrides = (materialOrder && materialOrder.checklist_overrides) || {};
  const effective = useMemo(() => {
    const e = {};
    CHECKLIST_STEPS.forEach(s => {
      const has = Object.prototype.hasOwnProperty.call(overrides, s.key);
      e[s.key] = has ? !!overrides[s.key] : steps[s.key];
    });
    return e;
  }, [steps, overrides]); // eslint-disable-line

  // Visual state for the PO Sent step: green when complete, amber when partial,
  // grey when nothing has been sent yet. Manual overrides force done/none.
  const poSentDisplayState = useMemo(() => {
    if (Object.prototype.hasOwnProperty.call(overrides, 'po_sent')) return overrides['po_sent'] ? 'done' : 'none';
    if (poSentState.done) return 'done';
    if (poSentState.partial) return 'partial';
    return 'none';
  }, [overrides, poSentState]); // eslint-disable-line

  const onlineOrderDisplayState = useMemo(() => {
    if (Object.prototype.hasOwnProperty.call(overrides, 'online_order_placed')) return overrides['online_order_placed'] ? 'done' : 'none';
    const onlineItems = materialLineItems.filter(m => m.quote_id === quote.id && m.source === 'Online' && !m.is_optional);
    if (onlineItems.length === 0) return 'done';
    if (!onlineItems.every(m => m.eta)) return 'none';
    return materialOrder?.online_order_received ? 'done' : 'partial';
  }, [materialLineItems, quote, materialOrder, overrides]); // eslint-disable-line

  const handleMarkReceived = () => onSetOnlineOrderStatus?.(materialOrder, true, '');
  const handleUndoReceived = () => onSetOnlineOrderStatus?.(materialOrder, false, '');
  const handleSaveReason = () => {
    if (!reason.trim()) return;
    onSetOnlineOrderStatus?.(materialOrder, false, reason.trim());
    setShowReason(false);
    setReason('');
  };

  const handleToggle = (s) => {
    if (!canEdit || !materialOrder?.id) return;
    const has = Object.prototype.hasOwnProperty.call(overrides, s.key);
    let next;
    if (has) {
      next = { ...overrides };
      delete next[s.key];
      if (Object.keys(next).length === 0) next = {};
    } else {
      next = { ...overrides, [s.key]: !steps[s.key] };
    }
    onToggleStep(materialOrder, next);
  };

  const completedCount = Object.values(effective).filter(Boolean).length;
  const pct = Math.round((completedCount / CHECKLIST_STEPS.length) * 100);
  const allDone = completedCount === CHECKLIST_STEPS.length;

  return (
    <Card className={`overflow-hidden ${allDone ? 'border-emerald-200' : ''}`}>
      <button
        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/30 transition-colors text-left"
        onClick={() => setOpen(o => !o)}
      >
        {/* Progress circle */}
        <div className="relative w-10 h-10 shrink-0">
          <svg className="w-10 h-10 -rotate-90" viewBox="0 0 36 36">
            <circle cx="18" cy="18" r="15" fill="none" stroke="hsl(var(--muted))" strokeWidth="3" />
            <circle
              cx="18" cy="18" r="15" fill="none"
              stroke={allDone ? '#10b981' : 'hsl(var(--primary))'}
              strokeWidth="3"
              strokeDasharray={`${pct * 0.942} 94.2`}
            />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-[9px] font-bold text-foreground">{pct}%</span>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-sm truncate">{quote.customer_name}</span>
            <span className="text-xs font-mono text-muted-foreground shrink-0">{quote.quote_number}</span>
            <AddOnTypeBadge quote={quote} />
          </div>
          <div className="text-xs text-muted-foreground truncate">
            {quote.renovation_type}{quote.customer_address ? ` · ${quote.customer_address}` : ''}
          </div>
        </div>

        {/* Mini step dots */}
        <div className="hidden sm:flex items-center gap-1 shrink-0">
          {CHECKLIST_STEPS.map(s => (
            <div
              key={s.key}
              className={`w-2 h-2 rounded-full ${
                s.key === 'po_sent'
                  ? (poSentDisplayState === 'done' ? 'bg-emerald-500' : poSentDisplayState === 'partial' ? 'bg-amber-400' : 'bg-muted-foreground/20')
                  : s.key === 'online_order_placed'
                    ? (onlineOrderDisplayState === 'done' ? 'bg-emerald-500' : onlineOrderDisplayState === 'partial' ? 'bg-amber-400' : 'bg-muted-foreground/20')
                    : (effective[s.key] ? 'bg-emerald-500' : 'bg-muted-foreground/20')
              }`}
              title={s.label}
            />
          ))}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
            allDone ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
            completedCount >= 3 ? 'bg-blue-50 text-blue-700 border border-blue-200' :
            'bg-amber-50 text-amber-700 border border-amber-200'
          }`}>
            {completedCount}/{CHECKLIST_STEPS.length}
          </span>
          {open ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
        </div>
      </button>

      {open && (
        <div className="border-t px-4 py-3 space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            {CHECKLIST_STEPS.map(s => {
              const overridden = Object.prototype.hasOwnProperty.call(overrides, s.key);
              return (
                <div
                  key={s.key}
                  className={`flex items-start gap-2.5 ${canEdit ? 'cursor-pointer hover:bg-muted/40 rounded -mx-1 px-1 transition-colors' : ''}`}
                  onClick={canEdit ? () => handleToggle(s) : undefined}
                  title={canEdit ? 'Click to toggle / override' : undefined}
                >
                  <StepBadge state={s.key === 'po_sent' ? poSentDisplayState : s.key === 'online_order_placed' ? onlineOrderDisplayState : (effective[s.key] ? 'done' : 'none')} />
                  <div className="flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className={`text-xs font-medium leading-snug ${effective[s.key] ? 'text-foreground' : 'text-muted-foreground'}`}>{s.label}</p>
                      {overridden && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded px-1 py-px" title="Manually overridden">
                          <PenLine className="w-2.5 h-2.5" /> Override
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground leading-snug">{s.description}</p>
                    {s.key === 'po_sent' && poSentState.total > 0 && (
                      <div className="mt-1 space-y-1">
                        <span className={`inline-block text-[10px] px-1.5 py-0.5 rounded-full font-medium ${
                          poSentDisplayState === 'done' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                          poSentDisplayState === 'partial' ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                          'bg-muted text-muted-foreground'
                        }`}>
                          {poSentState.sent}/{poSentState.total} materials sent
                        </span>
                        {poSentDisplayState !== 'done' && poSentState.unsent.length > 0 && (
                          <p className="text-[10px] text-muted-foreground leading-snug">
                            Not sent yet: {poSentState.unsent.slice(0, 5).join(', ')}{poSentState.unsent.length > 5 ? ` +${poSentState.unsent.length - 5} more` : ''}
                          </p>
                        )}
                      </div>
                    )}
                    {s.key === 'online_order_placed' && (() => {
                      const onlineItems = materialLineItems.filter(m => m.quote_id === quote.id && m.source === 'Online' && !m.is_optional);
                      if (onlineItems.length === 0) return null;
                      if (!onlineItems.every(m => m.eta)) {
                        return <p className="mt-1 text-[10px] text-muted-foreground leading-snug">Set an ETA on online items to enable the received action.</p>;
                      }
                      const received = !!materialOrder?.online_order_received;
                      const notReceivedReason = materialOrder?.online_order_not_received_reason;
                      return (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {received ? (
                            <>
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5">
                                <CheckCircle2 className="w-2.5 h-2.5" /> Received
                              </span>
                              {canEdit && (
                                <button onClick={handleUndoReceived} className="text-[10px] text-muted-foreground hover:underline">Undo</button>
                              )}
                            </>
                          ) : notReceivedReason ? (
                            <>
                              <span className="text-[10px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded px-1.5 py-0.5">Not received: {notReceivedReason}</span>
                              {canEdit && (
                                <button onClick={() => { setReason(notReceivedReason); setShowReason(true); }} className="text-[10px] text-muted-foreground hover:underline">Edit</button>
                              )}
                            </>
                          ) : canEdit ? (
                            <>
                              <button onClick={handleMarkReceived} className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5 hover:bg-emerald-100">
                                <CheckCircle2 className="w-2.5 h-2.5" /> Mark Received
                              </button>
                              <button onClick={() => setShowReason(v => !v)} className="text-[10px] font-medium text-red-700 bg-red-50 border border-red-200 rounded px-1.5 py-0.5 hover:bg-red-100">
                                Not Received
                              </button>
                            </>
                          ) : null}
                          {showReason && canEdit && (
                            <div className="flex items-center gap-1.5 w-full mt-1">
                              <Input value={reason} onChange={e => setReason(e.target.value)} placeholder="Reason code (e.g. backorder, cancelled, wrong item)" className="h-7 text-[11px] py-0 flex-1" />
                              <Button size="sm" className="h-7 px-2 text-[11px]" onClick={handleSaveReason} disabled={!reason.trim()}>Save</Button>
                              <Button size="sm" variant="ghost" className="h-7 px-2 text-[11px]" onClick={() => setShowReason(false)}>Cancel</Button>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="pt-2 flex justify-between items-center">
            {canEdit && Object.keys(overrides).length > 0 ? (
              <button
                onClick={() => onToggleStep(materialOrder, {})}
                className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground hover:underline"
              >
                <Undo2 className="w-3.5 h-3.5" /> Reset overrides
              </button>
            ) : <span />}
            <button
              onClick={() => navigate(`/material-order/${quote.id}`)}
              className="flex items-center gap-1.5 text-xs text-primary hover:underline"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Open PO Page
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}

export default function PurchasingChecklist() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const canEdit = user?.role === 'admin' || user?.role === 'po_orderer';
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('in_progress');
  const [showP1Only, setShowP1Only] = useState(false);

  const overrideMutation = useMutation({
    mutationFn: async ({ materialOrder, overrides }) => {
      await base44.entities.MaterialOrder.update(materialOrder.id, { checklist_overrides: overrides });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['purchasing-checklist-orders'] });
      toast({ title: 'Checklist updated' });
    },
    onError: () => toast({ title: 'Could not update checklist', variant: 'destructive' }),
  });

  const onlineOrderMutation = useMutation({
    mutationFn: async ({ materialOrder, received, reason }) => {
      await base44.entities.MaterialOrder.update(materialOrder.id, {
        online_order_received: received,
        online_order_not_received_reason: received ? '' : (reason || ''),
        online_order_received_at: new Date().toISOString(),
      });
    },
    onSuccess: (_d, vars) => {
      queryClient.invalidateQueries({ queryKey: ['purchasing-checklist-orders'] });
      toast({ title: vars.received ? 'Online order marked received' : 'Not-received reason saved' });
    },
    onError: () => toast({ title: 'Could not update online order status', variant: 'destructive' }),
  });

  const handleSetOnlineOrderStatus = (materialOrder, received, reason) => {
    if (!materialOrder?.id) {
      toast({ title: 'No material order for this job', description: 'Open the PO page to create one first.', variant: 'destructive' });
      return;
    }
    onlineOrderMutation.mutate({ materialOrder, received, reason });
  };

  const handleToggleStep = (materialOrder, nextOverrides) => {
    if (!materialOrder?.id) {
      toast({ title: 'No material order for this job', description: 'Open the PO page to create one first.', variant: 'destructive' });
      return;
    }
    overrideMutation.mutate({ materialOrder, overrides: nextOverrides });
  };

  const { data: quotes = [], isLoading } = useQuery({
    queryKey: ['purchasing-checklist-quotes'],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full'] } }, '-updated_date', 2000),
    enabled: !!user,
    staleTime: 30000,
  });

  const { data: reports = [] } = useQuery({
    queryKey: ['purchasing-checklist-reports'],
    queryFn: () => base44.entities.QuoteReport.list(null, 2000),
    enabled: !!user,
    staleTime: 30000,
  });

  const { data: materialOrders = [] } = useQuery({
    queryKey: ['purchasing-checklist-orders'],
    queryFn: () => base44.entities.MaterialOrder.list(null, 2000),
    enabled: !!user,
    staleTime: 30000,
  });

  const { data: materialLineItems = [] } = useQuery({
    queryKey: ['purchasing-checklist-line-items'],
    queryFn: () => base44.entities.MaterialLineItem.list(null, 5000),
    enabled: quotes.length > 0,
    staleTime: 30000,
  });

  const { data: roughMaterialLists = [] } = useQuery({
    queryKey: ['purchasing-checklist-rough-lists'],
    queryFn: () => base44.entities.RoughMaterialList.list(null, 2000),
    enabled: !!user,
    staleTime: 30000,
  });

  const reportMap = useMemo(() => {
    const m = {};
    reports.forEach(r => { if (r.quote_id) m[r.quote_id] = r; });
    return m;
  }, [reports]);

  const materialOrderMap = useMemo(() => {
    const m = {};
    materialOrders.forEach(o => { if (o.quote_id) m[o.quote_id] = o; });
    return m;
  }, [materialOrders]);

  // P1-verified quotes subset; base list defaults to ALL sold jobs
  const p1Quotes = useMemo(() => quotes.filter(q => reportMap[q.id]?.payment_1_verified), [quotes, reportMap]);
  const baseQuotes = showP1Only ? p1Quotes : quotes;

  const getCompletedCount = (q) => {
    const report = reportMap[q.id];
    const materialOrder = materialOrderMap[q.id];
    const items = materialLineItems.filter(m => m.quote_id === q.id && !m.is_optional);
    const onlineItems = items.filter(m => m.source === 'Online');
    const onlineReceivedDone = onlineItems.length === 0 || (onlineItems.every(m => m.eta) && !!materialOrder?.online_order_received);
    const anyOrdered = !!materialOrder?.po_email_sent_date || !!materialOrder?.finished_vendor_order_date || !!materialOrder?.rough_vendor_order_date;
    const poItems = items.filter(m => m.material);
    const poDone = (poItems.length > 0 && poItems.every(m => m.po_sent_date)) || anyOrdered;
    const hasRoughMaterials = roughMaterialLists.some(r => r.quote_id === q.id);
    const allArrived = items.length > 0 && items.every(m => m.received_on_site);
    const roughApproved = roughMaterialLists.filter(r => r.quote_id === q.id).some(r => r.status === 'approved') || !!materialOrder?.rough_materials_approved_date;
    const keys = ['p1_verified','po_sent','quotes_received','online_order_placed','rough_materials','rough_approved','final_order_sent','order_confirmation','materials_delivered'];
    const overrides = (materialOrder && materialOrder.checklist_overrides) || {};
    const derived = [
      !!report?.payment_1_verified,
      poDone,
      !!materialOrder?.quotes_received_date,
      onlineReceivedDone,
      hasRoughMaterials,
      roughApproved,
      !!materialOrder?.final_order_sent_date || !!materialOrder?.finished_vendor_order_date || !!materialOrder?.rough_vendor_order_date,
      !!materialOrder?.order_confirmation_received_date,
      !!materialOrder?.materials_arrived_date,
    ];
    return derived.map((v, i) => (Object.prototype.hasOwnProperty.call(overrides, keys[i]) ? !!overrides[keys[i]] : v)).filter(Boolean).length;
  };

  const filtered = useMemo(() => {
    let result = baseQuotes;
    if (filterStatus === 'in_progress') result = result.filter(q => getCompletedCount(q) < CHECKLIST_STEPS.length);
    else if (filterStatus === 'complete') result = result.filter(q => getCompletedCount(q) === CHECKLIST_STEPS.length);
    if (search) {
      const s = search.toLowerCase();
      result = result.filter(q =>
        q.customer_name?.toLowerCase().includes(s) ||
        q.quote_number?.toLowerCase().includes(s) ||
        q.renovation_type?.toLowerCase().includes(s) ||
        q.customer_address?.toLowerCase().includes(s)
      );
    }
    return result.sort((a, b) => getCompletedCount(b) - getCompletedCount(a));
  }, [baseQuotes, filterStatus, search, reports, materialOrders, materialLineItems, roughMaterialLists]);

  const completeCount = useMemo(() => baseQuotes.filter(q => getCompletedCount(q) === CHECKLIST_STEPS.length).length, [baseQuotes, reports, materialOrders, materialLineItems, roughMaterialLists]);
  const inProgressCount = baseQuotes.length - completeCount;

  if (isLoading) {
    return <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>;
  }

  return (
    <div className="space-y-5">
      {/* Summary */}
      <div className="flex flex-wrap gap-3">
        <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-2 text-sm">
          <span className="font-semibold text-blue-800">{baseQuotes.length}</span>
          <span className="text-blue-600 ml-1">{showP1Only ? 'P1 Verified Jobs' : 'Sold Jobs'}</span>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-2 text-sm">
          <span className="font-semibold text-amber-800">{inProgressCount}</span>
          <span className="text-amber-600 ml-1">In Progress</span>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2 text-sm">
          <span className="font-semibold text-emerald-800">{completeCount}</span>
          <span className="text-emerald-600 ml-1">All Steps Complete</span>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 flex-wrap">
        <div className="relative flex-1 max-w-sm min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search customer, quote #, type…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex gap-1.5">
          {[
            { id: false, label: 'All Sold Jobs' },
            { id: true,  label: 'P1 Verified Only' },
          ].map(f => (
            <button
              key={String(f.id)}
              onClick={() => setShowP1Only(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                showP1Only === f.id
                  ? 'bg-secondary text-secondary-foreground shadow-sm'
                  : 'bg-muted text-muted-foreground hover:bg-muted/80'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5">
          {[
            { id: 'in_progress', label: 'In Progress' },
            { id: 'complete',    label: 'Complete' },
            { id: 'all',         label: 'All' },
          ].map(f => (
            <button
              key={f.id}
              onClick={() => setFilterStatus(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                filterStatus === f.id
                  ? 'bg-secondary text-secondary-foreground shadow-sm'
                  : 'bg-muted text-muted-foreground hover:bg-muted/80'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Step Legend */}
      <div className="hidden sm:flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground bg-muted/40 rounded-lg px-3 py-2">
        {CHECKLIST_STEPS.map((s, i) => (
          <span key={s.key}><span className="font-semibold text-foreground">{i + 1}.</span> {s.label}</span>
        ))}
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <CheckCircle2 className="w-12 h-12 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-muted-foreground">No jobs match this filter.</p>
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map(q => (
            <QuoteChecklistRow
              key={q.id}
              quote={q}
              report={reportMap[q.id]}
              materialOrder={materialOrderMap[q.id]}
              materialLineItems={materialLineItems}
              roughMaterialLists={roughMaterialLists}
              canEdit={canEdit}
              onToggleStep={handleToggleStep}
              onSetOnlineOrderStatus={handleSetOnlineOrderStatus}
            />
          ))}
        </div>
      )}
      <p className="text-xs text-muted-foreground">Showing {filtered.length} of {baseQuotes.length} {showP1Only ? 'P1-verified' : 'sold'} jobs</p>
    </div>
  );
}