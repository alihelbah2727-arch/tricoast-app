import React, { useState, useEffect } from 'react';
import { CalendarRange, Send, UserCog, Wrench, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { schedulingErrorMessage } from '@/lib/schedulingGates';

/**
 * Row-level quick actions for the scheduling tree, rendered inside the shared
 * job row's hover cluster so the common scheduling moves don't require opening
 * the workspace first.
 *
 * Props:
 *   job          — the job summary (has .quote)
 *   canEdit      — admin / scheduling may change scheduling fields
 *   gates        — getCriticalGates() result for this job
 *   pmOptions    — [{ value, label }] project managers
 *   onSaveDates(job, { deliveryDate, jobStartDate })
 *   onAssignPM(job, email, name)
 *   onOpenScope(job) / onSendScopes(job)
 *
 * Every write goes through the hub's handlers, which call updateSchedulingStep
 * so the scheduling gates stay enforced server-side. Dates keep the same order
 * rule as the workspace: a start date needs a delivery date first.
 */
export default function JobQuickActions({
  job, canEdit, gates, pmOptions = [], onSaveDates, onAssignPM, onOpenScope, onSendScopes,
}) {
  const q = job.quote;
  const [open, setOpen] = useState(null); // 'dates' | 'pm' | null
  const [busy, setBusy] = useState(false);
  const [deliveryDate, setDeliveryDate] = useState(q.customer_delivery_date || '');
  const [jobStartDate, setJobStartDate] = useState(q.job_start_date || '');
  const [pmEmail, setPmEmail] = useState(q.project_manager_email || '');

  useEffect(() => { setDeliveryDate(q.customer_delivery_date || ''); }, [q.customer_delivery_date]);
  useEffect(() => { setJobStartDate(q.job_start_date || ''); }, [q.job_start_date]);
  useEffect(() => { setPmEmail(q.project_manager_email || ''); }, [q.project_manager_email]);

  const gatesMet = gates?.gatesMet !== false;
  const lockedReason = !canEdit ? 'Your role cannot change scheduling fields' : (gates?.reason || null);
  const datesLocked = !canEdit || !gatesMet;
  const startDisabled = datesLocked || !deliveryDate;

  const saveDates = async () => {
    setBusy(true);
    try {
      await onSaveDates(job, { deliveryDate, jobStartDate });
      setOpen(null);
    } catch (e) {
      toast.error(schedulingErrorMessage(e, 'Failed to save dates'));
    }
    setBusy(false);
  };

  const savePm = async () => {
    setBusy(true);
    try {
      await onAssignPM(job, pmEmail, pmOptions.find(o => o.value === pmEmail)?.label || '');
      setOpen(null);
    } catch (e) {
      toast.error(schedulingErrorMessage(e, 'Failed to assign PM'));
    }
    setBusy(false);
  };

  const btnCls = 'inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded border border-border bg-card text-muted-foreground hover:text-primary hover:border-primary/40 transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
  const inputCls = 'w-full h-8 text-xs rounded-md border border-input bg-background px-2 disabled:opacity-50';

  return (
    // Kept visible while one of its popovers is open; otherwise it follows the
    // row hover (and keyboard focus) like the other row quick actions.
    <div className={`relative flex items-center gap-1 shrink-0 transition-opacity ${open ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'}`}>
      <button
        onClick={(e) => { e.stopPropagation(); if (!datesLocked) setOpen(open === 'dates' ? null : 'dates'); }}
        disabled={datesLocked}
        title={datesLocked ? lockedReason : 'Set the delivery and job start dates here'}
        className={btnCls}
      >
        <CalendarRange className="w-3 h-3" /> Dates
      </button>

      {onOpenScope && (
        <button
          onClick={(e) => { e.stopPropagation(); onOpenScope(job); }}
          title="Open this job's scope of work"
          className={btnCls}
        >
          <Wrench className="w-3 h-3" /> Scope
        </button>
      )}

      {onSendScopes && (
        <button
          onClick={(e) => { e.stopPropagation(); onSendScopes(job); }}
          title="Send this job's scopes to contractors"
          className={btnCls}
        >
          <Send className="w-3 h-3" /> Send
        </button>
      )}

      {onAssignPM && (
        <button
          onClick={(e) => { e.stopPropagation(); if (!datesLocked) setOpen(open === 'pm' ? null : 'pm'); }}
          disabled={datesLocked}
          title={datesLocked ? lockedReason : 'Assign a project manager'}
          className={btnCls}
        >
          <UserCog className="w-3 h-3" /> PM
        </button>
      )}

      {open === 'dates' && (
        <Popover open onOpenChange={(o) => { if (!o) setOpen(null); }}>
          <PopoverTrigger asChild><span className="w-0 h-0" /></PopoverTrigger>
          <PopoverContent align="end" className="w-72 space-y-2" onClick={(e) => e.stopPropagation()}>
            <p className="text-xs font-semibold">Schedule {q.quote_number || q.customer_name}</p>
            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground">Delivery date</label>
              <input
                type="date"
                className={inputCls}
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground">Job start date</label>
              <input
                type="date"
                className={inputCls}
                value={jobStartDate}
                disabled={startDisabled}
                title={!deliveryDate ? 'Set a delivery date first' : undefined}
                onChange={(e) => setJobStartDate(e.target.value)}
              />
              {!deliveryDate && <p className="text-[10px] text-amber-700">Set a delivery date first — it unlocks the start date.</p>}
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button size="sm" variant="outline" onClick={() => setOpen(null)} disabled={busy}>Cancel</Button>
              <Button size="sm" onClick={saveDates} disabled={busy}>
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Save'}
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      )}

      {open === 'pm' && onAssignPM && (
        <Popover open onOpenChange={(o) => { if (!o) setOpen(null); }}>
          <PopoverTrigger asChild><span className="w-0 h-0" /></PopoverTrigger>
          <PopoverContent align="end" className="w-64 space-y-2" onClick={(e) => e.stopPropagation()}>
            <p className="text-xs font-semibold">Project manager</p>
            <select value={pmEmail} onChange={(e) => setPmEmail(e.target.value)} className={inputCls}>
              <option value="">— Unassigned —</option>
              {pmOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <div className="flex justify-end gap-2 pt-1">
              <Button size="sm" variant="outline" onClick={() => setOpen(null)} disabled={busy}>Cancel</Button>
              <Button size="sm" onClick={savePm} disabled={busy}>
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Assign'}
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}