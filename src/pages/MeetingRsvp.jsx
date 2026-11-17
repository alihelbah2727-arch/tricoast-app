import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { formatLocalDate } from '@/lib/dateUtils';
import { CalendarDays, Clock, User, Video, CheckCircle2, XCircle } from 'lucide-react';

const prettyTime = (t) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec((t || '').trim());
  if (!m) return (t || '').trim();
  const h = parseInt(m[1], 10) % 12 || 12;
  return `${h}:${m[2]} ${parseInt(m[1], 10) >= 12 ? 'PM' : 'AM'}`;
};

export default function MeetingRsvp() {
  const { token } = useParams();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await base44.functions.invoke('getMeetingRsvp', { token });
        let payload = res.data || {};
        // An Accept / Decline button in the email lands here with the answer.
        const intent = new URLSearchParams(window.location.search).get('r');
        const wanted = intent === 'accept' ? 'Accepted' : intent === 'decline' ? 'Declined' : null;
        if (wanted && payload.meeting && payload.status !== wanted) {
          const saved = await base44.functions.invoke('submitMeetingRsvp', { token, response: wanted });
          payload = { ...payload, status: saved.data?.status || wanted, responded_at: saved.data?.responded_at };
        }
        if (!cancelled) setData(payload);
      } catch (e) {
        if (!cancelled) setError(e?.response?.data?.error || 'We could not open this RSVP link.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [token]);

  const respond = async (response) => {
    setSaving(true);
    setError('');
    try {
      const res = await base44.functions.invoke('submitMeetingRsvp', { token, response });
      setData((d) => ({ ...d, status: res.data?.status || response, responded_at: res.data?.responded_at }));
    } catch (e) {
      setError(e?.response?.data?.error || 'Could not save your response. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const meeting = data?.meeting;
  const status = data?.status || 'Pending';
  const timeRange = [prettyTime(meeting?.start_time), prettyTime(meeting?.end_time)].filter(Boolean).join(' – ');

  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <div className="h-1.5 bg-primary" />
        <div className="p-6 space-y-5">
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">
            <Video className="w-4 h-4" /> Tri Coast OS · Meeting invitation
          </p>

          {loading ? (
            <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
              <span className="w-4 h-4 border-2 border-muted border-t-primary rounded-full animate-spin" />
              Loading your invitation…
            </div>
          ) : !meeting ? (
            <div className="space-y-2 py-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <XCircle className="w-4 h-4 text-red-600" />
                {error && !data ? 'This link cannot be opened' : 'This meeting has been cancelled'}
              </div>
              <p className="text-sm text-muted-foreground">
                {error && !data
                  ? error
                  : 'The organizer cancelled this meeting, so no response is needed.'}
              </p>
            </div>
          ) : (
            <>
              <div>
                <h1 className="text-lg font-semibold leading-snug text-foreground">{meeting.title}</h1>
                <div className="mt-2 space-y-1 text-sm text-muted-foreground">
                  <p className="flex items-center gap-1.5">
                    <CalendarDays className="w-3.5 h-3.5" />
                    {formatLocalDate(meeting.meeting_date, 'EEEE, MMM d, yyyy')}
                  </p>
                  {timeRange && (
                    <p className="flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" />{timeRange}</p>
                  )}
                  <p className="flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5" /> Organizer: {meeting.organizer_name || 'Tri Coast'}
                  </p>
                </div>
              </div>

              {meeting.description && (
                <p className="whitespace-pre-wrap rounded-lg border border-border bg-muted/30 p-3 text-sm text-foreground/90">
                  {meeting.description}
                </p>
              )}

              {status !== 'Pending' && (
                <div
                  className={`flex items-center gap-2 rounded-lg border p-3 text-sm font-medium ${
                    status === 'Accepted'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-red-200 bg-red-50 text-red-700'
                  }`}
                >
                  {status === 'Accepted' ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                  You responded: {status}
                </div>
              )}

              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">
                  {status === 'Pending' ? 'Will you attend?' : 'Change your response'}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={saving || status === 'Accepted'}
                    onClick={() => respond('Accepted')}
                    className="flex-1 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    disabled={saving || status === 'Declined'}
                    onClick={() => respond('Declined')}
                    className="flex-1 rounded-lg border border-red-200 bg-card px-4 py-2.5 text-sm font-semibold text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50"
                  >
                    Decline
                  </button>
                </div>
                {error && <p className="text-xs text-red-600">{error}</p>}
              </div>

              {meeting.meeting_link && (
                <a
                  href={meeting.meeting_link}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex text-xs font-medium text-primary hover:underline"
                >
                  Open the video meeting link
                </a>
              )}

              <p className="border-t border-border pt-3 text-[11px] text-muted-foreground">
                Sent to {data.invitee_email}. This link is personal to you.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}