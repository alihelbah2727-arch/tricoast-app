// Book an appointment with a lead straight from the lead detail card.
// Saves a follow-up activity on the lead, which the Master Calendar renders as a
// follow-up event for that date (same record the calendar's follow-up mode writes).
import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, CalendarPlus } from 'lucide-react';
import { format } from 'date-fns';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

const todayStr = () => format(new Date(), 'yyyy-MM-dd');

function timeLabel(time) {
  if (!time) return '';
  const [h, m] = time.split(':').map(Number);
  const d = new Date();
  d.setHours(h || 0, m || 0, 0, 0);
  return format(d, 'h:mm a');
}

export default function BookAppointmentDialog({ open, onClose, lead, currentUser, onBooked }) {
  const [date, setDate] = useState(todayStr());
  const [time, setTime] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDate(lead?.site_visit_date ? String(lead.site_visit_date).slice(0, 10) : todayStr());
    setTime('');
    setNotes('');
  }, [open, lead?.id]);

  const save = async () => {
    if (saving) return;
    if (!date) {
      toast.error('Pick an appointment date');
      return;
    }
    setSaving(true);
    try {
      await base44.entities.LeadActivity.create({
        lead_id: lead.id,
        type: 'follow_up',
        title: time ? `Appointment · ${timeLabel(time)}` : 'Appointment',
        notes,
        follow_up_date: date,
        actor_email: currentUser?.email,
        actor_name: currentUser?.full_name || currentUser?.email,
      });
      toast.success(`Appointment booked for ${format(new Date(`${date}T00:00:00`), 'MMM d, yyyy')}${time ? ` at ${timeLabel(time)}` : ''}`);
      onBooked && onBooked();
      onClose && onClose();
    } catch (err) {
      toast.error('Could not book the appointment: ' + (err?.message || err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose && onClose()}>
      <DialogContent className="w-[calc(100%-1rem)] max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <CalendarPlus className="w-4 h-4 text-primary" /> Book an appointment
          </DialogTitle>
          <DialogDescription className="text-xs">
            {lead?.customer_name ? `Scheduled with ${lead.customer_name}` : 'Schedule a visit'} — it will appear on the Master Calendar.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label className="text-xs">Date</Label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 flex h-11 sm:h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base sm:text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
              />
            </div>
            <div>
              <Label className="text-xs">Time (optional)</Label>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="mt-1 flex h-11 sm:h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base sm:text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
              />
            </div>
          </div>
          <div>
            <Label className="text-xs">Notes</Label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              className="mt-1"
              placeholder="What is this appointment for?"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving || !date}>
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CalendarPlus className="w-4 h-4" />}
            {saving ? 'Booking…' : 'Book appointment'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}