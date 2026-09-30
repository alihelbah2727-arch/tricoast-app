import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { format, subDays } from 'date-fns';
import { Loader2, CalendarDays, Bell, Trash2, Check } from 'lucide-react';
import { isBlockedDate, getBlockedReason } from '@/lib/canadianHolidays';
import { schedulingErrorMessage } from '@/lib/schedulingGates';

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];

const TRADE_COLORS = {
  Labour:     { bg: 'bg-slate-50',   text: 'text-slate-700',   border: 'border-slate-200',   dot: 'bg-slate-400' },
  Plumbing:   { bg: 'bg-blue-50',    text: 'text-blue-700',    border: 'border-blue-200',    dot: 'bg-blue-400' },
  Electrical: { bg: 'bg-amber-50',   text: 'text-amber-700',   border: 'border-amber-200',   dot: 'bg-amber-400' },
  HVAC:       { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200', dot: 'bg-emerald-400' },
};

function parseEntry(entry) {
  if (!entry) return { date: '', type: 'tentative' };
  if (typeof entry === 'object' && entry.date) return entry;
  return { date: entry, type: 'tentative' };
}

function TradeRow({ trade, quote, onSaved }) {
  const queryClient = useQueryClient();
  const existing = parseEntry(quote?.trade_start_dates?.[trade]);
  const [startDate, setStartDate] = useState(existing.date);
  const [dateType, setDateType] = useState(existing.type || 'tentative');
  const [saving, setSaving] = useState(false);
  const colors = TRADE_COLORS[trade] || {};
  const blockedReason = getBlockedReason(startDate);
  const dirty = startDate !== existing.date || (dateType || 'tentative') !== (existing.type || 'tentative');

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
    queryClient.invalidateQueries({ queryKey: ['scheduling-quote-reports', 'v2-3000'] });
  };

  const save = async () => {
    if (!startDate) { toast.error('Please select a start date'); return; }
    if (isBlockedDate(startDate)) { toast.error(`Cannot schedule on this date: ${blockedReason}`); return; }
    setSaving(true);
    try {
      const entry = { date: startDate, type: dateType };
      const newDates = { ...(quote.trade_start_dates || {}), [trade]: entry };
      const scheduleFlags = {};
      if (dateType === 'tentative') scheduleFlags.called_tentative_start = true;
      if (dateType === 'confirmed') scheduleFlags.called_confirmed_start = true;
      await base44.functions.invoke('updateSchedulingStep', {
        quote_id: quote.id,
        fields: { trade_start_dates: newDates, ...scheduleFlags },
      });
      const res = await base44.functions.invoke('notifyTradeScheduled', {
        quoteId: quote.id, trade, startDate, dateType,
      });
      if (res.data?.success) {
        const label = dateType === 'tentative' ? 'Tentative' : 'Confirmed';
        toast.success(`${trade} ${label.toLowerCase()} start ${format(new Date(startDate + 'T12:00:00'), 'MMM d, yyyy')} — PO & Finance notified`);
        onSaved?.(newDates);
        invalidateAll();
      } else {
        toast.error(res.data?.error || 'Failed to send notifications');
      }
    } catch (e) {
      toast.error(schedulingErrorMessage(e, 'Something went wrong'));
    }
    setSaving(false);
  };

  const clear = async () => {
    setSaving(true);
    try {
      const newDates = { ...(quote.trade_start_dates || {}) };
      delete newDates[trade];
      await base44.entities.Quote.update(quote.id, { trade_start_dates: newDates });
      toast.success(`${trade} schedule cleared`);
      setStartDate('');
      setDateType('tentative');
      onSaved?.(newDates);
      invalidateAll();
    } catch (e) {
      toast.error('Failed to clear schedule');
    }
    setSaving(false);
  };

  return (
    <div className={`rounded-md border ${colors.border} ${colors.bg} px-2.5 py-2`}>
      <div className="flex items-center gap-2 mb-1.5">
        <span className={`w-2 h-2 rounded-full ${colors.dot}`} />
        <span className={`text-xs font-bold ${colors.text}`}>{trade}</span>
        {existing.date && !dirty && (
          <span className="text-[10px] text-muted-foreground ml-auto">
            {existing.type === 'confirmed' ? 'Confirmed' : 'Tentative'} · {format(new Date(existing.date + 'T12:00:00'), 'MMM d, yyyy')}
          </span>
        )}
      </div>
      <div className="flex items-center gap-1.5">
        <div className="flex rounded-md border border-input overflow-hidden text-[10px] font-medium shrink-0">
          <button
            type="button"
            onClick={() => setDateType('tentative')}
            className={`px-2 py-1 transition-colors ${dateType === 'tentative' ? 'bg-secondary text-secondary-foreground' : 'bg-white text-muted-foreground hover:bg-muted/40'}`}
          >Tentative</button>
          <button
            type="button"
            onClick={() => setDateType('confirmed')}
            className={`px-2 py-1 transition-colors border-l border-input ${dateType === 'confirmed' ? 'bg-secondary text-secondary-foreground' : 'bg-white text-muted-foreground hover:bg-muted/40'}`}
          >Confirmed</button>
        </div>
        <input
          type="date"
          value={startDate}
          min={format(new Date(), 'yyyy-MM-dd')}
          onChange={e => setStartDate(e.target.value)}
          className="h-7 flex-1 min-w-0 rounded-md border border-input bg-white px-2 text-xs"
        />
        {existing.date ? (
          <button
            onClick={clear}
            disabled={saving}
            title="Clear schedule"
            className="h-7 w-7 shrink-0 inline-flex items-center justify-center rounded-md border border-destructive/30 text-destructive hover:bg-destructive/5 disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
          </button>
        ) : (
          <button
            onClick={save}
            disabled={saving || !startDate || !!blockedReason || !dirty}
            title="Save & notify"
            className="h-7 w-7 shrink-0 inline-flex items-center justify-center rounded-md bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>
      {dirty && startDate && !blockedReason && (
        <p className="text-[10px] text-muted-foreground mt-1 flex items-center gap-1">
          <Bell className="w-3 h-3" /> Order materials by {format(subDays(new Date(startDate + 'T12:00:00'), 2), 'MMM d')}
          <button onClick={save} disabled={saving} className="ml-auto text-primary hover:underline font-medium disabled:opacity-50">
            {saving ? 'Saving…' : 'Save & notify'}
          </button>
        </p>
      )}
      {blockedReason && (
        <p className="text-[10px] text-red-600 mt-1">⛔ {blockedReason}</p>
      )}
    </div>
  );
}

export default function JobTradeInlineSchedule({ quote, onSaved }) {
  if (!quote) return null;
  return (
    <div className="space-y-1.5">
      {TRADES.map(trade => (
        <TradeRow key={trade} trade={trade} quote={quote} onSaved={onSaved} />
      ))}
    </div>
  );
}