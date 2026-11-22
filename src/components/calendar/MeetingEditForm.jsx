import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Loader2, Mail, Repeat, Save, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAllUsers } from '@/lib/useAllUsers';
import TeamInviteePicker, { emailsForRoles } from '@/components/calendar/TeamInviteePicker';

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// A meeting is always one hour long: the end time follows the start time.
const plusOneHour = (time) => {
  const [h, m] = String(time || '').split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return time;
  if (h >= 23) return '23:59';
  return `${String(h + 1).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

/**
 * Organizer edit of an existing virtual meeting. Saves through
 * updateMeetingDetails, which emails only the invitees newly added here.
 */
export default function MeetingEditForm({ meeting, onSaved, onCancel }) {
  const [title, setTitle] = useState(meeting.title || '');
  const [date, setDate] = useState(meeting.meeting_date || '');
  const [startTime, setStartTime] = useState(meeting.start_time || '09:00');
  const [endTime, setEndTime] = useState(meeting.end_time || '10:00');
  const [description, setDescription] = useState(meeting.description || '');
  const [guests, setGuests] = useState((meeting.invitee_emails || []).map(e => String(e).toLowerCase()));
  const [guestInput, setGuestInput] = useState('');
  const [teamEmails, setTeamEmails] = useState([]);
  const [inviteeRoles, setInviteeRoles] = useState([]);
  const [saving, setSaving] = useState(false);
  // A recurring meeting can be changed on its own or across the rest of the series.
  const [scope, setScope] = useState('single');
  const inSeries = !!meeting.series_id;

  const { data: users = [] } = useAllUsers();
  const organizerEmail = String(meeting.organizer_email || '').toLowerCase();
  const roleEmails = emailsForRoles(users, inviteeRoles);
  const invitees = [...new Set([...guests, ...teamEmails, ...roleEmails]
    .map(e => String(e).toLowerCase())
    .filter(e => EMAIL_RE.test(e) && e !== organizerEmail))];

  const addGuest = () => {
    const value = guestInput.trim().toLowerCase();
    if (!EMAIL_RE.test(value)) {
      toast.error('Enter a valid email address');
      return;
    }
    setGuests(prev => (prev.includes(value) ? prev : [...prev, value]));
    setGuestInput('');
  };

  const save = async () => {
    if (saving) return;
    if (!title.trim()) {
      toast.error('Add a meeting title');
      return;
    }
    if (!date) {
      toast.error('Pick a meeting date');
      return;
    }
    if (startTime && endTime && endTime <= startTime) {
      toast.error('End time must be after the start time');
      return;
    }
    setSaving(true);
    try {
      const res = await base44.functions.invoke('updateMeetingDetails', {
        meeting_id: meeting.id,
        title: title.trim(),
        meeting_date: date,
        start_time: startTime,
        end_time: endTime,
        description: description.trim(),
        invitee_emails: invitees,
        apply_to_series: scope === 'future',
      });
      const payload = res?.data || {};
      if (!payload.meeting) throw new Error(payload.error || 'Failed to update the meeting');
      const added = payload.added || [];
      const removed = payload.removed || [];
      const failed = (payload.delivery || []).filter(d => d.status === 'failed').length;

      if (payload.series) {
        const count = payload.series.updated || 0;
        toast.success(`Series updated — ${count} upcoming ${count === 1 ? 'meeting' : 'meetings'} changed`);
        if (added.length) {
          toast.success(`Invitation emailed to ${added.length} new ${added.length === 1 ? 'invitee' : 'invitees'}`);
        }
        if (removed.length) {
          toast.success(`${removed.length} ${removed.length === 1 ? 'invitee was' : 'invitees were'} removed from the series`);
        }
        if ((payload.series.unsent_dates || []).length) {
          toast.warning(`${payload.series.unsent_dates.length} meeting${payload.series.unsent_dates.length === 1 ? '' : 's'} could not be emailed — everyone still receives the reminders`);
        }
      } else if (added.length) {
        const sent = added.length - failed;
        if (failed > 0) toast.warning(`Meeting updated — invitation sent to ${sent} of ${added.length} new invitees`);
        else toast.success(`Meeting updated — invitation sent to ${sent} new ${sent === 1 ? 'invitee' : 'invitees'}`);
      } else {
        toast.success('Meeting updated');
      }
      if (!payload.series && removed.length) {
        toast.success(`${removed.length} ${removed.length === 1 ? 'invitee was' : 'invitees were'} removed`);
      }
      onSaved?.(payload.meeting);
    } catch (e) {
      toast.error(e?.response?.data?.error || e.message || 'Failed to update the meeting');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      <div>
        <Label className="text-xs">Meeting title</Label>
        <Input value={title} onChange={e => setTitle(e.target.value)} className="mt-1" />
      </div>

      <div>
        <Label className="text-xs">Date</Label>
        <input
          type="date"
          value={date}
          onChange={e => setDate(e.target.value)}
          className="mt-1 flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <Label className="text-xs">Start time</Label>
          <input
            type="time"
            value={startTime}
            onChange={e => {
              const value = e.target.value;
              setStartTime(value);
              if (value) setEndTime(plusOneHour(value));
            }}
            className="mt-1 flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
        <div>
          <Label className="text-xs">End time</Label>
          <input
            type="time"
            value={endTime}
            onChange={e => setEndTime(e.target.value)}
            className="mt-1 flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
      </div>

      <div>
        <Label className="text-xs flex items-center gap-1.5"><Mail className="w-3.5 h-3.5" /> Invitees</Label>
        {guests.length === 0 ? (
          <p className="text-xs text-muted-foreground mt-1">Nobody invited yet.</p>
        ) : (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {guests.map(email => (
              <span key={email} className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border">
                {email}
                <button
                  type="button"
                  title="Remove invitee"
                  onClick={() => setGuests(prev => prev.filter(e => e !== email))}
                  className="hover:text-destructive"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}
        <div className="mt-1.5 flex items-center gap-2">
          <Input
            value={guestInput}
            onChange={e => setGuestInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addGuest(); } }}
            placeholder="customer@email.com"
            className="text-sm"
          />
          <Button type="button" variant="outline" size="sm" onClick={addGuest} className="shrink-0">Add</Button>
        </div>
      </div>

      <TeamInviteePicker
        users={users}
        members={teamEmails}
        roles={inviteeRoles}
        onMembersChange={setTeamEmails}
        onRolesChange={setInviteeRoles}
      />

      <div>
        <Label className="text-xs">Agenda / notes</Label>
        <Textarea value={description} onChange={e => setDescription(e.target.value)} rows={2} className="mt-1" />
      </div>

      {inSeries && (
        <div>
          <Label className="text-xs flex items-center gap-1.5"><Repeat className="w-3.5 h-3.5" /> Apply changes to</Label>
          <Select value={scope} onValueChange={setScope}>
            <SelectTrigger className="mt-1 h-8 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="single">This meeting only</SelectItem>
              <SelectItem value="future">This and all future meetings in the series</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      <p className="text-[11px] text-muted-foreground">
        {scope === 'future'
          ? 'The new details and invitee list are applied to this meeting and every later one. Meetings that already happened keep their record and responses, and only newly added invitees are emailed.'
          : 'Only invitees you add now are emailed — everyone already on the list keeps their link and response.'}
      </p>

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel} disabled={saving}>Cancel</Button>
        <Button onClick={save} disabled={saving} className="gap-2">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          {saving ? 'Saving…' : scope === 'future' ? 'Save to series' : 'Save changes'}
        </Button>
      </div>
    </div>
  );
}