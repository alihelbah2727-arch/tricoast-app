/**
 * In-app virtual meeting reminders.
 *
 * A CalendarMeeting produces three reminder stages for everyone invited:
 *   24h  — less than 24 hours before the meeting starts
 *   1h   — less than an hour before it starts
 *   start — from the meeting start until its end time
 *
 * Times are plain local wall-clock values (HH:MM on YYYY-MM-DD), exactly how
 * CalendarMeeting stores them, so no timezone conversion is needed.
 */

import { addDaysIso, formatTime12, parseTimeToMinutes, todayIso } from '@/lib/meetingAvailability';

export const STAGES = ['24h', '1h', 'start'];

const HOUR = 60 * 60 * 1000;

/** Dates worth checking: today and tomorrow (a 24h window can reach tomorrow). */
export function reminderDateRange() {
  const from = todayIso();
  return { from, to: addDaysIso(from, 1) };
}

export function isInvitee(meeting, email) {
  const who = String(email || '').toLowerCase().trim();
  if (!who || !meeting) return false;
  if (String(meeting.organizer_email || '').toLowerCase().trim() === who) return true;
  return (meeting.invitee_emails || []).some(e => String(e || '').toLowerCase().trim() === who);
}

function meetingDate(meeting) {
  if (!meeting?.meeting_date) return null;
  const start = parseTimeToMinutes(meeting.start_time);
  const parsed = new Date(`${meeting.meeting_date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  if (start != null) parsed.setMinutes(start);
  return parsed;
}

function meetingEndTime(meeting) {
  const start = meetingDate(meeting);
  if (!start) return null;
  const end = parseTimeToMinutes(meeting.end_time);
  if (end == null) return new Date(start.getTime() + HOUR);
  const parsed = new Date(`${meeting.meeting_date}T00:00:00`);
  parsed.setMinutes(end);
  return parsed;
}

/** The reminder stage that applies right now, or null when none does. */
export function activeStage(meeting, now = new Date()) {
  const start = meetingDate(meeting);
  if (!start) return null;
  const end = meetingEndTime(meeting) || new Date(start.getTime() + HOUR);
  const until = start.getTime() - now.getTime();
  if (now >= start && now <= end) return 'start';
  if (until > 0 && until <= HOUR) return '1h';
  if (until > HOUR && until <= 24 * HOUR) return '24h';
  return null;
}

const dismissKey = (email, meetingId, stage) =>
  `meeting-reminder-dismissed:${String(email || '').toLowerCase()}:${meetingId}:${stage}`;

export function isDismissed(email, meetingId, stage) {
  try {
    return window.localStorage.getItem(dismissKey(email, meetingId, stage)) === '1';
  } catch (_) {
    return false;
  }
}

export function dismissReminder(email, meetingId, stage) {
  try {
    window.localStorage.setItem(dismissKey(email, meetingId, stage), '1');
  } catch (_) {
    /* storage unavailable — the banner simply reappears next reload */
  }
}

/** Heading + timing line for a due reminder. */
export function reminderCopy(stage, meeting, now = new Date()) {
  const start = meetingDate(meeting);
  const time = formatTime12(meeting.start_time);
  if (stage === 'start') {
    return { badge: 'Meeting starting now', when: `Started at ${time}` };
  }
  const minutes = start ? Math.max(1, Math.round((start.getTime() - now.getTime()) / 60000)) : null;
  const when = minutes != null && minutes <= 60
    ? `Starts in ${minutes} min (${time})`
    : `${meeting.meeting_date === todayIso() ? 'Today' : 'Tomorrow'} at ${time}`;
  return { badge: stage === '1h' ? 'Meeting in 1 hour' : 'Meeting reminder', when };
}