import React, { useEffect, useMemo, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Video, Loader2, Copy, Check, X, Mail, CalendarCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useAllUsers } from '@/lib/useAllUsers';
import TeamInviteePicker, { emailsForRoles } from '@/components/calendar/TeamInviteePicker';
import MeetingAvailabilityPanel from '@/components/calendar/MeetingAvailabilityPanel';
import { findConflicts } from '@/lib/meetingAvailability';
import RecurrenceFields from '@/components/calendar/RecurrenceFields';
import { buildOccurrenceDates } from '@/lib/meetingRecurrence';

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const addDaysIso = (iso, days) => {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (Number.isNaN(y)) return '';
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

const newSeriesId = () => (typeof crypto !== 'undefined' && crypto.randomUUID
  ? crypto.randomUUID()
  : `series-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

// A meeting is always one hour long: the end time follows the start time.
const plusOneHour = (time) => {
  const [h, m] = String(time || '').split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return time;
  if (h >= 23) return '23:59';
  return `${String(h + 1).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

/**
 * Virtual meeting form used inside the calendar's event form.
 * Submits to sendMeetingInvites, which creates the video link and emails the
 * invitation to every selected team member and guest.
 */
export default function VirtualMeetingForm({ date, onCreated, onDateChange }) {
  const [title, setTitle] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [description, setDescription] = useState('');
  const [guestInput, setGuestInput] = useState('');
  const [guests, setGuests] = useState([]);
  const [teamEmails, setTeamEmails] = useState([]);
  const [inviteeRoles, setInviteeRoles] = useState([]);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);
  const [meetings, setMeetings] = useState([]);
  const [loadingMeetings, setLoadingMeetings] = useState(false);
  // Recurrence: off by default; when on, one meeting is created per occurrence.
  const [recurring, setRecurring] = useState(false);
  const [frequency, setFrequency] = useState('weekly');
  const [interval, setIntervalValue] = useState('1');
  const [until, setUntil] = useState('');
  // Generated once, so a retried save reuses the same series instead of creating it twice.
  const [seriesId] = useState(newSeriesId);

  const occurrencePlan = recurring
    ? buildOccurrenceDates({ startDate: date, frequency, interval, until })
    : { dates: [] };

  const toggleRecurring = (on) => {
    setRecurring(on);
    if (on && !until && date) setUntil(addDaysIso(date, 28));
  };

  const { data: users = [] } = useAllUsers();
  // Everyone invited as a team member: picked individually plus everyone the
  // selected roles pull in (deduped, case-insensitive).
  const roleEmails = emailsForRoles(users, inviteeRoles);
  const teamInvitees = [...new Set([...teamEmails, ...roleEmails].map(e => e.toLowerCase()))];
  // Everyone the availability check looks at: team members plus guest addresses.
  const invitees = [...new Set([...teamInvitees, ...guests])];

  const nameByEmail = useMemo(
    () => Object.fromEntries((users || []).map(u => [String(u.email || '').toLowerCase(), u.full_name || u.email])),
    [users],
  );

  // Availability and the suggested times only cover the chosen day, so only that
  // day's meetings are loaded.
  useEffect(() => {
    if (!date) return undefined;
    let cancelled = false;
    setLoadingMeetings(true);
    base44.entities.CalendarMeeting
      .filter({ meeting_date: { $gte: date, $lte: date } }, { limit: 200 })
      .then(page => {
        if (cancelled) return;
        setMeetings(Array.isArray(page) ? page : page?.items || []);
      })
      .catch(async () => {
        if (cancelled) return;
        const page = await base44.entities.CalendarMeeting.list({ limit: 200 }).catch(() => []);
        if (cancelled) return;
        setMeetings(Array.isArray(page) ? page : page?.items || []);
      })
      .finally(() => { if (!cancelled) setLoadingMeetings(false); });
    return () => { cancelled = true; };
  }, [date]);

  const pickSlot = (slot) => {
    setStartTime(slot.start_time);
    setEndTime(plusOneHour(slot.start_time));
    if (slot.date !== date) onDateChange?.(slot.date);
  };

  const addGuest = () => {
    const value = guestInput.trim().toLowerCase();
    if (!EMAIL_RE.test(value)) {
      toast.error('Enter a valid email address');
      return;
    }
    setGuests(prev => (prev.includes(value) ? prev : [...prev, value]));
    setGuestInput('');
  };

  const copyLink = async () => {
    try {
      const link = result?.meeting?.meeting_link || (result?.meetings || [])[0]?.meeting_link || '';
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (_) {
      toast.error('Could not copy the link');
    }
  };

  const submit = async () => {
    if (sending) return;
    if (!title.trim()) {
      toast.error('Add a meeting title');
      return;
    }
    if (startTime && endTime && endTime <= startTime) {
      toast.error('End time must be after the start time');
      return;
    }
    setSending(true);
    try {
      // Final availability recheck: the slot may have been taken since it was shown.
      if (teamInvitees.length > 0 && date) {
        const fresh = await base44.entities.CalendarMeeting
          .filter({ meeting_date: { $gte: date, $lte: date } }, { limit: 200 })
          .then(page => (Array.isArray(page) ? page : page?.items || []))
          .catch(() => null);
        if (fresh) {
          const clashes = findConflicts(fresh, { date, startTime, endTime, invitees: teamInvitees });
          if (clashes.length > 0) {
            setMeetings(prev => {
              const merged = new Map(prev.map(m => [m.id, m]));
              fresh.forEach(m => merged.set(m.id, m));
              return [...merged.values()];
            });
            toast.error('That time was just booked for someone invited — pick a suggested time');
            return;
          }
        }
      }

      // A recurring meeting becomes one record per occurrence, created and invited
      // together by the server so the series can be edited or cancelled as a unit.
      if (recurring) {
        if (occurrencePlan.error) {
          toast.error(occurrencePlan.error);
          return;
        }
        const res = await base44.functions.invoke('createRecurringMeetings', {
          title: title.trim(),
          meeting_date: date,
          start_time: startTime,
          end_time: endTime,
          description: description.trim(),
          invitee_emails: invitees,
          series_id: seriesId,
          recurrence_frequency: frequency,
          recurrence_interval: Math.max(1, Number(interval) || 1),
          recurrence_until: until,
        });
        const seriesPayload = res?.data || {};
        const createdMeetings = seriesPayload.meetings || [];
        if (!createdMeetings.length) {
          throw new Error(seriesPayload.error || 'Failed to create the meetings');
        }
        setResult(seriesPayload);
        onCreated?.(createdMeetings[0]);

        const seriesDelivery = seriesPayload.delivery || [];
        const seriesFailed = seriesDelivery.filter(d => d.status === 'failed').length;
        if (!seriesDelivery.length) {
          toast.success(`${createdMeetings.length} meetings created with video links`);
        } else if (seriesFailed === 0) {
          toast.success(`${createdMeetings.length} meetings created — invitations sent`);
        } else {
          toast.warning(`${createdMeetings.length} meetings created — ${seriesFailed} invitations failed`);
        }
        return;
      }

      const res = await base44.functions.invoke('sendMeetingInvites', {
        title: title.trim(),
        meeting_date: date,
        start_time: startTime,
        end_time: endTime,
        description: description.trim(),
        invitee_emails: invitees,
      });
      const payload = res?.data || {};
      if (!payload.meeting) throw new Error(payload.error || 'Failed to create the meeting');
      setResult(payload);
      onCreated?.(payload.meeting);

      const delivery = payload.delivery || [];
      const failed = delivery.filter(d => d.status === 'failed').length;
      const sent = delivery.length - failed;
      if (!delivery.length) toast.success('Meeting created with a video link');
      else if (failed === 0) toast.success(`Invitation sent to ${sent} ${sent === 1 ? 'person' : 'people'}`);
      else toast.warning(`Invitation sent to ${sent}, ${failed} failed`);
    } catch (e) {
      toast.error(e?.response?.data?.error || e.message || 'Failed to create the meeting');
    } finally {
      setSending(false);
    }
  };

  if (result) {
    const delivery = result.delivery || [];
    const failed = delivery.filter(d => d.status === 'failed');
    const created = result.meetings || (result.meeting ? [result.meeting] : []);
    const firstMeeting = created[0] || result.meeting;
    return (
      <div className="space-y-3">
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
          <p className="text-sm font-semibold text-emerald-900 flex items-center gap-2">
            <CalendarCheck className="w-4 h-4" />
            {created.length > 1 ? `${created.length} meetings created` : 'Meeting created'}
          </p>
          <p className="text-xs text-emerald-800 mt-1">
            {delivery.length === 0
              ? 'No invitees were selected — share the link below when you are ready.'
              : failed.length === 0
                ? `Invitation emailed to ${delivery.length} ${delivery.length === 1 ? 'person' : 'people'}.`
                : `Emailed to ${delivery.length - failed.length} of ${delivery.length} invitees.`}
          </p>
          {created.length > 1 && (
            <p className="text-[11px] text-emerald-800 mt-1">
              {result.series?.label || 'Recurring series'} · {created[0].meeting_date} → {created[created.length - 1].meeting_date}
            </p>
          )}
        </div>

        <div>
          <Label className="text-xs">
            {created.length > 1 ? `Video link — first meeting (${created[0].meeting_date})` : 'Video meeting link'}
          </Label>
          <div className="mt-1 flex items-center gap-2">
            <Input value={firstMeeting?.meeting_link || ''} readOnly className="text-xs" onFocus={(e) => e.target.select()} />
            <Button type="button" variant="outline" size="sm" onClick={copyLink} className="shrink-0 gap-1.5">
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
        </div>

        {(firstMeeting?.invitee_emails || []).length > 0 && (
          <div>
            <Label className="text-xs">Invited</Label>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {firstMeeting.invitee_emails.map(email => {
                const bad = failed.some(f => f.email === email);
                return (
                  <span key={email} className={`text-[11px] px-2 py-0.5 rounded-full border ${bad ? 'bg-red-50 text-red-700 border-red-200' : 'bg-muted text-muted-foreground border-border'}`} title={bad ? 'Delivery failed' : 'Delivered'}>
                    {email}
                  </span>
                );
              })}
            </div>
            {failed.length > 0 && (
              <p className="text-[11px] text-red-600 mt-1.5">Failed: {failed.map(f => f.email).join(', ')}</p>
            )}
          </div>
        )}

        <p className="text-[11px] text-muted-foreground">
          {created.length > 1
            ? 'Every meeting is on the calendar — open any one of them to edit or cancel the series.'
            : 'The meeting is on the calendar — click it any time to reopen the link.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div>
        <Label className="text-xs">Meeting title</Label>
        <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Site measurement walkthrough" className="mt-1" />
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
          <input type="time" value={endTime} onChange={e => setEndTime(e.target.value)} className="mt-1 flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring" />
        </div>
      </div>

      <RecurrenceFields
        startDate={date}
        enabled={recurring}
        onEnabledChange={toggleRecurring}
        frequency={frequency}
        interval={interval}
        until={until}
        onFrequencyChange={setFrequency}
        onIntervalChange={setIntervalValue}
        onUntilChange={setUntil}
      />

      <TeamInviteePicker
        users={users}
        members={teamEmails}
        roles={inviteeRoles}
        onMembersChange={setTeamEmails}
        onRolesChange={setInviteeRoles}
      />

      <div>
        <Label className="text-xs flex items-center gap-1.5"><Mail className="w-3.5 h-3.5" /> Guest emails</Label>
        <div className="mt-1 flex items-center gap-2">
          <Input
            value={guestInput}
            onChange={e => setGuestInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addGuest(); } }}
            placeholder="customer@email.com"
          />
          <Button type="button" variant="outline" size="sm" onClick={addGuest} className="shrink-0">Add</Button>
        </div>
        {guests.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {guests.map(email => (
              <span key={email} className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border">
                {email}
                <button type="button" onClick={() => setGuests(prev => prev.filter(e => e !== email))} className="hover:text-destructive"><X className="w-3 h-3" /></button>
              </span>
            ))}
          </div>
        )}
      </div>

      <MeetingAvailabilityPanel
        meetings={meetings}
        loading={loadingMeetings}
        date={date}
        startTime={startTime}
        endTime={endTime}
        invitees={teamInvitees}
        nameByEmail={nameByEmail}
        onPick={pickSlot}
      />

      <div>
        <Label className="text-xs">Agenda / notes</Label>
        <Textarea value={description} onChange={e => setDescription(e.target.value)} rows={2} className="mt-1" placeholder="What will you cover?" />
      </div>

      <Button onClick={submit} disabled={sending} className="w-full gap-2">
        {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Video className="w-4 h-4" />}
        {sending
          ? (recurring ? 'Creating meetings & sending invites…' : 'Creating link & sending invites…')
          : recurring && occurrencePlan.dates.length > 1
            ? `Create ${occurrencePlan.dates.length} meetings & send invites`
            : 'Create video link & send invites'}
      </Button>
    </div>
  );
}