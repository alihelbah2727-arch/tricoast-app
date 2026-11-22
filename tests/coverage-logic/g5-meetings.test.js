/**
 * Modules covered: src/lib/meetingAvailability.js, src/lib/meetingRecurrence.js,
 * src/lib/meetingReminders.js
 * Findings: none new.
 *
 * Plain English: virtual meetings are stored as local wall-clock times. These
 * tests check time parsing, double-booking detection for shared invitees,
 * the open-slot finder (weekdays 9-5, skips the past, max 2 per day), the
 * recurrence preview (daily / weekly / monthly, month-end clamping, the
 * 20-occurrence cap) and the 24h / 1h / "starting now" reminder stages with
 * their banner text. "Today" is frozen at Wed 2026-11-18 10:00 Toronto time.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import {
  WORK_START, WORK_END, SLOT_STEP_MIN, SEARCH_DAYS, DEFAULT_DURATION_MIN, parseTimeToMinutes, minutesToTime,
  formatTime12, todayIso, currentMinutes, addDaysIso, isWeekend, formatDayLabel, findConflicts, attendeeBusyBlocks, suggestSlots,
} from '@/lib/meetingAvailability';
import { MAX_OCCURRENCES, buildOccurrenceDates, formatSeriesEnd, describeRecurrence } from '@/lib/meetingRecurrence';
import { STAGES, reminderDateRange, isInvitee, activeStage, isDismissed, dismissReminder, reminderCopy } from '@/lib/meetingReminders';

const ORIGINAL_TZ = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/Toronto'; });
afterAll(() => { process.env.TZ = ORIGINAL_TZ; });
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 10, 18, 10, 0)); });
afterEach(() => { vi.useRealTimers(); });

const A = 'alice@example.test';
const B = 'bob@example.test';
const m = (id, date, start, end, invitees, extra = {}) => ({ id, meeting_date: date, start_time: start, end_time: end, invitee_emails: invitees, ...extra });

describe('time helpers', () => {
  it('constants', () => {
    expect([WORK_START, WORK_END, SLOT_STEP_MIN, SEARCH_DAYS, DEFAULT_DURATION_MIN]).toEqual(['09:00', '17:00', 30, 14, 60]);
  });
  it('parseTimeToMinutes', () => {
    expect(parseTimeToMinutes('09:30')).toBe(570);
    expect(parseTimeToMinutes(' 7:05:00 ')).toBe(425);
    expect(parseTimeToMinutes('24:00')).toBeNull();
    expect(parseTimeToMinutes('12:60')).toBeNull();
    expect(parseTimeToMinutes('noon')).toBeNull();
    expect(parseTimeToMinutes(900)).toBeNull();
    expect(parseTimeToMinutes('')).toBeNull();
  });
  it('minutesToTime clamps and rounds', () => {
    expect(minutesToTime(570)).toBe('09:30');
    expect(minutesToTime(-10)).toBe('00:00');
    expect(minutesToTime(5000)).toBe('23:59');
    expect(minutesToTime(89.6)).toBe('01:30');
  });
  it('formatTime12', () => {
    expect(formatTime12('00:05')).toBe('12:05 AM');
    expect(formatTime12('12:00')).toBe('12:00 PM');
    expect(formatTime12('14:30')).toBe('2:30 PM');
    expect(formatTime12('later')).toBe('later');
    expect(formatTime12(null)).toBe('');
  });
  it('today / now / date arithmetic in local time', () => {
    expect(todayIso()).toBe('2026-11-18');
    expect(currentMinutes()).toBe(600);
    expect(addDaysIso('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysIso('2027-03-13', 1)).toBe('2027-03-14'); // DST day
    expect(addDaysIso('bad', 3)).toBe('bad');
    expect(isWeekend('2026-11-21')).toBe(true);
    expect(isWeekend('2026-11-20')).toBe(false);
    expect(formatDayLabel('nope')).toBe('nope');
    expect(formatDayLabel('2026-11-20')).toMatch(/20/);
  });
});

describe('findConflicts', () => {
  const meetings = [
    m('1', '2026-11-20', '10:00', '11:00', [A.toUpperCase()]),
    m('2', '2026-11-20', '09:00', '09:30', [A, B]),
    m('3', '2026-11-20', '10:30', '12:00', ['carol@example.test']),
    m('4', '2026-11-20', '11:00', '10:00', [A]), // bad range ignored
    m('5', '2026-11-21', '10:00', '11:00', [A]),
    null,
  ];
  it('overlap with a shared invitee (case-insensitive), sorted by start', () => {
    const r = findConflicts(meetings, { date: '2026-11-20', startTime: '09:15', endTime: '10:15', invitees: [` ${A} `] });
    expect(r.map(c => c.meeting.id)).toEqual(['2', '1']);
    expect(r[1].invitees).toEqual([A]);
  });
  it('back-to-back meetings do not conflict; excludeId skips the meeting being edited', () => {
    expect(findConflicts(meetings, { date: '2026-11-20', startTime: '11:00', endTime: '12:00', invitees: [A] })).toEqual([]);
    expect(findConflicts(meetings, { date: '2026-11-20', startTime: '10:00', endTime: '10:30', invitees: [A], excludeId: '1' })).toEqual([]);
  });
  it('invalid input gives no conflicts', () => {
    expect(findConflicts(meetings, { date: '2026-11-20', startTime: '10:00', endTime: '09:00', invitees: [A] })).toEqual([]);
    expect(findConflicts(meetings, { date: '2026-11-20', startTime: '10:00', endTime: '11:00', invitees: [''] })).toEqual([]);
    expect(findConflicts()).toEqual([]);
  });
});

describe('attendeeBusyBlocks', () => {
  it('per invitee in invite order, sorted, free people get an empty list', () => {
    const r = attendeeBusyBlocks([
      m('1', '2026-11-20', '13:00', '14:00', [A], { title: 'Review' }),
      m('2', '2026-11-20', '09:00', '10:00', [A, 'x@example.test']),
      m('3', '2026-11-20', 'bad', '10:00', [A]),
      m('4', '2026-11-19', '09:00', '10:00', [A]),
    ], { date: '2026-11-20', invitees: [A, B] });
    expect(r).toEqual([
      { email: A, blocks: [{ start: 540, end: 600, title: 'Meeting' }, { start: 780, end: 840, title: 'Review' }] },
      { email: B, blocks: [] },
    ]);
    expect(attendeeBusyBlocks([], { date: '', invitees: [A] })).toEqual([]);
    expect(attendeeBusyBlocks()).toEqual([]);
  });
});

describe('suggestSlots', () => {
  it('skips past slots today (now 10:00 -> first slot 10:30) and takes 2 per weekday', () => {
    const slots = suggestSlots([], { invitees: [A], max: 4 });
    expect(slots).toEqual([
      { date: '2026-11-18', start_time: '10:30', end_time: '11:30' },
      { date: '2026-11-18', start_time: '11:00', end_time: '12:00' },
      { date: '2026-11-19', start_time: '09:00', end_time: '10:00' },
      { date: '2026-11-19', start_time: '09:30', end_time: '10:30' },
    ]);
  });
  it('skips weekends and busy blocks of invited people only', () => {
    const meetings = [
      m('1', '2026-11-23', '09:00', '12:00', [A]),
      m('2', '2026-11-23', '12:00', '13:00', ['other@example.test']),
      m('3', '2026-11-23', 'x', 'y', [A]),
      { meeting_date: null },
    ];
    const slots = suggestSlots(meetings, { invitees: [A], fromDate: '2026-11-21', max: 2 });
    expect(slots).toEqual([
      { date: '2026-11-23', start_time: '12:00', end_time: '13:00' },
      { date: '2026-11-23', start_time: '12:30', end_time: '13:30' },
    ]);
  });
  it('a past fromDate starts from today; minimum 15-minute duration', () => {
    const slots = suggestSlots([], { invitees: [A], fromDate: '2026-01-01', durationMinutes: 5, max: 1 });
    expect(slots).toEqual([{ date: '2026-11-18', start_time: '10:30', end_time: '10:45' }]);
  });
  it('no invitees, or a meeting longer than the work day, gives nothing', () => {
    expect(suggestSlots([], { invitees: [] })).toEqual([]);
    expect(suggestSlots([], { invitees: [A], durationMinutes: 600 })).toEqual([]);
  });
  it('custom hours fall back to 9-5 when unparsable', () => {
    const slots = suggestSlots([], { invitees: [A], fromDate: '2026-11-19', workStart: 'x', workEnd: 'y', max: 1 });
    expect(slots[0]).toEqual({ date: '2026-11-19', start_time: '09:00', end_time: '10:00' });
  });
});

describe('buildOccurrenceDates', () => {
  it('weekly every 2 weeks', () => {
    expect(buildOccurrenceDates({ startDate: '2026-11-18', interval: 2, until: '2026-12-31' }))
      .toEqual({ dates: ['2026-11-18', '2026-12-02', '2026-12-16', '2026-12-30'], truncated: false });
  });
  it('daily across the DST change keeps calendar days', () => {
    expect(buildOccurrenceDates({ startDate: '2027-03-13', frequency: 'daily', until: '2027-03-15' }).dates)
      .toEqual(['2027-03-13', '2027-03-14', '2027-03-15']);
  });
  it('monthly on the 31st clamps to month end (incl. Feb in a non-leap and leap year)', () => {
    expect(buildOccurrenceDates({ startDate: '2027-01-31', frequency: 'monthly', until: '2027-04-30' }).dates)
      .toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
    expect(buildOccurrenceDates({ startDate: '2027-12-31', frequency: 'monthly', until: '2028-02-29' }).dates)
      .toEqual(['2027-12-31', '2028-01-31', '2028-02-29']);
  });
  it('caps at 20 and flags truncation; interval clamped to 1-12; unknown frequency -> weekly', () => {
    const r = buildOccurrenceDates({ startDate: '2026-01-01', frequency: 'daily', until: '2026-12-31' });
    expect(r.dates).toHaveLength(MAX_OCCURRENCES);
    expect(r.truncated).toBe(true);
    expect(buildOccurrenceDates({ startDate: '2026-01-01', frequency: 'monthly', interval: 99, until: '2027-01-01' }).dates)
      .toEqual(['2026-01-01', '2027-01-01']);
    expect(buildOccurrenceDates({ startDate: '2026-01-01', frequency: 'yearly', interval: 'x', until: '2026-01-15' }).dates)
      .toEqual(['2026-01-01', '2026-01-08', '2026-01-15']);
  });
  it('validation errors', () => {
    expect(buildOccurrenceDates({ startDate: '', until: '2026-01-01' }).error).toBe('Pick a date for the first meeting');
    expect(buildOccurrenceDates({ startDate: '2026-01-01', until: '1/2/26' }).error).toBe('Pick an end date for the series');
    expect(buildOccurrenceDates({ startDate: '2026-01-02', until: '2026-01-01' }).error).toBe('The end date must be on or after the first meeting');
  });
  it('describeRecurrence / formatSeriesEnd', () => {
    expect(describeRecurrence({ frequency: 'weekly', interval: 2, until: '2027-03-10' })).toBe('Every 2 weeks until Mar 10, 2027');
    expect(describeRecurrence({ frequency: 'daily', interval: 1 })).toBe('Every day');
    expect(describeRecurrence({ frequency: 'odd', interval: 0 })).toBe('Every week');
    expect(describeRecurrence({ frequency: 'monthly', interval: 3, until: 'bad' })).toBe('Every 3 months');
    expect(formatSeriesEnd('')).toBe('');
  });
});

describe('meetingReminders', () => {
  const mtg = m('m1', '2026-11-18', '11:00', '11:45', [A], { organizer_email: 'Org@Example.test' });
  const at = (h, min) => new Date(2026, 10, 18, h, min);

  it('stages and date range', () => {
    expect(STAGES).toEqual(['24h', '1h', 'start']);
    expect(reminderDateRange()).toEqual({ from: '2026-11-18', to: '2026-11-19' });
  });
  it('isInvitee includes the organiser, case-insensitive', () => {
    expect(isInvitee(mtg, 'org@example.test')).toBe(true);
    expect(isInvitee(mtg, ` ${A.toUpperCase()} `)).toBe(true);
    expect(isInvitee(mtg, B)).toBe(false);
    expect(isInvitee(null, A)).toBe(false);
    expect(isInvitee(mtg, '')).toBe(false);
  });
  it('activeStage boundaries', () => {
    expect(activeStage(mtg, at(10, 0))).toBe('1h');      // exactly 60 min before
    expect(activeStage(mtg, at(9, 59))).toBe('24h');
    expect(activeStage(mtg, at(11, 0))).toBe('start');
    expect(activeStage(mtg, at(11, 45))).toBe('start');   // end inclusive
    expect(activeStage(mtg, at(11, 46))).toBeNull();
    expect(activeStage({ ...mtg, meeting_date: '2026-11-20' }, at(10, 0))).toBeNull(); // >24h away
    expect(activeStage({ ...mtg, end_time: null }, at(11, 59))).toBe('start'); // default 1h length
    expect(activeStage({ meeting_date: null })).toBeNull();
    expect(activeStage({ meeting_date: 'junk' })).toBeNull();
  });
  it('a meeting with no start time is at local midnight', () => {
    expect(activeStage({ meeting_date: '2026-11-19', start_time: null }, at(10, 0))).toBe('24h');
  });
  it('reminderCopy texts', () => {
    expect(reminderCopy('start', mtg, at(11, 5))).toEqual({ badge: 'Meeting starting now', when: 'Started at 11:00 AM' });
    expect(reminderCopy('1h', mtg, at(10, 15))).toEqual({ badge: 'Meeting in 1 hour', when: 'Starts in 45 min (11:00 AM)' });
    expect(reminderCopy('24h', mtg, at(8, 0))).toEqual({ badge: 'Meeting reminder', when: 'Today at 11:00 AM' });
    expect(reminderCopy('24h', { ...mtg, meeting_date: '2026-11-19' }, at(10, 0))).toEqual({ badge: 'Meeting reminder', when: 'Tomorrow at 11:00 AM' });
    expect(reminderCopy('1h', mtg, at(11, 0)).when).toBe('Starts in 1 min (11:00 AM)');
    expect(reminderCopy('24h', { meeting_date: null, start_time: '09:00' }, at(8, 0)).when).toBe('Tomorrow at 9:00 AM');
  });
  it('dismissal is stored per user, meeting and stage; storage failure is tolerated', () => {
    const store = new Map();
    globalThis.window = { localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } };
    try {
      expect(isDismissed(A, 'm1', '1h')).toBe(false);
      dismissReminder(A.toUpperCase(), 'm1', '1h');
      expect(store.get(`meeting-reminder-dismissed:${A}:m1:1h`)).toBe('1');
      expect(isDismissed(A, 'm1', '1h')).toBe(true);
      expect(isDismissed(A, 'm1', '24h')).toBe(false);
      globalThis.window = { localStorage: { getItem: () => { throw new Error('x'); }, setItem: () => { throw new Error('x'); } } };
      expect(isDismissed(A, 'm1', '1h')).toBe(false);
      expect(() => dismissReminder(A, 'm1', '1h')).not.toThrow();
    } finally {
      delete globalThis.window;
    }
  });
});
