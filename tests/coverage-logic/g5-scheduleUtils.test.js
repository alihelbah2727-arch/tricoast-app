/**
 * Modules covered: src/lib/scheduleUtils.js, src/lib/timeOffUtils.js,
 * src/lib/scheduleTemplateDraft.js
 * Findings: none new; holidays are deliberately ignored by scheduleUtils
 * (documented in the module) — pinned as current behaviour.
 *
 * Plain English: construction schedules are built from task durations in
 * Monday-Friday workdays, each task starting the workday after the tasks it
 * depends on (or the same day when flagged). Moving a task pushes its
 * dependents. Leave records are Scheduled / Active / Completed relative to
 * today with an inclusive end day. The schedule-template draft is a
 * per-job, per-user localStorage cache.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  isWorkday, nextWorkday, toWorkday, addWorkdays, formatDate, parseDate, countWorkdays, formatRange,
  generateSchedule, rescheduleDownstream, STATUS_STYLES, TRADE_STYLES, STATUS_VALUES, TRADES, RENOVATION_TYPES,
} from '@/lib/scheduleUtils';
import {
  getLeaveStatus, isActiveLeave, isUpcomingLeave, formatDateRange, getLeaveDays,
  LEAVE_TYPE_ICONS, LEAVE_TYPE_COLORS, LEAVE_STATUS_COLORS,
} from '@/lib/timeOffUtils';
import { readTemplateDraft, saveTemplateDraft, clearTemplateDraft } from '@/lib/scheduleTemplateDraft';

const ORIGINAL_TZ = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/Toronto'; });
afterAll(() => { process.env.TZ = ORIGINAL_TZ; });

const fmt = (d) => formatDate(d);

describe('workday maths', () => {
  it('isWorkday: Mon-Fri only', () => {
    expect(isWorkday(parseDate('2026-11-20'))).toBe(true);  // Fri
    expect(isWorkday(parseDate('2026-11-21'))).toBe(false); // Sat
    expect(isWorkday(parseDate('2026-11-22'))).toBe(false); // Sun
  });
  it('nextWorkday skips the weekend; toWorkday keeps a weekday', () => {
    expect(fmt(nextWorkday(parseDate('2026-11-20')))).toBe('2026-11-23');
    expect(fmt(nextWorkday(parseDate('2026-11-18')))).toBe('2026-11-19');
    expect(fmt(toWorkday(parseDate('2026-11-21')))).toBe('2026-11-23');
    expect(fmt(toWorkday(parseDate('2026-11-18')))).toBe('2026-11-18');
  });
  it('addWorkdays: 0 is the same day, 3 from Thursday lands on Tuesday', () => {
    expect(fmt(addWorkdays(parseDate('2026-11-19'), 0))).toBe('2026-11-19');
    expect(fmt(addWorkdays(parseDate('2026-11-19'), 3))).toBe('2026-11-24');
  });
  it('parseDate is local midnight (no D6 shift)', () => {
    const d = parseDate('2026-03-15');
    expect([d.getDate(), d.getHours()]).toEqual([15, 0]);
  });
  it('countWorkdays is inclusive and 0 for reversed ranges', () => {
    expect(countWorkdays('2026-11-16', '2026-11-27')).toBe(10);
    expect(countWorkdays('2026-11-21', '2026-11-22')).toBe(0);
    expect(countWorkdays('2026-11-20', '2026-11-20')).toBe(1);
    expect(countWorkdays('2026-11-27', '2026-11-16')).toBe(0);
  });
  it('pins today: holidays are workdays (Christmas Fri 2026-12-25 counts)', () => {
    expect(isWorkday(parseDate('2026-12-25'))).toBe(true);
    expect(countWorkdays('2026-12-24', '2026-12-28')).toBe(3);
  });
  it('formatRange: dash for missing, one date for same-day, arrow otherwise', () => {
    expect(formatRange('', '2026-01-01')).toBe('—');
    const same = formatRange('2026-11-18', '2026-11-18');
    expect(same).not.toContain('→');
    expect(same).toMatch(/18/);
    const range = formatRange('2026-11-18', '2026-11-20');
    expect(range).toMatch(/18.*→.*20/);
  });
});

describe('generateSchedule', () => {
  const tasks = [
    { task_id: 'demo', duration_days: 2 },
    { task_id: 'plumb', duration_days: 3, depends_on: ['demo'] },
    { task_id: 'elec', duration_days: 1, depends_on: ['demo'], same_day_with_prev: true },
    { task_id: 'tile', duration_days: 2, depends_on: ['plumb', 'elec'] },
    { task_id: 'zero', duration_days: 0, depends_on: ['tile'] },
  ];
  it('chains dependencies across the weekend from a Thursday start', () => {
    const out = generateSchedule(tasks, '2026-11-19');
    const by = Object.fromEntries(out.map(t => [t.task_id, [t.start_date, t.end_date]]));
    expect(by.demo).toEqual(['2026-11-19', '2026-11-20']);
    expect(by.plumb).toEqual(['2026-11-23', '2026-11-25']);
    expect(by.elec).toEqual(['2026-11-20', '2026-11-20']); // same day as demo's end
    expect(by.tile).toEqual(['2026-11-26', '2026-11-27']);
    expect(by.zero).toEqual(['2026-11-30', '2026-11-30']); // duration 0 treated as 1 day
  });
  it('a weekend start date moves to Monday', () => {
    const out = generateSchedule([{ task_id: 'a', duration_days: 1 }], '2026-11-21');
    expect(out[0].start_date).toBe('2026-11-23');
  });
  it('tasks with missing or circular dependencies get null dates', () => {
    const out = generateSchedule([
      { task_id: 'a', depends_on: ['ghost'] },
      { task_id: 'b', depends_on: ['c'] }, { task_id: 'c', depends_on: ['b'] },
      { task_id: 'd' },
    ], '2026-11-18');
    expect(out.map(t => t.start_date)).toEqual([null, null, null, '2026-11-18']);
    expect(out[3].end_date).toBe('2026-11-18');
  });
});

describe('rescheduleDownstream', () => {
  it('pushes dependents after a task is moved, leaving unrelated tasks', () => {
    const tasks = [
      { task_id: 'demo', start_date: '2026-11-23', end_date: '2026-11-24', duration_days: 2 },
      { task_id: 'plumb', start_date: '2026-11-20', end_date: '2026-11-20', duration_days: 1, depends_on: ['demo'] },
      { task_id: 'elec', start_date: '2026-11-20', end_date: '2026-11-20', duration_days: 1, depends_on: ['demo'], same_day_with_prev: true },
      { task_id: 'tile', start_date: '2026-11-21', end_date: '2026-11-21', duration_days: 2, depends_on: ['plumb'] },
      { task_id: 'other', start_date: '2026-11-02', end_date: '2026-11-02', duration_days: 1 },
    ];
    const out = rescheduleDownstream(tasks, 'demo');
    const by = Object.fromEntries(out.map(t => [t.task_id, [t.start_date, t.end_date]]));
    expect(by.demo).toEqual(['2026-11-23', '2026-11-24']);
    expect(by.plumb).toEqual(['2026-11-25', '2026-11-25']);
    expect(by.elec).toEqual(['2026-11-24', '2026-11-24']);
    expect(by.tile).toEqual(['2026-11-26', '2026-11-27']);
    expect(by.other).toEqual(['2026-11-02', '2026-11-02']);
  });
  it('a dependent whose dependency has no dates is left alone', () => {
    const tasks = [
      { task_id: 'a', start_date: null, end_date: null },
      { task_id: 'b', start_date: '2026-11-20', end_date: '2026-11-20', depends_on: ['a'] },
    ];
    expect(rescheduleDownstream(tasks, 'a')[1].start_date).toBe('2026-11-20');
  });
  it('no-op when already consistent', () => {
    const tasks = [
      { task_id: 'a', start_date: '2026-11-18', end_date: '2026-11-18' },
      { task_id: 'b', start_date: '2026-11-19', end_date: '2026-11-19', depends_on: ['a'] },
    ];
    expect(rescheduleDownstream(tasks, 'a')).toEqual(tasks);
  });
});

describe('style / vocab constants', () => {
  it('every status and trade has a style; renovation types are listed', () => {
    STATUS_VALUES.forEach(s => expect(STATUS_STYLES[s]).toBeTruthy());
    TRADES.forEach(t => expect(TRADE_STYLES[t]).toBeTruthy());
    expect(RENOVATION_TYPES).toContain('Tub to Shower Conversion');
  });
});

describe('timeOffUtils', () => {
  const today = new Date(2026, 10, 18, 10);
  it('getLeaveStatus: Scheduled before, Active inclusive of the whole end day, Completed after', () => {
    expect(getLeaveStatus('2026-11-19', '2026-11-20', today)).toBe('Scheduled');
    expect(getLeaveStatus('2026-11-10', '2026-11-18', new Date(2026, 10, 18, 23, 59))).toBe('Active');
    expect(getLeaveStatus('2026-11-18', '2026-11-18', today)).toBe('Active');
    expect(getLeaveStatus('2026-11-01', '2026-11-17', today)).toBe('Completed');
    expect(getLeaveStatus(null, '2026-11-17', today)).toBe('Scheduled');
  });
  it('isActiveLeave / isUpcomingLeave honour Cancelled and Completed', () => {
    const active = { start_date: '2026-11-16', end_date: '2026-11-20' };
    expect(isActiveLeave(active, today)).toBe(true);
    expect(isActiveLeave({ ...active, status: 'Cancelled' }, today)).toBe(false);
    expect(isActiveLeave({ ...active, status: 'Completed' }, today)).toBe(false);
    const future = { start_date: '2026-12-01', end_date: '2026-12-05' };
    expect(isUpcomingLeave(future, today)).toBe(true);
    expect(isUpcomingLeave({ ...future, status: 'Cancelled' }, today)).toBe(false);
    expect(isUpcomingLeave(active, today)).toBe(false);
  });
  it('formatDateRange: single day, same month, cross-month, cross-year, missing', () => {
    expect(formatDateRange('2026-09-10', '2026-09-10')).toBe('Sep 10, 2026');
    expect(formatDateRange('2026-09-10', '2026-09-17')).toBe('Sep 10 – 17, 2026');
    expect(formatDateRange('2026-09-28', '2026-10-02')).toBe('Sep 28, 2026 – Oct 2, 2026');
    expect(formatDateRange('2026-12-28', '2027-01-04')).toBe('Dec 28, 2026 – Jan 4, 2027');
    expect(formatDateRange('', '2026-01-01')).toBe('');
  });
  it('getLeaveDays: inclusive calendar days, across DST, minimum 1', () => {
    expect(getLeaveDays('2026-09-10', '2026-09-17')).toBe(8);
    expect(getLeaveDays('2027-03-01', '2027-03-31')).toBe(31); // DST starts Mar 14
    expect(getLeaveDays('2026-10-30', '2026-11-02')).toBe(4);  // DST ends Nov 1
    expect(getLeaveDays('2026-09-17', '2026-09-10')).toBe(1);  // reversed -> 1
    expect(getLeaveDays(null, null)).toBe(0);
  });
  it('every leave type has an icon and colour', () => {
    Object.keys(LEAVE_TYPE_ICONS).forEach(k => expect(LEAVE_TYPE_COLORS[k]).toBeTruthy());
    expect(Object.keys(LEAVE_STATUS_COLORS)).toEqual(['Scheduled', 'Active', 'Completed', 'Cancelled']);
  });
});

describe('scheduleTemplateDraft (localStorage cache)', () => {
  let store;
  beforeEach(() => {
    store = new Map();
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    };
  });
  afterAll(() => { delete globalThis.localStorage; });

  it('saves, reads and clears per job and per user', () => {
    saveTemplateDraft('q1', 'rep@example.test', { projectStart: '2026-12-01', tasks: [1] });
    expect(store.has('sched-tpl-draft:q1:rep@example.test')).toBe(true);
    expect(readTemplateDraft('q1', 'rep@example.test')).toEqual({ projectStart: '2026-12-01', tasks: [1] });
    expect(readTemplateDraft('q1', 'other@example.test')).toBeNull();
    clearTemplateDraft('q1', 'rep@example.test');
    expect(readTemplateDraft('q1', 'rep@example.test')).toBeNull();
  });
  it('anonymous users share an "anon" key; no quote id is a no-op', () => {
    saveTemplateDraft('q2', '', { a: 1 });
    expect(store.has('sched-tpl-draft:q2:anon')).toBe(true);
    saveTemplateDraft(null, 'x', { a: 1 });
    expect(readTemplateDraft(null, 'x')).toBeNull();
    clearTemplateDraft(null, 'x');
    expect(store.size).toBe(1);
  });
  it('corrupt JSON and storage errors are swallowed', () => {
    store.set('sched-tpl-draft:q3:anon', '{not json');
    expect(readTemplateDraft('q3')).toBeNull();
    globalThis.localStorage = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('quota'); },
      removeItem: () => { throw new Error('blocked'); },
    };
    expect(() => saveTemplateDraft('q4', 'x', {})).not.toThrow();
    expect(() => clearTemplateDraft('q4', 'x')).not.toThrow();
    expect(readTemplateDraft('q4', 'x')).toBeNull();
  });
});
