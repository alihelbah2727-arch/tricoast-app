import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Plus } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { schedulingErrorMessage } from '@/lib/schedulingGates';
import { logSiteVisitChange } from '@/lib/siteVisitLog';
import VirtualMeetingForm from '@/components/calendar/VirtualMeetingForm';

const MODES = [
  { k: 'follow_up', l: 'Follow-up' },
  { k: 'meeting', l: 'Virtual Meeting' },
  { k: 'event', l: 'Event' },
];

function timeLabel(time) {
  if (!time) return '';
  const [h, m] = time.split(':').map(Number);
  const d = new Date();
  d.setHours(h || 0, m || 0, 0, 0);
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

// A one-hour appointment slot, used as the default end time on the lead.
function oneHourLater(time) {
  const [h, m] = time.split(':').map(Number);
  return `${String(((h || 0) + 1) % 24).padStart(2, '0')}:${String(m || 0).padStart(2, '0')}`;
}

export default function QuickAddDialog({ open, onClose, date, leads = [], lead = null, currentUser = null, onSaved, initialMode = 'follow_up' }) {
  const [mode, setMode] = useState(initialMode);
  const [leadId, setLeadId] = useState(lead?.id || '');
  const [notes, setNotes] = useState('');
  const [time, setTime] = useState('');
  const [saving, setSaving] = useState(false);
  const [dateStr, setDateStr] = useState(date);

  useEffect(() => { setDateStr(date); }, [date]);
  useEffect(() => { if (open) setDateStr(date); }, [open, date]);
  useEffect(() => { if (open) setMode(initialMode || 'follow_up'); }, [open, initialMode]);
  useEffect(() => { if (open) setLeadId(lead?.id || ''); }, [open, lead?.id]);

  const reset = () => { setLeadId(lead?.id || ''); setNotes(''); setTime(''); };
  const close = () => { reset(); onClose && onClose(); };

  const save = async () => {
    if (saving || !dateStr) return;
    setSaving(true);
    try {
      if (!leadId) throw new Error('Select a lead');
      const payload = { type: 'follow_up', lead_id: leadId, follow_up_date: dateStr, notes };
      // A time turns the follow-up into a timed appointment on the calendar.
      if (time) payload.title = `Appointment · ${timeLabel(time)}`;
      if (currentUser?.email) {
        payload.actor_email = currentUser.email;
        payload.actor_name = currentUser.full_name || currentUser.email;
      }
      await base44.entities.LeadActivity.create(payload);
      // A timed appointment is the booked site visit itself, so stamp it on the
      // lead as well. Upcoming visits and the lead's Progress Dates both read
      // these fields, and without them the booking lived only in the activity log.
      if (time) {
        await logSiteVisitChange({ leadId, previous: lead?.id === leadId ? lead.site_visit_date : null, next: dateStr, user: currentUser });
        await base44.entities.Lead.update(leadId, {
          site_visit_date: dateStr,
          site_visit_time_window: 'custom',
          site_visit_start_time: time,
          site_visit_end_time: oneHourLater(time),
        });
      }
      onSaved && onSaved({ mode, dateStr, time });
      close();
    } catch (e) {
      console.error(e);
      window.alert(schedulingErrorMessage(e, 'Failed to save'));
    } finally { setSaving(false); }
  };

  // Virtual meetings and events share the same event form.
  const isScheduled = mode === 'meeting' || mode === 'event';

  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className={isScheduled ? 'max-w-lg' : 'max-w-md'}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Plus className="w-4 h-4 text-primary" /> Quick add — {dateStr ? new Date(dateStr + 'T00:00:00').toLocaleDateString() : ''}
          </DialogTitle>
        </DialogHeader>

        <div className="flex gap-1 mb-3 p-1 bg-muted/40 rounded-md">
          {MODES.map(m => (
            <button key={m.k} type="button" onClick={() => setMode(m.k)}
              className={`flex-1 text-xs px-1.5 py-1.5 rounded font-medium whitespace-nowrap ${mode === m.k ? 'bg-card shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}>
              {m.l}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          <div className={isScheduled ? '' : 'grid grid-cols-1 gap-3 sm:grid-cols-2'}>
            <div>
              <Label className="text-xs">{mode === 'meeting' ? 'Meeting date' : mode === 'event' ? 'Event date' : 'Date'}</Label>
              <input type="date" value={dateStr} onChange={(e) => setDateStr(e.target.value)} className="mt-1 flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring" />
            </div>
            {!isScheduled && (
              <div>
                <Label className="text-xs">Time (optional)</Label>
                <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="mt-1 flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring" />
              </div>
            )}
          </div>

          {isScheduled ? (
            <VirtualMeetingForm
              date={dateStr}
              eventType={mode === 'event' ? 'Event' : 'Virtual'}
              onDateChange={setDateStr}
              onCreated={(meeting) => onSaved && onSaved({ mode, dateStr, meeting })}
            />
          ) : (
            <>
              <div>
                <Label className="text-xs">Lead</Label>
                {lead ? (
                  <div className="mt-1 rounded-md border bg-muted/30 px-3 py-2">
                    <p className="text-sm font-medium leading-tight">{lead.customer_name || 'Lead'}</p>
                    {lead.renovation_type && <p className="text-xs text-muted-foreground">{lead.renovation_type}</p>}
                  </div>
                ) : (
                  <Select value={leadId} onValueChange={setLeadId}>
                    <SelectTrigger className="mt-1"><SelectValue placeholder="Select lead" /></SelectTrigger>
                    <SelectContent>
                      {leads.length === 0 ? <SelectItem value="_none" disabled>No leads available</SelectItem> :
                        leads.map(l => <SelectItem key={l.id} value={l.id}>{l.customer_name || 'Lead'}{l.renovation_type ? ` · ${l.renovation_type}` : ''}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
              </div>
              <div>
                <Label className="text-xs">Notes</Label>
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="mt-1" placeholder="Follow-up notes…" />
              </div>
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={close} disabled={saving}>{isScheduled ? 'Close' : 'Cancel'}</Button>
          {!isScheduled && (
            <Button onClick={save} disabled={saving || !dateStr}>{saving ? 'Saving…' : 'Save'}</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}