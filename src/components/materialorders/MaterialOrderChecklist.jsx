import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/use-toast';
import { CheckCircle2, PenLine, Undo2 } from 'lucide-react';
import { CHECKLIST_STEPS, StepBadge } from '@/components/purchasing/PurchasingChecklist';

// Compact purchasing checklist embedded directly inside a Material Order row.
// Ties the 9-step Purchasing Hub checklist to the PO so everything lives on
// one page (the Material Orders tab) instead of a separate Checklist tab.
export default function MaterialOrderChecklist({ quote, materialOrder, materialLineItems, report, canEdit }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [showReason, setShowReason] = useState(false);
  const [reason, setReason] = useState('');

  const { data: roughMaterialLists = [] } = useQuery({
    queryKey: ['purchasing-checklist-rough-lists'],
    queryFn: () => base44.entities.RoughMaterialList.list(null, 2000),
    staleTime: 30000,
  });

  const { steps, poSentState } = useMemo(() => {
    const items = (materialLineItems || []).filter(m => m.quote_id === quote.id);
    const poItems = items.filter(m => m.material);
    const poTotal = poItems.length;
    const poSent = poItems.filter(m => m.po_sent_date).length;
    const poComplete = poTotal > 0 && poSent === poTotal;
    const anyOrdered = !!materialOrder?.po_email_sent_date || !!materialOrder?.finished_vendor_order_date || !!materialOrder?.rough_vendor_order_date;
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
      poSentState: { total: poTotal, sent: poSent, done: poDone, partial: poPartial, unsent: poItems.filter(m => !m.po_sent_date).map(m => m.material) },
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

  const poSentDisplayState = useMemo(() => {
    if (Object.prototype.hasOwnProperty.call(overrides, 'po_sent')) return overrides['po_sent'] ? 'done' : 'none';
    if (poSentState.done) return 'done';
    if (poSentState.partial) return 'partial';
    return 'none';
  }, [overrides, poSentState]); // eslint-disable-line

  const onlineOrderDisplayState = useMemo(() => {
    if (Object.prototype.hasOwnProperty.call(overrides, 'online_order_placed')) return overrides['online_order_placed'] ? 'done' : 'none';
    const onlineItems = (materialLineItems || []).filter(m => m.quote_id === quote.id && m.source === 'Online');
    if (onlineItems.length === 0) return 'done';
    if (!onlineItems.every(m => m.eta)) return 'none';
    return materialOrder?.online_order_received ? 'done' : 'partial';
  }, [materialLineItems, quote, materialOrder, overrides]); // eslint-disable-line

  const overrideMutation = useMutation({
    mutationFn: async ({ materialOrder, overrides }) => {
      await base44.entities.MaterialOrder.update(materialOrder.id, { checklist_overrides: overrides });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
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
      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      queryClient.invalidateQueries({ queryKey: ['purchasing-checklist-orders'] });
      toast({ title: vars.received ? 'Online order marked received' : 'Not-received reason saved' });
    },
    onError: () => toast({ title: 'Could not update online order status', variant: 'destructive' }),
  });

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
    overrideMutation.mutate({ materialOrder, overrides: next });
  };

  const completedCount = Object.values(effective).filter(Boolean).length;
  const pct = Math.round((completedCount / CHECKLIST_STEPS.length) * 100);
  const allDone = completedCount === CHECKLIST_STEPS.length;

  if (!materialOrder?.id) {
    return (
      <div className="px-4 py-3 border-t bg-muted/10 text-xs text-muted-foreground">
        No material order linked yet — create one to track the purchasing checklist.
      </div>
    );
  }

  return (
    <div className="px-4 py-3 border-t bg-muted/10">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Purchasing Checklist</span>
          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
            allDone ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
            completedCount >= 3 ? 'bg-blue-50 text-blue-700 border border-blue-200' :
            'bg-amber-50 text-amber-700 border border-amber-200'
          }`}>
            {completedCount}/{CHECKLIST_STEPS.length} · {pct}%
          </span>
        </div>
        {canEdit && Object.keys(overrides).length > 0 && (
          <button
            onClick={() => overrideMutation.mutate({ materialOrder, overrides: {} })}
            className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground hover:underline"
          >
            <Undo2 className="w-3.5 h-3.5" /> Reset overrides
          </button>
        )}
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {CHECKLIST_STEPS.map(s => {
          const overridden = Object.prototype.hasOwnProperty.call(overrides, s.key);
          const displayState = s.key === 'po_sent'
            ? poSentDisplayState
            : s.key === 'online_order_placed'
              ? onlineOrderDisplayState
              : (effective[s.key] ? 'done' : 'none');
          return (
            <div
              key={s.key}
              className={`flex items-start gap-2.5 ${canEdit ? 'cursor-pointer hover:bg-muted/40 rounded -mx-1 px-1 transition-colors' : ''}`}
              onClick={canEdit ? () => handleToggle(s) : undefined}
              title={canEdit ? 'Click to toggle / override' : undefined}
            >
              <StepBadge state={displayState} />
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
                  <div className="mt-1">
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
                  const onlineItems = (materialLineItems || []).filter(m => m.quote_id === quote.id && m.source === 'Online');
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
                            <button onClick={(e) => { e.stopPropagation(); onlineOrderMutation.mutate({ materialOrder, received: false, reason: '' }); }} className="text-[10px] text-muted-foreground hover:underline">Undo</button>
                          )}
                        </>
                      ) : notReceivedReason ? (
                        <>
                          <span className="text-[10px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded px-1.5 py-0.5">Not received: {notReceivedReason}</span>
                          {canEdit && (
                            <button onClick={(e) => { e.stopPropagation(); setReason(notReceivedReason); setShowReason(true); }} className="text-[10px] text-muted-foreground hover:underline">Edit</button>
                          )}
                        </>
                      ) : canEdit ? (
                        <>
                          <button onClick={(e) => { e.stopPropagation(); onlineOrderMutation.mutate({ materialOrder, received: true, reason: '' }); }} className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5 hover:bg-emerald-100">
                            <CheckCircle2 className="w-2.5 h-2.5" /> Mark Received
                          </button>
                          <button onClick={(e) => { e.stopPropagation(); setShowReason(v => !v); }} className="text-[10px] font-medium text-red-700 bg-red-50 border border-red-200 rounded px-1.5 py-0.5 hover:bg-red-100">
                            Not Received
                          </button>
                        </>
                      ) : null}
                      {showReason && canEdit && (
                        <div className="flex items-center gap-1.5 w-full mt-1" onClick={(e) => e.stopPropagation()}>
                          <Input value={reason} onChange={e => setReason(e.target.value)} placeholder="Reason code (e.g. backorder, cancelled, wrong item)" className="h-7 text-[11px] py-0 flex-1" />
                          <Button size="sm" className="h-7 px-2 text-[11px]" onClick={() => { if (!reason.trim()) return; onlineOrderMutation.mutate({ materialOrder, received: false, reason: reason.trim() }); setShowReason(false); setReason(''); }} disabled={!reason.trim()}>Save</Button>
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
    </div>
  );
}