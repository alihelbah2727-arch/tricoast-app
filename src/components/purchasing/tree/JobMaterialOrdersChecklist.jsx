import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useToast } from '@/components/ui/use-toast';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { CheckCircle2, Circle, ChevronDown, ChevronRight, PenLine, Undo2, AlertTriangle } from 'lucide-react';
import { CHECKLIST_STEPS, StepBadge } from '@/components/purchasing/PurchasingChecklist';
import { computePurchasingChecklistSteps } from '@/lib/purchasingChecklistSteps';

// Single-job version of the Material Orders Purchasing Checklist, shown in the
// Purchasing Hub job workspace in place of the old readiness accordion sections.
// Toggling a step writes a manual override to MaterialOrder.checklist_overrides;
// the online-order step can be marked received / not-received directly.
export default function JobMaterialOrdersChecklist({ quote, report, materialOrder, materialLineItems, roughMaterialLists, canEdit }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(true);
  const [showReason, setShowReason] = useState(false);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(null); // 'toggle' | 'online' | null

  const { steps, poSentState, overrides, effective } = useMemo(
    () => computePurchasingChecklistSteps({ quote, report, materialOrder, materialLineItems, roughMaterialLists }),
    [quote, report, materialOrder, materialLineItems, roughMaterialLists],
  );

  const poSentDisplayState = useMemo(() => {
    if (Object.prototype.hasOwnProperty.call(overrides, 'po_sent')) return overrides['po_sent'] ? 'done' : 'none';
    if (poSentState.done) return 'done';
    if (poSentState.partial) return 'partial';
    return 'none';
  }, [overrides, poSentState]);

  const onlineOrderDisplayState = useMemo(() => {
    if (Object.prototype.hasOwnProperty.call(overrides, 'online_order_placed')) return overrides['online_order_placed'] ? 'done' : 'none';
    const onlineItems = (materialLineItems || []).filter(m => m.quote_id === quote.id && m.source === 'Online' && !m.is_optional);
    if (onlineItems.length === 0) return 'done';
    if (!onlineItems.every(m => m.eta)) return 'none';
    return materialOrder?.online_order_received ? 'done' : 'partial';
  }, [materialLineItems, quote, materialOrder, overrides]);

  const completedCount = Object.values(effective).filter(Boolean).length;
  const pct = Math.round((completedCount / CHECKLIST_STEPS.length) * 100);
  const allDone = completedCount === CHECKLIST_STEPS.length;

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['purchasing-tree-orders'] });
    queryClient.invalidateQueries({ queryKey: ['purchasing-tree-items'] });
  };

  const handleToggle = async (s) => {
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
    try {
      setSaving('toggle');
      await base44.entities.MaterialOrder.update(materialOrder.id, { checklist_overrides: next });
      refresh();
    } catch (e) {
      toast({ title: 'Could not update checklist', description: e?.message, variant: 'destructive' });
    } finally {
      setSaving(null);
    }
  };

  const handleReset = async () => {
    if (!materialOrder?.id) return;
    try {
      setSaving('toggle');
      await base44.entities.MaterialOrder.update(materialOrder.id, { checklist_overrides: {} });
      refresh();
    } catch (e) {
      toast({ title: 'Could not reset overrides', description: e?.message, variant: 'destructive' });
    } finally {
      setSaving(null);
    }
  };

  const setOnlineOrderStatus = async (received, reasonText) => {
    if (!materialOrder?.id) return;
    try {
      setSaving('online');
      await base44.entities.MaterialOrder.update(materialOrder.id, {
        online_order_received: received,
        online_order_not_received_reason: received ? '' : (reasonText || ''),
        online_order_received_at: new Date().toISOString(),
      });
      refresh();
    } catch (e) {
      toast({ title: 'Could not update online order status', description: e?.message, variant: 'destructive' });
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className={`border rounded-lg overflow-hidden bg-card ${allDone ? 'border-emerald-200' : 'border-border'}`}>
      <button
        className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-muted/30 transition-colors text-left"
        onClick={() => setOpen(o => !o)}
      >
        <div className="relative w-9 h-9 shrink-0">
          <svg className="w-9 h-9 -rotate-90" viewBox="0 0 36 36">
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
        <span className="font-semibold text-sm flex-1">Purchasing Checklist</span>
        <div className="hidden sm:flex items-center gap-1 shrink-0">
          {CHECKLIST_STEPS.map(s => {
            const st = s.key === 'po_sent' ? poSentDisplayState : s.key === 'online_order_placed' ? onlineOrderDisplayState : (effective[s.key] ? 'done' : 'none');
            return <div key={s.key} className={`w-2 h-2 rounded-full ${st === 'done' ? 'bg-emerald-500' : st === 'partial' ? 'bg-amber-400' : 'bg-muted-foreground/20'}`} title={s.label} />;
          })}
        </div>
        <span className={`text-xs px-2 py-0.5 rounded-full font-medium shrink-0 ${
          allDone ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
          completedCount >= 3 ? 'bg-blue-50 text-blue-700 border border-blue-200' :
          'bg-amber-50 text-amber-700 border border-amber-200'
        }`}>
          {completedCount}/{CHECKLIST_STEPS.length}
        </span>
        {open ? <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" /> : <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />}
      </button>

      {open && (
        <div className="border-t px-3 py-2.5 space-y-2">
          {!materialOrder?.id && (
            <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1.5 mb-1">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> No material order yet — open the PO page to create one before toggling steps.
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {CHECKLIST_STEPS.map(s => {
              const overridden = Object.prototype.hasOwnProperty.call(overrides, s.key);
              const state = s.key === 'po_sent' ? poSentDisplayState : s.key === 'online_order_placed' ? onlineOrderDisplayState : (effective[s.key] ? 'done' : 'none');
              return (
                <div
                  key={s.key}
                  className={`flex items-start gap-2.5 ${canEdit && materialOrder?.id ? 'cursor-pointer hover:bg-muted/40 rounded -mx-1 px-1 transition-colors' : ''}`}
                  onClick={canEdit && materialOrder?.id ? () => handleToggle(s) : undefined}
                  title={canEdit && materialOrder?.id ? 'Click to toggle / override' : undefined}
                >
                  <StepBadge state={state} />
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
                          <p className="text-[10px] text-muted-foreground leading-snug mt-0.5">
                            Not sent yet: {poSentState.unsent.slice(0, 5).join(', ')}{poSentState.unsent.length > 5 ? ` +${poSentState.unsent.length - 5} more` : ''}
                          </p>
                        )}
                      </div>
                    )}
                    {s.key === 'online_order_placed' && (() => {
                      const onlineItems = (materialLineItems || []).filter(m => m.quote_id === quote.id && m.source === 'Online' && !m.is_optional);
                      if (onlineItems.length === 0) return null;
                      if (!onlineItems.every(m => m.eta)) {
                        return <p className="mt-1 text-[10px] text-muted-foreground leading-snug">Set an ETA on online items to enable the received action.</p>;
                      }
                      const received = !!materialOrder?.online_order_received;
                      const notReceivedReason = materialOrder?.online_order_not_received_reason;
                      return (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5" onClick={e => e.stopPropagation()}>
                          {received ? (
                            <>
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5">
                                <CheckCircle2 className="w-2.5 h-2.5" /> Received
                              </span>
                              {canEdit && (
                                <button onClick={() => setOnlineOrderStatus(false, '')} disabled={saving === 'online'} className="text-[10px] text-muted-foreground hover:underline disabled:opacity-50">Undo</button>
                              )}
                            </>
                          ) : notReceivedReason ? (
                            <>
                              <span className="text-[10px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded px-1.5 py-0.5">Not received: {notReceivedReason}</span>
                              {canEdit && (
                                <button onClick={() => { setReason(notReceivedReason); setShowReason(true); }} disabled={saving === 'online'} className="text-[10px] text-muted-foreground hover:underline disabled:opacity-50">Edit</button>
                              )}
                            </>
                          ) : canEdit ? (
                            <>
                              <button onClick={() => setOnlineOrderStatus(true, '')} disabled={saving === 'online'} className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5 hover:bg-emerald-100 disabled:opacity-50">
                                <CheckCircle2 className="w-2.5 h-2.5" /> Mark Received
                              </button>
                              <button onClick={() => setShowReason(v => !v)} disabled={saving === 'online'} className="text-[10px] font-medium text-red-700 bg-red-50 border border-red-200 rounded px-1.5 py-0.5 hover:bg-red-100 disabled:opacity-50">
                                Not Received
                              </button>
                            </>
                          ) : null}
                          {showReason && canEdit && (
                            <div className="flex items-center gap-1.5 w-full mt-1">
                              <Input value={reason} onChange={e => setReason(e.target.value)} placeholder="Reason code (e.g. backorder, cancelled, wrong item)" className="h-7 text-[11px] py-0 flex-1" />
                              <Button size="sm" className="h-7 px-2 text-[11px]" disabled={!reason.trim() || saving === 'online'} onClick={() => { setOnlineOrderStatus(false, reason.trim()); setShowReason(false); setReason(''); }}>Save</Button>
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
          {canEdit && Object.keys(overrides).length > 0 && (
            <div className="pt-1">
              <button
                onClick={handleReset}
                disabled={saving === 'toggle'}
                className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground hover:underline disabled:opacity-50"
              >
                <Undo2 className="w-3.5 h-3.5" /> Reset overrides
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}