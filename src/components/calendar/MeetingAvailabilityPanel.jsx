import React, { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { AlertTriangle, CalendarCheck, Check, Clock, Loader2, Sparkles } from 'lucide-react';
import {
  WORK_END,
  WORK_START,
  attendeeBusyBlocks,
  findConflicts,
  formatDayLabel,
  formatTime12,
  parseTimeToMinutes,
  suggestSlots,
  todayIso,
} from '@/lib/meetingAvailability';
import AttendeeAvailabilityList from '@/components/calendar/AttendeeAvailabilityList';

/**
 * Availability card shown inside the New Meeting form.
 * Warns about meetings already booked with the selected invitees and offers open
 * alternative slots the organizer can click to fill in the date and time.
 */
export default function MeetingAvailabilityPanel({
  meetings = [],
  loading = false,
  date,
  startTime,
  endTime,
  invitees = [],
  nameByEmail = {},
  onPick,
}) {
  const [showSlots, setShowSlots] = useState(false);

  const startMin = parseTimeToMinutes(startTime);
  const endMin = parseTimeToMinutes(endTime);
  const validTimes = startMin != null && endMin != null && endMin > startMin;
  // Availability comes from app calendars, so only internal users are checked.
  const internalInvitees = useMemo(
    () => [...new Set(invitees.map(e => String(e || '').toLowerCase().trim()).filter(Boolean))],
    [invitees],
  );
  const hasInvitees = internalInvitees.length > 0;
  const duration = validTimes ? endMin - startMin : 60;

  const conflicts = useMemo(
    () => (validTimes && hasInvitees ? findConflicts(meetings, { date, startTime, endTime, invitees: internalInvitees }) : []),
    [meetings, date, startTime, endTime, internalInvitees, validTimes, hasInvitees],
  );

  // Each attendee's booked periods on the chosen day.
  const attendees = useMemo(
    () => attendeeBusyBlocks(meetings, { date, invitees: internalInvitees })
      .map(person => ({ ...person, name: nameByEmail[person.email] || person.email })),
    [meetings, date, internalInvitees, nameByEmail],
  );

  // A conflict should surface the alternatives without an extra click.
  useEffect(() => {
    if (conflicts.length > 0) setShowSlots(true);
  }, [conflicts.length]);

  // Suggestions stay on the chosen day: one day searched, every open slot shown.
  const slots = useMemo(() => {
    if (!showSlots || !hasInvitees) return [];
    return suggestSlots(meetings, {
      fromDate: date || todayIso(),
      durationMinutes: duration,
      invitees: internalInvitees,
      days: 1,
      maxPerDay: 8,
      max: 8,
    });
  }, [showSlots, hasInvitees, meetings, date, duration, internalInvitees]);

  let status;
  if (loading) {
    status = <p className="text-xs text-muted-foreground">Checking invitee calendars…</p>;
  } else if (!hasInvitees) {
    status = <p className="text-xs text-muted-foreground">Add team members to check their schedules — guests have no Tri Coast calendar.</p>;
  } else if (!validTimes) {
    status = <p className="text-xs text-muted-foreground">Set a start and end time to check availability.</p>;
  } else if (conflicts.length > 0) {
    status = (
      <div className="space-y-1">
        <p className="text-xs font-medium text-amber-900">
          {conflicts.length} conflict{conflicts.length === 1 ? '' : 's'} with someone invited
        </p>
        <ul className="space-y-0.5">
          {conflicts.slice(0, 3).map((conflict, index) => (
            <li
              key={conflict.meeting.id || `${conflict.meeting.title}-${conflict.meeting.start_time}-${index}`}
              className="text-[11px] text-amber-800 flex items-start gap-1"
            >
              <Clock className="w-3 h-3 mt-0.5 shrink-0" />
              <span>
                <span className="font-medium">{conflict.meeting.title || 'Meeting'}</span>
                {' · '}
                {formatTime12(conflict.meeting.start_time)}–{formatTime12(conflict.meeting.end_time)}
                {' · '}
                {conflict.invitees.join(', ')}
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  } else {
    status = (
      <p className="text-xs text-emerald-700 flex items-center gap-1">
        <Check className="w-3 h-3" /> This time is open for everyone invited.
      </p>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-muted/40 p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
          {loading ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : conflicts.length > 0 ? (
            <AlertTriangle className="w-3 h-3 text-amber-600" />
          ) : (
            <CalendarCheck className="w-3 h-3 text-emerald-600" />
          )}
          Availability
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 px-1.5 text-[11px] gap-1 text-muted-foreground hover:text-foreground"
          onClick={() => setShowSlots(value => !value)}
          disabled={!hasInvitees || loading}
        >
          <Sparkles className="w-3 h-3" />
          {showSlots ? 'Hide times' : 'Suggest times'}
        </Button>
      </div>

      {status}

      {!loading && hasInvitees && attendees.length > 0 && (
        <AttendeeAvailabilityList attendees={attendees} />
      )}

      {showSlots && hasInvitees && (
        slots.length > 0 ? (
          <div className="pt-1.5 border-t border-border/70 space-y-1.5">
            <p className="text-[11px] text-muted-foreground">
              Open times on {date ? formatDayLabel(date) : 'the chosen day'} · {formatTime12(WORK_START)}–{formatTime12(WORK_END)}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {slots.map(slot => {
                const active = slot.date === date && slot.start_time === startTime;
                return (
                  <button
                    key={`${slot.date}-${slot.start_time}`}
                    type="button"
                    onClick={() => onPick?.(slot)}
                    className={`text-[11px] px-2 py-1 rounded-md border transition-colors ${
                      active
                        ? 'border-primary bg-primary/10 text-primary font-medium'
                        : 'border-border bg-card hover:border-primary/60 hover:bg-primary/5'
                    }`}
                  >
                    {formatDayLabel(slot.date)} · {formatTime12(slot.start_time)}
                  </button>
                );
              })}
            </div>
          </div>
        ) : !loading ? (
          <p className="text-[11px] text-muted-foreground pt-1.5 border-t border-border/70">
            No open {duration}-min slot for everyone on {date ? formatDayLabel(date) : 'the chosen day'} — try another time or day.
          </p>
        ) : null
      )}
    </div>
  );
}