/**
 * Modules covered: src/lib/canadianHolidays.js
 * Findings: A6 (no province-specific holidays), NEW-G5-3 (Victoria Day wrong
 * when May 25 is a Monday).
 *
 * Plain English: the scheduler blocks weekends and an Ontario list of
 * statutory holidays. Worked examples for 2026 and 2027 check every date.
 * Victoria Day is "the Monday before May 25" (May 18-24); the code also
 * accepts May 25 itself and never looks at May 18, so in 2026 it blocks
 * Monday May 25 and leaves the real holiday (Monday May 18) open for booking.
 * Which holidays count (Remembrance Day, Civic Holiday, Easter Monday, BC and
 * Alberta days, observed-on-Monday rules) is a business choice and is pinned
 * as current behaviour pending the owner.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getCanadianHolidays, isBlockedDate, getBlockedReason, CANADIAN_HOLIDAYS } from '@/lib/canadianHolidays';

const ORIGINAL_TZ = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/Toronto'; });
afterAll(() => { process.env.TZ = ORIGINAL_TZ; });

describe('getCanadianHolidays — worked years', () => {
  it('2027 matches the Ontario calendar exactly', () => {
    expect([...getCanadianHolidays(2027)].sort()).toEqual([
      '2027-01-01', // New Year
      '2027-02-15', // Family Day (3rd Mon Feb)
      '2027-03-26', // Good Friday (Easter Mar 28)
      '2027-05-24', // Victoria Day
      '2027-07-01', '2027-08-02', '2027-09-06', '2027-10-11',
      '2027-11-11', '2027-12-25', '2027-12-26',
    ]);
  });

  it('2026: Family Day Feb 16, Good Friday Apr 3, Civic Aug 3, Labour Sep 7, Thanksgiving Oct 12', () => {
    const h = getCanadianHolidays(2026);
    ['2026-02-16', '2026-04-03', '2026-08-03', '2026-09-07', '2026-10-12'].forEach(d => expect(h.has(d)).toBe(true));
    expect(h.size).toBe(11);
  });

  it('Easter edge years: Good Friday 2024-03-29, 2025-04-18, 2038-04-23', () => {
    expect(getCanadianHolidays(2024).has('2024-03-29')).toBe(true);
    expect(getCanadianHolidays(2025).has('2025-04-18')).toBe(true);
    expect(getCanadianHolidays(2038).has('2038-04-23')).toBe(true);
  });

  it('Victoria Day is right when May 24 is a Monday (2027) and in 2028 (May 22)', () => {
    expect(getCanadianHolidays(2028).has('2028-05-22')).toBe(true);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G5-3: Victoria Day 2026 is Monday May 18, not May 25', () => {
    const h = getCanadianHolidays(2026);
    expect(h.has('2026-05-18')).toBe(true);
    expect(h.has('2026-05-25')).toBe(false);
  });

  it('pins today: 2026 blocks May 25 and leaves May 18 open', () => {
    const h = getCanadianHolidays(2026);
    expect(h.has('2026-05-25')).toBe(true);
    expect(h.has('2026-05-18')).toBe(false);
  });
});

describe('isBlockedDate / getBlockedReason', () => {
  it('weekends are blocked with a reason', () => {
    expect(isBlockedDate('2026-11-21')).toBe(true); // Saturday
    expect(getBlockedReason('2026-11-21')).toBe('Saturday — no work scheduled');
    expect(isBlockedDate('2026-11-22')).toBe(true); // Sunday
    expect(getBlockedReason('2026-11-22')).toBe('Sunday — no work scheduled');
  });
  it('a weekday statutory holiday is blocked', () => {
    expect(isBlockedDate('2027-07-01')).toBe(true); // Thursday
    expect(getBlockedReason('2027-07-01')).toBe('Canadian statutory holiday — no work scheduled');
  });
  it('an ordinary weekday is open', () => {
    expect(isBlockedDate('2027-07-02')).toBe(false);
    expect(getBlockedReason('2027-07-02')).toBeNull();
  });
  it('empty input is not blocked', () => {
    expect(isBlockedDate('')).toBe(false);
    expect(isBlockedDate(null)).toBe(false);
    expect(getBlockedReason(undefined)).toBeNull();
  });
  it('the precomputed set covers the current year and the next 3 only', () => {
    const y = new Date().getFullYear();
    expect(CANADIAN_HOLIDAYS.has(`${y}-12-25`)).toBe(true);
    expect(CANADIAN_HOLIDAYS.has(`${y + 3}-07-01`)).toBe(true);
    expect(CANADIAN_HOLIDAYS.has(`${y + 4}-07-01`)).toBe(false);
    expect(CANADIAN_HOLIDAYS.has(`${y - 1}-07-01`)).toBe(false);
  });
});

describe('CURRENT BEHAVIOUR — pending owner decision: which holidays block scheduling', () => {
  it('Remembrance Day (not an Ontario statutory holiday) is blocked', () => {
    expect(getCanadianHolidays(2027).has('2027-11-11')).toBe(true);
  });
  it('Easter Monday is not blocked', () => {
    expect(getCanadianHolidays(2027).has('2027-03-29')).toBe(false);
  });
  it('no observed-day shift: Boxing Day 2026 is a Saturday and Monday Dec 28 stays open', () => {
    expect(isBlockedDate('2026-12-28')).toBe(false);
  });
  it('BC / Alberta-only days are not blocked (Truth and Reconciliation Sep 30 2027, a Thursday)', () => {
    expect(isBlockedDate('2027-09-30')).toBe(false);
  });
  it('BC Family Day is the same 3rd Monday as Ontario, so it is covered by accident', () => {
    expect(getCanadianHolidays(2027).has('2027-02-15')).toBe(true);
  });
});
