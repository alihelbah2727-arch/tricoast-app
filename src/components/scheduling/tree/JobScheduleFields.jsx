import React, { useState, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Clock, CalendarDays, Loader2, PenLine } from 'lucide-react';
import { toast } from 'sonner';
import DeliveryTimePromptDialog from '@/components/scheduling/DeliveryTimePromptDialog';
import { getCriticalGates, schedulingErrorMessage } from '@/lib/schedulingGates';
import { refreshQuoteCaches } from '@/lib/refreshQuoteCaches';

/**
 * Editable Delivery Date / Delivery Time / Job Start Date block, mirroring the
 * same logic used in the full JobDetailDrawer. Kept in its own file so the
 * Scheduling tree workspace pane stays small.
 *
 * Props:
 *   quote       — the live Quote record (editing disabled when null)
 *   p1Verified  — boolean, Payment 1 verified (drives gate display)
 */
export default function JobScheduleFields({ quote, p1Verified }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const quoteId = quote?.id;

  const canEdit = user?.role === 'admin' || user?.role === 'scheduling';
  const schedulingGate = getCriticalGates({ quote, p1Verified });

  const [deliveryDate, setDeliveryDate] = useState(quote?.customer_delivery_date || '');
  const [jobStartDate, setJobStartDate] = useState(quote?.job_start_date || '');
  const [savingDelivery, setSavingDelivery] = useState(false);
  const [savingJobStart, setSavingJobStart] = useState(false);
  const [editingDeliveryTime, setEditingDeliveryTime] = useState(false);

  // Keep local fields in sync when the live quote updates (e.g. after a save).
  useEffect(() => { if (!savingDelivery) setDeliveryDate(quote?.customer_delivery_date || ''); }, [quote?.customer_delivery_date, savingDelivery]);
  useEffect(() => { if (!savingJobStart) setJobStartDate(quote?.job_start_date || ''); }, [quote?.job_start_date, savingJobStart]);

  const deliveryInputDisabled = !schedulingGate.gatesMet || !canEdit;
  const jobStartDisabled = !schedulingGate.gatesMet || !deliveryDate || !canEdit;

  const saveDeliveryDate = async (newDate) => {
    const value = newDate ?? deliveryDate;
    if (value === (quote?.customer_delivery_date || '')) return;
    setSavingDelivery(true);
    try {
      await base44.functions.invoke('updateSchedulingStep', { quote_id: quoteId, fields: { customer_delivery_date: value || null } });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      if (value) {
        try { await base44.functions.invoke('notifyCustomerDeliveryDate', { quoteId, deliveryDate: value }); }
        catch { /* best-effort */ }
      }
      toast.success(value ? 'Delivery date saved' : 'Delivery date cleared');
      // Prompt for the delivery time window whenever the delivery date changes —
      // a first entry and an edit alike — so the window always matches the date.
      if (value) {
        setEditingDeliveryTime(true);
      }
    } catch (e) {
      toast.error(schedulingErrorMessage(e, 'Failed to save delivery date'));
    }
    setSavingDelivery(false);
  };

  const saveJobStartDate = async () => {
    if (jobStartDate === (quote?.job_start_date || '')) return;
    setSavingJobStart(true);
    try {
      await base44.functions.invoke('updateSchedulingStep', { quote_id: quoteId, fields: { job_start_date: jobStartDate || null } });
      if (jobStartDate) {
        try {
          const res = await base44.functions.invoke('notifyJobStartDate', { quoteId, startDate: jobStartDate });
          toast.success(res?.data?.message || 'Saved — Purchasing notified');
        } catch {
          toast.success('Job start date saved');
        }
      } else {
        toast.success('Job start date cleared');
      }
      // Refresh every quote view (tree, scope panel, quote page) so the new
      // start date is what the Schedule Job/Scopes panel shows.
      refreshQuoteCaches(queryClient);
    } catch (e) {
      toast.error(schedulingErrorMessage(e, 'Failed to save job start date'));
    }
    setSavingJobStart(false);
  };

  const saveDeliveryTime = async (time, instructions, timeEnd) => {
    setSavingDelivery(true);
    try {
      await base44.functions.invoke('updateSchedulingStep', {
        quote_id: quoteId,
        fields: { customer_delivery_time: time || null, customer_delivery_time_end: timeEnd || null, customer_delivery_instructions: instructions || null },
      });
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
      toast.success(time ? 'Delivery time saved' : 'Delivery time cleared');
    } catch (e) {
      toast.error(schedulingErrorMessage(e, 'Failed to save delivery time'));
    }
    setSavingDelivery(false);
  };

  const dateInput = 'text-xs border border-input rounded px-2 py-1 bg-background focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50 disabled:cursor-not-allowed';

  return (
    <div className="border-t pt-3 mt-1">
      {/* Delivery Date */}
      <div className="flex items-center justify-between gap-3 py-1.5 border-b">
        <span className="text-xs text-muted-foreground shrink-0 flex items-center gap-1.5">
          <CalendarDays className="w-3.5 h-3.5" />Delivery Date
        </span>
        <div className="flex items-center gap-2">
          <input
            type="date"
            className={dateInput}
            value={deliveryDate}
            disabled={deliveryInputDisabled}
            title={!schedulingGate.gatesMet ? schedulingGate.reason : undefined}
            onChange={e => { setDeliveryDate(e.target.value); saveDeliveryDate(e.target.value); }}
          />
          {savingDelivery && <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />}
        </div>
      </div>

      {/* Delivery Time (clickable to adjust) */}
      <div className="flex items-center justify-end gap-1.5 -mt-1 mb-1 text-[11px]">
        {schedulingGate.gatesMet && canEdit ? (
          <button
            type="button"
            onClick={() => setEditingDeliveryTime(true)}
            disabled={savingDelivery}
            className="inline-flex items-center gap-1 text-muted-foreground hover:text-primary transition-colors disabled:opacity-50"
          >
            <Clock className="w-3 h-3" />
            {quote?.customer_delivery_time
              ? `${quote.customer_delivery_time}${quote?.customer_delivery_time_end ? ` – ${quote.customer_delivery_time_end}` : ''}`
              : 'Set time'}
            <PenLine className="w-2.5 h-2.5 opacity-60" />
          </button>
        ) : quote?.customer_delivery_time ? (
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <Clock className="w-3 h-3" /> {quote.customer_delivery_time}{quote?.customer_delivery_time_end ? ` – ${quote.customer_delivery_time_end}` : ''}
          </span>
        ) : null}
      </div>
      {quote?.customer_delivery_instructions && (
        <div className="flex justify-end -mt-1 mb-2 text-[11px] text-muted-foreground">
          <span className="text-right max-w-[80%]">{quote.customer_delivery_instructions}</span>
        </div>
      )}

      {/* Job Start Date */}
      <div className="flex items-center justify-between gap-3 py-1.5 border-b">
        <span className="text-xs text-muted-foreground shrink-0">Job Start Date</span>
        <div className="flex items-center gap-2">
          <input
            type="date"
            className={dateInput}
            value={jobStartDate}
            disabled={jobStartDisabled}
            title={!schedulingGate.gatesMet ? schedulingGate.reason : (!deliveryDate ? 'Set a delivery date first' : undefined)}
            onChange={e => setJobStartDate(e.target.value)}
            onBlur={saveJobStartDate}
          />
          {savingJobStart && <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />}
        </div>
      </div>

      <DeliveryTimePromptDialog
        open={editingDeliveryTime}
        onOpenChange={setEditingDeliveryTime}
        currentTime={quote?.customer_delivery_time || ''}
        currentTimeEnd={quote?.customer_delivery_time_end || ''}
        currentInstructions={quote?.customer_delivery_instructions || ''}
        onSave={async (time, instructions, timeEnd) => { await saveDeliveryTime(time, instructions, timeEnd); setEditingDeliveryTime(false); }}
      />
    </div>
  );
}