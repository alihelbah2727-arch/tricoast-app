import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Clock, Loader2 } from 'lucide-react';

// Prompts the scheduling user to set a delivery time-of-day right after they
// insert a job start date. The start date + delivery date are already saved by
// the time this opens; this captures the customer's requested delivery window
// (customer_delivery_time + customer_delivery_time_end on the Quote) so
// purchasing/PM know when materials should arrive on the first day.
//
// Two call signatures:
//   - quote-based: pass `quote` and `onSaved(time, instructions, timeEnd)`
//   - explicit:   pass `currentTime`/`currentTimeEnd`/`currentInstructions`
//                 and `onSave(time, instructions, timeEnd)`
const QUICK_OPTIONS = [
  { label: 'Morning', value: 'Morning (8–12)' },
  { label: 'Afternoon', value: 'Afternoon (12–5)' },
  { label: 'All day', value: 'All day' },
];

export default function DeliveryTimePromptDialog({ open, onOpenChange, quote, startDate, deliveryDate, onSaved, currentTime, currentTimeEnd, currentInstructions, onSave }) {
  const [time, setTime] = useState('');
  const [timeEnd, setTimeEnd] = useState('');
  const [instructions, setInstructions] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setTime(currentTime != null ? currentTime : (quote?.customer_delivery_time || ''));
      setTimeEnd(currentTimeEnd != null ? currentTimeEnd : (quote?.customer_delivery_time_end || ''));
      setInstructions(currentInstructions != null ? currentInstructions : (quote?.customer_delivery_instructions || ''));
    }
  }, [open, quote, currentTime, currentTimeEnd, currentInstructions]);

  const submit = async () => {
    setSaving(true);
    try {
      if (onSave) {
        onSave?.(time || '', instructions || '', timeEnd || '');
      } else {
        onSaved?.(time || '', instructions || '', timeEnd || '');
      }
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-primary" /> Set Delivery Time
          </DialogTitle>
          <DialogDescription>
            Job start date set for <strong>{startDate || '—'}</strong>.
            {deliveryDate ? <> Delivery arrives <strong>{deliveryDate}</strong>.</> : null}
            <br />When should materials be delivered that day?
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap gap-2 my-2">
          {QUICK_OPTIONS.map((opt) => (
            <Button
              key={opt.value}
              type="button"
              variant={time === opt.value ? 'default' : 'outline'}
              size="sm"
              onClick={() => { setTime(opt.value); setTimeEnd(''); }}
            >
              {opt.label}
            </Button>
          ))}
        </div>

        <div className="space-y-1.5">
          <label className="text-xs text-muted-foreground">Delivery start time</label>
          <Input
            type="time"
            value={/^\d{2}:\d{2}$/.test(time) ? time : ''}
            onChange={(e) => setTime(e.target.value)}
            placeholder="e.g. 09:00"
          />
          {time && !QUICK_OPTIONS.some((o) => o.value === time) && !/^\d{2}:\d{2}$/.test(time) && (
            <p className="text-xs text-muted-foreground">Current: {time}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <label className="text-xs text-muted-foreground">Delivery end time (optional)</label>
          <Input
            type="time"
            value={/^\d{2}:\d{2}$/.test(timeEnd) ? timeEnd : ''}
            onChange={(e) => setTimeEnd(e.target.value)}
            placeholder="e.g. 12:00"
          />
          {timeEnd && !/^\d{2}:\d{2}$/.test(timeEnd) && (
            <p className="text-xs text-muted-foreground">Current: {timeEnd}</p>
          )}
        </div>

        <div className="space-y-1.5">
          <label className="text-xs text-muted-foreground">Delivery instructions</label>
          <Textarea
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            placeholder="e.g. gate code, drop-off spot, contact on site"
            rows={3}
          />
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
            Skip for now
          </Button>
          <Button onClick={submit} disabled={saving} className="gap-2">
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Save Delivery Time
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}