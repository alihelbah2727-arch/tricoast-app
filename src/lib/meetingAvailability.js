/**
 * Availability helpers for virtual meetings.
 *
 * Availability is derived only from CalendarMeeting records created in Tri Coast
 * OS: a meeting blocks anyone listed in its invitee_emails. Times are treated as
 * plain local wall-clock times (HH:MM on a YYYY-MM-DD date), which is exactly how
 * CalendarMeeting stores them, so no timezone conversion is needed.
 */

export const WORK_START = '09:00';
export const WORK_END = '17:00';
export const SLOT_STEP_MIN = 30;
export const SEARCH_DAYS = 14;
export const DEFAULT_DURATION_MIN = 60;

function pad(n) {
  return String(n).padStart(2, '0');
}

/** 'HH:MM' → minutes from midnight, or null when unparsable. */
export function parseTimeToMinutes(value) {
  if (!value || typeof value !== 'string') return null;
  const match = value.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** minutes from midnight → 'HH:MM'. */
export function minutesToTime(totalMinutes) {
  const safe = Math.max(0, Math.min(24 * 60 - 1, Math.round(totalMinutes)));
  return `${pad(Math.floor(safe / 60))}:${pad(safe % 60)}`;
}

/** '14:30' → '2:30 PM'. */
export function formatTime12(value) {
  const mins = parseTimeToMinutes(value);
  if (mins == null) return value || '';
  const hours24 = Math.floor(mins / 60);
  const minutes = mins % 60;
  const suffix = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${pad(minutes)} ${suffix}`;
}

function toIso(dateObj) {
  return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}`;
}

/** Today's date in the viewer's local timezone as YYYY-MM-DD. */
export function todayIso() {
  return toIso(new Date());
}

/** Minutes elapsed today, used to skip slots already in the past. */
export function currentMinutes() {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

/** YYYY-MM-DD + n days → YYYY-MM-DD, without timezone drift. */
export function addDaysIso(iso, days) {
  const base = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(base.getTime())) return iso;
  base.setDate(base.getDate() + days);
  return toIso(base);
}

export function isWeekend(iso) {
  const day = new Date(`${iso}T00:00:00`).getDay();
  return day === 0 || day === 6;
}

export function formatDayLabel(iso) {
  const parsed = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

function normalizeSet(invitees = []) {
  return new Set(invitees.map(e => String(e || '').toLowerCase().trim()).filter(Boolean));
}

function meetingBusyRange(meeting) {
  const start = parseTimeToMinutes(meeting?.start_time);
  const end = parseTimeToMinutes(meeting?.end_time);
  if (start == null || end == null || end <= start) return null;
  return { start, end };
}

/**
 * Meetings that overlap the given time and share at least one invitee.
 * Returns [{ meeting, invitees }] sorted by start time.
 */
export function findConflicts(meetings = [], { date, startTime, endTime, invitees = [], excludeId } = {}) {
  const start = parseTimeToMinutes(startTime);
  const end = parseTimeToMinutes(endTime);
  const who = normalizeSet(invitees);
  if (!date || start == null || end == null || end <= start || who.size === 0) return [];

  const conflicts = [];
  meetings.forEach(meeting => {
    if (!meeting || meeting.meeting_date !== date) return;
    if (excludeId && meeting.id === excludeId) return;
    const range = meetingBusyRange(meeting);
    if (!range) return;
    if (!(start < range.end && range.start < end)) return;
    const shared = (meeting.invitee_emails || [])
      .map(e => String(e || '').toLowerCase().trim())
      .filter(e => who.has(e));
    if (shared.length === 0) return;
    conflicts.push({ meeting, invitees: shared });
  });

  return conflicts.sort((a, b) => (parseTimeToMinutes(a.meeting.start_time) || 0) - (parseTimeToMinutes(b.meeting.start_time) || 0));
}

/**
 * Each attendee's booked periods on one date, for internal app users only.
 * Returns [{ email, blocks: [{ start, end, title }] }] in the order invited,
 * with an empty blocks list for someone who is completely free that day.
 */
export function attendeeBusyBlocks(meetings = [], { date, invitees = [] } = {}) {
  const who = normalizeSet(invitees);
  if (!date || who.size === 0) return [];

  const perPerson = new Map([...who].map(email => [email, []]));
  meetings.forEach(meeting => {
    if (!meeting || meeting.meeting_date !== date) return;
    const range = meetingBusyRange(meeting);
    if (!range) return;
    (meeting.invitee_emails || []).forEach(raw => {
      const email = String(raw || '').toLowerCase().trim();
      const blocks = perPerson.get(email);
      if (!blocks) return;
      blocks.push({ start: range.start, end: range.end, title: meeting.title || 'Meeting' });
    });
  });

  return [...perPerson.entries()].map(([email, blocks]) => ({
    email,
    blocks: blocks.sort((a, b) => a.start - b.start),
  }));
}

/**
 * Open slots for everyone invited, starting from fromDate (or today) and looking
 * ahead over weekdays inside working hours.
 */
export function suggestSlots(meetings = [], {
  fromDate,
  durationMinutes = DEFAULT_DURATION_MIN,
  invitees = [],
  days = SEARCH_DAYS,
  workStart = WORK_START,
  workEnd = WORK_END,
  stepMinutes = SLOT_STEP_MIN,
  maxPerDay = 2,
  max = 6,
} = {}) {
  const who = normalizeSet(invitees);
  if (who.size === 0) return [];

  const duration = Math.max(15, Math.round(durationMinutes || DEFAULT_DURATION_MIN));
  const dayStart = parseTimeToMinutes(workStart) ?? 9 * 60;
  const dayEnd = parseTimeToMinutes(workEnd) ?? 17 * 60;
  if (dayEnd - duration < dayStart) return [];

  const today = todayIso();
  const startDate = fromDate && fromDate > today ? fromDate : today;
  const nowMin = currentMinutes();

  // Busy blocks per date, only for meetings that include someone invited.
  const busy = new Map();
  meetings.forEach(meeting => {
    if (!meeting || !meeting.meeting_date) return;
    if (!(meeting.invitee_emails || []).some(e => who.has(String(e || '').toLowerCase().trim()))) return;
    const range = meetingBusyRange(meeting);
    if (!range) return;
    if (!busy.has(meeting.meeting_date)) busy.set(meeting.meeting_date, []);
    busy.get(meeting.meeting_date).push(range);
  });

  const slots = [];
  for (let offset = 0; offset < days && slots.length < max; offset += 1) {
    const iso = addDaysIso(startDate, offset);
    if (isWeekend(iso)) continue;
    const blocks = busy.get(iso) || [];
    let takenThisDay = 0;
    for (let start = dayStart; start + duration <= dayEnd && takenThisDay < maxPerDay && slots.length < max; start += stepMinutes) {
      if (iso === today && start < nowMin + 30) continue;
      if (blocks.some(block => start < block.end && block.start < start + duration)) continue;
      slots.push({ date: iso, start_time: minutesToTime(start), end_time: minutesToTime(start + duration) });
      takenThisDay += 1;
    }
  }
  return slots;
}