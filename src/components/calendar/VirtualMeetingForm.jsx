import React, { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Video, Loader2, Copy, Check, X, UserPlus, Mail, CalendarCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useAllUsers } from '@/lib/useAllUsers';

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * Virtual meeting form used inside the calendar's event form.
 * Submits to sendMeetingInvites, which creates the video link and emails the
 * invitation to every selected team member and guest.
 */
export default function VirtualMeetingForm({ date, onCreated }) {
  const [title, setTitle] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [description, setDescription] = useState('');
  const [guestInput, setGuestInput] = useState('');
  const [guests, setGuests] = useState([]);
  const [teamEmails, setTeamEmails] = useState([]);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);

  const { data: users = [] } = useAllUsers();
  const teamOptions = (users || []).filter(u => u?.email && !teamEmails.includes(u.email));

  const addTeamMember = (email) => {
    if (!email) return;
    setTeamEmails(prev => (prev.includes(email) ? prev : [...prev, email]));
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
      await navigator.clipboard.writeText(result.meeting.meeting_link);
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
      const res = await base44.functions.invoke('sendMeetingInvites', {
        title: title.trim(),
        meeting_date: date,
        start_time: startTime,
        end_time: endTime,
        description: description.trim(),
        invitee_emails: [...teamEmails, ...guests],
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
    return (
      <div className="space-y-3">
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
          <p className="text-sm font-semibold text-emerald-900 flex items-center gap-2">
            <CalendarCheck className="w-4 h-4" /> Meeting created
          </p>
          <p className="text-xs text-emerald-800 mt-1">
            {delivery.length === 0
              ? 'No invitees were selected — share the link below when you are ready.'
              : failed.length === 0
                ? `Invitation emailed to ${delivery.length} ${delivery.length === 1 ? 'person' : 'people'}.`
                : `Emailed to ${delivery.length - failed.length} of ${delivery.length} invitees.`}
          </p>
        </div>

        <div>
          <Label className="text-xs">Video meeting link</Label>
          <div className="mt-1 flex items-center gap-2">
            <Input value={result.meeting.meeting_link} readOnly className="text-xs" onFocus={(e) => e.target.select()} />
            <Button type="button" variant="outline" size="sm" onClick={copyLink} className="shrink-0 gap-1.5">
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
        </div>

        {(result.meeting.invitee_emails || []).length > 0 && (
          <div>
            <Label className="text-xs">Invited</Label>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {result.meeting.invitee_emails.map(email => {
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

        <p className="text-[11px] text-muted-foreground">The meeting is on the calendar — click it any time to reopen the link.</p>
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
          <input type="time" value={startTime} onChange={e => setStartTime(e.target.value)} className="mt-1 flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring" />
        </div>
        <div>
          <Label className="text-xs">End time</Label>
          <input type="time" value={endTime} onChange={e => setEndTime(e.target.value)} className="mt-1 flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring" />
        </div>
      </div>

      <div>
        <Label className="text-xs flex items-center gap-1.5"><UserPlus className="w-3.5 h-3.5" /> Team members</Label>
        <Select value="" onValueChange={addTeamMember}>
          <SelectTrigger className="mt-1"><SelectValue placeholder="Add an app user…" /></SelectTrigger>
          <SelectContent>
            {teamOptions.length === 0 ? (
              <SelectItem value="_none" disabled>No more users</SelectItem>
            ) : teamOptions.map(u => (
              <SelectItem key={u.id || u.email} value={u.email}>{u.full_name || u.email}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {teamEmails.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {teamEmails.map(email => (
              <span key={email} className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border">
                {email}
                <button type="button" onClick={() => setTeamEmails(prev => prev.filter(e => e !== email))} className="hover:text-destructive"><X className="w-3 h-3" /></button>
              </span>
            ))}
          </div>
        )}
      </div>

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

      <div>
        <Label className="text-xs">Agenda / notes</Label>
        <Textarea value={description} onChange={e => setDescription(e.target.value)} rows={2} className="mt-1" placeholder="What will you cover?" />
      </div>

      <Button onClick={submit} disabled={sending} className="w-full gap-2">
        {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Video className="w-4 h-4" />}
        {sending ? 'Creating link & sending invites…' : 'Create video link & send invites'}
      </Button>
    </div>
  );
}