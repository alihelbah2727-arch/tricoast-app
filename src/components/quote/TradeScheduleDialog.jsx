import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { CalendarDays, Loader2, Bell } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { format, subDays } from 'date-fns';

const TRADE_COLORS = {
  Labour:     { bg: 'bg-slate-50',   text: 'text-slate-700',   border: 'border-slate-200' },
  Plumbing:   { bg: 'bg-blue-50',    text: 'text-blue-700',    border: 'border-blue-200' },
  Electrical: { bg: 'bg-amber-50',   text: 'text-amber-700',   border: 'border-amber-200' },
  HVAC:       { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200' },
};

export default function TradeScheduleDialog({ open, onOpenChange, trade, quote, onSaved }) {
  const existing = quote?.trade_start_dates?.[trade] || '';
  const [startDate, setStartDate] = useState(existing);
  const [saving, setSaving] = useState(false);

  const colors = TRADE_COLORS[trade] || {};
  const materialOrderDate = startDate ? format(subDays(new Date(startDate + 'T12:00:00'), 2), 'MMMM d, yyyy') : null;

  const handleSave = async () => {
    if (!startDate) {
      toast.error('Please select a start date');
      return;
    }
    setSaving(true);
    try {
      const newDates = { ...(quote.trade_start_dates || {}), [trade]: startDate };
      await base44.entities.Quote.update(quote.id, { trade_start_dates: newDates });

      const res = await base44.functions.invoke('notifyTradeScheduled', {
        quoteId: quote.id,
        trade,
        startDate,
      });

      if (res.data?.success) {
        toast.success(`${trade} scheduled for ${format(new Date(startDate + 'T12:00:00'), 'MMMM d, yyyy')} — PO & Finance notified`);
        onSaved?.(newDates);
        onOpenChange(false);
      } else {
        toast.error(res.data?.error || 'Failed to send notifications');
      }
    } catch (e) {
      toast.error(e.message || 'Something went wrong');
    }
    setSaving(false);
  };

  const handleOpenChange = (val) => {
    if (!val) setStartDate(existing);
    onOpenChange(val);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-sm">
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

          <div>
            <Label className="text-xs text-muted-foreground mb-1.5 block">Tentative Start Date</Label>
            <Input
              type="date"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
              className="h-9 text-sm"
              min={format(new Date(), 'yyyy-MM-dd')}
            />
          </div>

          {materialOrderDate && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-1.5 text-xs">
              <div className="font-semibold text-amber-800 flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5" /> Notifications that will be sent:
              </div>
              <ul className="space-y-1 text-amber-700 pl-5 list-disc">
                <li><strong>PO Orderer:</strong> Order materials by <strong>{materialOrderDate}</strong> (2 days before start)</li>
                <li><strong>Finance:</strong> Verify 2nd payment for quote <strong>{quote?.quote_number}</strong></li>
              </ul>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => handleOpenChange(false)}>Cancel</Button>
          <Button size="sm" onClick={handleSave} disabled={saving || !startDate} className="gap-2">
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CalendarDays className="w-3.5 h-3.5" />}
            {saving ? 'Saving...' : 'Save & Notify'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}