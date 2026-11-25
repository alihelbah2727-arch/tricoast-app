import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CalendarDays, Loader2, Bell, Trash2 } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { format, subDays } from 'date-fns';
import { isBlockedDate, getBlockedReason } from '@/lib/canadianHolidays';
import { schedulingErrorMessage } from '@/lib/schedulingGates';
import { refreshQuoteCaches } from '@/lib/refreshQuoteCaches';

const TRADE_COLORS = {
  Labour:     { bg: 'bg-slate-50',   text: 'text-slate-700',   border: 'border-slate-200' },
  Plumbing:   { bg: 'bg-blue-50',    text: 'text-blue-700',    border: 'border-blue-200' },
  Electrical: { bg: 'bg-amber-50',   text: 'text-amber-700',   border: 'border-amber-200' },
  HVAC:       { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
};

// trade_start_dates stores either a plain date string (legacy) or an object { date, type }
function parseEntry(entry) {
  if (!entry) return { date: '', type: 'tentative' };
  if (typeof entry === 'object' && entry.date) return entry;
  return { date: entry, type: 'tentative' };
}

export default function TradeScheduleDialog({ open, onOpenChange, trade, quote, onSaved }) {
  const queryClient = useQueryClient();
  // Labour's start date and the job's "Job Start Date" are the same date, so
  // fall back to the job-level field when no Labour trade date is booked yet.
  const existing = parseEntry(quote?.trade_start_dates?.[trade] || (trade === 'Labour' ? quote?.job_start_date : null));
  const [startDate, setStartDate] = useState(existing.date);
  const [dateType, setDateType] = useState(existing.type || 'tentative');
  const [saving, setSaving] = useState(false);

  const colors = TRADE_COLORS[trade] || {};
  const materialOrderDate = startDate ? format(subDays(new Date(startDate + 'T12:00:00'), 2), 'MMMM d, yyyy') : null;

  const blockedReason = getBlockedReason(startDate);

  const handleSave = async () => {
    if (!startDate) {
      toast.error('Please select a start date');
      return;
    }
    if (isBlockedDate(startDate)) {
      toast.error(`Cannot schedule on this date: ${blockedReason}`);
      return;
    }
    setSaving(true);
    try {
      const entry = { date: startDate, type: dateType };
      const newDates = { ...(quote.trade_start_dates || {}), [trade]: entry };
      const scheduleFlags = {};
      if (dateType === 'tentative') scheduleFlags.called_tentative_start = true;
      if (dateType === 'confirmed') scheduleFlags.called_confirmed_start = true;
      await base44.functions.invoke('updateSchedulingStep', {
        quote_id: quote.id,
        fields: {
          trade_start_dates: newDates,
          ...scheduleFlags,
          // Booking the Labour start schedules the job itself — keep the
          // job-level start date in step so the job's details show it too.
          ...(trade === 'Labour' ? { job_start_date: startDate } : {}),
        },
      });
      refreshQuoteCaches(queryClient);

      // The Labour start date IS the job's confirmed start date, so the customer
      // gets the same confirmed-start-date email as from the scheduling hub.
      // Re-saving an unchanged confirmed date never re-sends it.
      let customerNote = '';
      const newlyConfirmed = trade === 'Labour' && dateType === 'confirmed'
        && (existing.date !== startDate || existing.type !== 'confirmed');
      if (newlyConfirmed) {
        try {
          const mail = await base44.functions.invoke('notifyJobStartDate', { quoteId: quote.id, startDate, customerOnly: true });
          if (mail.data?.customer?.sent) customerNote = ' — customer emailed';
          else if (mail.data?.customer?.reason === 'no_customer_email') customerNote = ' — no customer email on file';
        } catch {
          customerNote = ' — customer email failed';
        }
      }

      const res = await base44.functions.invoke('notifyTradeScheduled', {
        quoteId: quote.id,
        trade,
        startDate,
        dateType,
      });

      if (res.data?.success) {
        const label = dateType === 'tentative' ? 'Tentative' : 'Confirmed';
        toast.success(`${trade} ${label.toLowerCase()} start ${format(new Date(startDate + 'T12:00:00'), 'MMMM d, yyyy')} — PO & Finance notified${customerNote}`);
        onSaved?.(newDates);
        onOpenChange(false);
      } else {
        toast.error(res.data?.error || 'Failed to send notifications');
      }
    } catch (e) {
      toast.error(schedulingErrorMessage(e, 'Something went wrong'));
    }
    setSaving(false);
  };

  const handleOpenChange = (val) => {
    if (!val) {
      setStartDate(existing.date);
      setDateType(existing.type || 'tentative');
    }
    onOpenChange(val);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4" />
            Schedule {trade} Start Date
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-1">
          <div className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold border ${colors.bg} ${colors.text} ${colors.border}`}>
            {trade}
          </div>

          {/* Date type toggle */}
          <div className="flex rounded-lg border border-input overflow-hidden text-xs font-medium">
            <button
              type="button"
              onClick={() => setDateType('tentative')}
              className={`flex-1 py-2 transition-colors ${dateType === 'tentative' ? 'bg-secondary text-secondary-foreground' : 'bg-transparent text-muted-foreground hover:bg-muted/40'}`}
            >
              Tentative
            </button>
            <button
              type="button"
              onClick={() => setDateType('confirmed')}
              className={`flex-1 py-2 transition-colors border-l border-input ${dateType === 'confirmed' ? 'bg-secondary text-secondary-foreground' : 'bg-transparent text-muted-foreground hover:bg-muted/40'}`}
            >
              Confirmed
            </button>
          </div>

          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">
              {dateType === 'tentative' ? 'Tentative' : 'Confirmed'} Start Date
            </Label>
            <Input
              type="date"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
              className="h-9 text-sm"
              min={format(new Date(), 'yyyy-MM-dd')}
            />
          </div>

          {blockedReason && (
            <div className="flex items-start gap-2 bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-xs text-red-700">
              <span className="shrink-0 mt-0.5">⛔</span>
              <span><strong>Not a working day:</strong> {blockedReason}. Please choose a weekday that is not a statutory holiday.</span>
            </div>
          )}

          {materialOrderDate && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-1.5 text-xs min-w-0">
              <div className="font-semibold text-amber-800 flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5" /> Notifications that will be sent:
              </div>
              <ul className="space-y-1 text-amber-700 pl-5 list-disc break-words">
                <li><strong>PO Orderer:</strong> Order materials by <strong>{materialOrderDate}</strong> (2 days before start)</li>
                <li><strong>Finance:</strong> Verify 2nd payment for quote <strong>{quote?.quote_number}</strong></li>
                {trade === 'Labour' && dateType === 'confirmed' && (
                  <li><strong>Customer:</strong> Confirmed start date email</li>
                )}
              </ul>
              {dateType === 'tentative' && (
                <p className="text-amber-600 italic pt-0.5">Note: date is tentative — notifications will indicate this.</p>
              )}
            </div>
          )}
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2">
          {existing.date && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 text-destructive hover:text-destructive border-destructive/30 hover:bg-destructive/5 sm:mr-auto"
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  const newDates = { ...(quote.trade_start_dates || {}) };
                  delete newDates[trade];
                  await base44.entities.Quote.update(quote.id, {
                    trade_start_dates: newDates,
                    // Clearing the Labour start clears the job start date too.
                    ...(trade === 'Labour' ? { job_start_date: null } : {}),
                  });
                  refreshQuoteCaches(queryClient);
                  toast.success(`${trade} schedule cleared`);
                  onSaved?.(newDates);
                  onOpenChange(false);
                } catch (e) {
                  toast.error('Failed to clear schedule');
                }
                setSaving(false);
              }}
            >
              <Trash2 className="w-3.5 h-3.5" /> Delete Schedule
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => handleOpenChange(false)}>Cancel</Button>
          <Button size="sm" onClick={handleSave} disabled={saving || !startDate || !!blockedReason} className="gap-2">
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CalendarDays className="w-3.5 h-3.5" />}
            {saving ? 'Saving...' : 'Save & Notify'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}