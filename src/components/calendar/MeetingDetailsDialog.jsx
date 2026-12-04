import React, { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Video, CalendarDays, Copy, Check, ExternalLink, Users, User, Pencil, Repeat, CalendarX2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { formatLocalDate } from '@/lib/dateUtils';
import { describeRecurrence } from '@/lib/meetingRecurrence';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import MeetingEditForm from '@/components/calendar/MeetingEditForm';
import MeetingAccessPolicy from '@/components/calendar/MeetingAccessPolicy';

const prettyTime = (t) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec((t || '').trim());
  if (!m) return (t || '').trim();
  const h = parseInt(m[1], 10) % 12 || 12;
  return `${h}:${m[2]} ${parseInt(m[1], 10) >= 12 ? 'PM' : 'AM'}`;
};

const STATUS_STYLE = {
  Sent: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Partial: 'bg-amber-50 text-amber-700 border-amber-200',
  Failed: 'bg-red-50 text-red-700 border-red-200',
  Pending: 'bg-muted text-muted-foreground border-border',
};

const RSVP_STYLE = {
  Accepted: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Declined: 'bg-red-50 text-red-700 border-red-200',
  Pending: 'bg-muted text-muted-foreground border-border',
};

export default function MeetingDetailsDialog({ open, meeting, onClose, onUpdated }) {
  const { user } = useAuth();
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [rsvps, setRsvps] = useState([]);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [confirmCancelOne, setConfirmCancelOne] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  // Each invitee's own Accept / Decline answer, read fresh every time the card opens.
  useEffect(() => {
    if (!open || !meeting?.id) return;
    let cancelled = false;
    setEditing(false);
    setConfirmCancel(false);
    setConfirmCancelOne(false);
    setRsvps([]);
    base44.functions.invoke('listMeetingRsvps', { meeting_id: meeting.id })
      .then((res) => { if (!cancelled) setRsvps(res.data?.rsvps || []); })
      .catch(() => { if (!cancelled) setRsvps([]); });
    return () => { cancelled = true; };
  }, [open, meeting?.id, meeting?.updated_date]);

  const rsvpByEmail = useMemo(
    () => Object.fromEntries(rsvps.map((r) => [String(r.email || '').toLowerCase(), r])),
    [rsvps],
  );

  if (!meeting) return null;

  const timeRange = [prettyTime(meeting.start_time), prettyTime(meeting.end_time)].filter(Boolean).join(' – ');
  const invitees = meeting.invitee_emails || [];
  // Only the person who organised the meeting (or an admin) may change it.
  const canEdit = !!user?.email && (
    user.role === 'admin'
    || String(user.email).toLowerCase() === String(meeting.organizer_email || '').toLowerCase()
  );

  const accepted = rsvps.filter((r) => r.status === 'Accepted').length;
  const declined = rsvps.filter((r) => r.status === 'Declined').length;
  const awaiting = Math.max(0, invitees.length - accepted - declined);

  // Cancels every meeting still ahead in this series: one email per invitee
  // listing the dates that were called off.
  const cancelSeries = async () => {
    if (cancelling) return;
    setCancelling(true);
    try {
      const res = await base44.functions.invoke('cancelMeetingSeries', { meeting_id: meeting.id });
      const payload = res?.data || {};
      const count = payload.cancelled || 0;
      if (!count) {
        toast.info('No upcoming meetings left in this series');
      } else {
        toast.success(`${count} upcoming ${count === 1 ? 'meeting' : 'meetings'} cancelled${payload.sent ? ` — ${payload.sent} ${payload.sent === 1 ? 'invitee' : 'invitees'} notified` : ''}`);
      }
      onClose?.();
    } catch (e) {
      toast.error(e?.response?.data?.error || e.message || 'Failed to cancel the series');
    } finally {
      setCancelling(false);
    }
  };

  // Cancels just this one occurrence. The rest of the series is left untouched.
  const cancelThisMeeting = async () => {
    if (cancelling) return;
    setCancelling(true);
    let notice = null;
    try {
      if (invitees.length) {
        try {
          const res = await base44.functions.invoke('notifyMeetingCancelled', { meeting_id: meeting.id });
          notice = { sent: res?.data?.sent ?? 0, failed: res?.data?.failed ?? 0 };
        } catch (err) {
          console.error('meeting cancellation notify error', err);
          notice = { error: true };
        }
      }
      await base44.entities.CalendarMeeting.delete(meeting.id);
      toast.success('Meeting cancelled');
      if (notice?.error) {
        toast.warning('Meeting cancelled, but the invitees could not be emailed');
      } else if (notice?.failed > 0) {
        toast.warning(`Cancellation sent to ${notice.sent} invitee${notice.sent === 1 ? '' : 's'}, ${notice.failed} failed`);
      } else if (notice?.sent > 0) {
        toast.success(`${notice.sent} invitee${notice.sent === 1 ? '' : 's'} notified the meeting was cancelled`);
      }
      onClose?.();
    } catch (e) {
      toast.error(e?.response?.data?.error || e.message || 'Failed to cancel the meeting');
    } finally {
      setCancelling(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(meeting.meeting_link || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (_) {
      toast.error('Could not copy the link');
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-start gap-2 text-base">
            {meeting.meeting_link
              ? <Video className="w-4 h-4 text-sky-600 mt-0.5 shrink-0" />
              : <CalendarDays className="w-4 h-4 text-violet-600 mt-0.5 shrink-0" />}
            <span className="min-w-0">{meeting.title}</span>
          </DialogTitle>
        </DialogHeader>

        {editing ? (
          <MeetingEditForm
            meeting={meeting}
            onCancel={() => setEditing(false)}
            onSaved={(saved) => { setEditing(false); onUpdated?.(saved); }}
          />
        ) : (
        <>
        <div className="space-y-3">
          <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm space-y-1">
            <p className="font-medium">{formatLocalDate(meeting.meeting_date, 'EEEE, MMM d, yyyy')}</p>
            {timeRange && <p className="text-xs text-muted-foreground">{timeRange}</p>}
            <p className="text-xs text-muted-foreground flex items-center gap-1.5">
              <User className="w-3 h-3" /> {meeting.organizer_name || meeting.organizer_email}
            </p>
            {meeting.series_id && (
              <p className="text-[11px] text-sky-800 flex items-start gap-1.5 pt-1 border-t border-border/60">
                <Repeat className="w-3 h-3 mt-0.5 shrink-0" />
                <span>
                  Part of a recurring series
                  {meeting.recurrence_frequency
                    ? ` · ${describeRecurrence({
                        frequency: meeting.recurrence_frequency,
                        interval: meeting.recurrence_interval || 1,
                        until: meeting.recurrence_until,
                      })}`
                    : ''}
                  {meeting.series_sequence && meeting.series_total
                    ? ` · meeting ${meeting.series_sequence} of ${meeting.series_total}`
                    : ''}
                </span>
              </p>
            )}
          </div>

          {meeting.description && (
            <p className="text-sm whitespace-pre-wrap text-foreground/90">{meeting.description}</p>
          )}

          {meeting.meeting_link ? (
            <div>
              <Label className="text-xs">Video meeting link</Label>
              <div className="mt-1 flex items-center gap-2">
                <Input value={meeting.meeting_link} readOnly className="text-xs" onFocus={(e) => e.target.select()} />
                <Button type="button" variant="outline" size="sm" onClick={copy} className="shrink-0 gap-1.5">
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </Button>
              </div>
              <a href={meeting.meeting_link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline mt-1.5">
                <ExternalLink className="w-3 h-3" /> Join meeting
              </a>
              <MeetingAccessPolicy className="mt-2" />
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">Calendar event — no video link.</p>
          )}

          <div>
            <div className="flex items-center justify-between">
              <Label className="text-xs flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> Invitees ({invitees.length})</Label>
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full border ${STATUS_STYLE[meeting.invite_status] || STATUS_STYLE.Pending}`}>
                {meeting.invite_status || 'Pending'}
              </span>
            </div>
            {invitees.length > 0 && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                <span className="px-1.5 py-0.5 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200">{accepted} accepted</span>
                <span className="px-1.5 py-0.5 rounded-full border bg-red-50 text-red-700 border-red-200">{declined} declined</span>
                <span className="px-1.5 py-0.5 rounded-full border bg-muted text-muted-foreground border-border">{awaiting} awaiting</span>
              </div>
            )}
            {invitees.length === 0 ? (
              <p className="text-xs text-muted-foreground mt-1">No invitees were added.</p>
            ) : (
              <div className="mt-1.5 space-y-1">
                {invitees.map(email => {
                  const rsvp = rsvpByEmail[String(email || '').toLowerCase()];
                  const status = rsvp?.status || 'Pending';
                  return (
                    <div key={email} className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/20 px-2 py-1">
                      <span className="text-[11px] text-muted-foreground truncate">{email}</span>
                      <span className={`shrink-0 text-[10px] px-1.5 py-0.5 rounded-full border ${RSVP_STYLE[status] || RSVP_STYLE.Pending}`}>
                        {status === 'Pending' ? 'No response' : status}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            {meeting.invite_error && (
              <p className="text-[11px] text-red-600 mt-1.5">{meeting.invite_error}</p>
            )}
          </div>
        </div>

        {confirmCancelOne && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 space-y-2">
            <p className="text-xs text-red-900">
              {meeting.series_id
                ? 'Cancel only this meeting? The rest of the series stays booked, and everyone invited is emailed that this date was called off.'
                : 'Cancel this meeting? Everyone invited is emailed that it was called off.'}
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setConfirmCancelOne(false)} disabled={cancelling}>Keep meeting</Button>
              <Button size="sm" onClick={cancelThisMeeting} disabled={cancelling} className="gap-1.5 bg-red-600 hover:bg-red-700 text-white">
                {cancelling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CalendarX2 className="w-3.5 h-3.5" />}
                {cancelling ? 'Cancelling…' : meeting.series_id ? 'Cancel this meeting' : 'Cancel meeting'}
              </Button>
            </div>
          </div>
        )}

        {confirmCancel && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 space-y-2">
            <p className="text-xs text-red-900">
              Cancel every remaining meeting in this series? Everyone invited is emailed once with the dates that were called off. Meetings that already happened are kept.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setConfirmCancel(false)} disabled={cancelling}>Keep series</Button>
              <Button size="sm" onClick={cancelSeries} disabled={cancelling} className="gap-1.5 bg-red-600 hover:bg-red-700 text-white">
                {cancelling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CalendarX2 className="w-3.5 h-3.5" />}
                {cancelling ? 'Cancelling…' : 'Cancel series'}
              </Button>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 flex-wrap">
          {canEdit && !confirmCancel && !confirmCancelOne && (
            <Button variant="outline" onClick={() => setConfirmCancelOne(true)} className="gap-1.5 text-red-700 hover:text-red-800">
              <CalendarX2 className="w-3.5 h-3.5" /> {meeting.series_id ? 'Cancel this meeting only' : 'Cancel meeting'}
            </Button>
          )}
          {canEdit && meeting.series_id && !confirmCancel && !confirmCancelOne && (
            <Button variant="outline" onClick={() => setConfirmCancel(true)} className="gap-1.5 text-red-700 hover:text-red-800">
              <CalendarX2 className="w-3.5 h-3.5" /> Cancel series
            </Button>
          )}
          {canEdit && (
            <Button variant="outline" onClick={() => setEditing(true)} className="gap-1.5">
              <Pencil className="w-3.5 h-3.5" /> Edit meeting
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>Close</Button>
        </div>
        </>
        )}
      </DialogContent>
    </Dialog>
  );
}