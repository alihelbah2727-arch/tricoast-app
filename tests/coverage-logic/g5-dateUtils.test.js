/**
 * Modules covered: src/lib/dateUtils.js
 * Findings: D6 (dates one day early / UTC vs local), NEW-G5-1.
 *
 * Plain English: the app's date helpers are run here in Toronto time (the
 * company's time zone) so the UTC-vs-local problems in D6 show up as they do
 * for staff. The safe helpers (parseLocalDate / formatLocalDate /
 * formatDateISO with a YYYY-MM-DD string) print the date the user typed. The
 * raw `new Date('YYYY-MM-DD')` the review flags prints the day before in
 * Toronto. formatDateWithTime treats Base44's naive UTC timestamps as local
 * time, so activity logs show the wrong hour (D6 family). parseServerTimestamp
 * returns an Invalid Date (not null) for a malformed string that ends in "Z".
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  parseServerTimestamp, formatDateISO, formatDateDisplay, formatDateWithTime,
  parseDateISO, parseLocalDate, formatLocalDate,
} from '@/lib/dateUtils';

const ORIGINAL_TZ = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/Toronto'; });
afterAll(() => { process.env.TZ = ORIGINAL_TZ; });

describe('time zone setup', () => {
  it('runs in Toronto time (EST is UTC-5 in January)', () => {
    expect(new Date('2026-01-15T12:00:00Z').getHours()).toBe(7);
  });
});

describe('D6: raw new Date(YYYY-MM-DD) vs the local helpers', () => {
  it('raw new Date("2026-03-15") is the evening of March 14 in Toronto (the D6 bug pattern)', () => {
    const raw = new Date('2026-03-15');
    expect(raw.getDate()).toBe(14);
    expect(raw.getHours()).toBe(20);
  });

  it('the same raw parse is correct in UTC, which is why it passes on a UTC server', () => {
    process.env.TZ = 'UTC';
    try {
      expect(new Date('2026-03-15').getDate()).toBe(15);
    } finally {
      process.env.TZ = 'America/Toronto';
    }
  });

  it('parseLocalDate("2026-03-15") is local midnight on March 15', () => {
    const d = parseLocalDate('2026-03-15');
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 2, 15, 0]);
  });

  it('formatLocalDate prints the typed day, in Toronto and in Vancouver', () => {
    expect(formatLocalDate('2026-11-30')).toBe('Nov 30, 2026');
    process.env.TZ = 'America/Vancouver';
    try {
      expect(formatLocalDate('2026-11-30')).toBe('Nov 30, 2026');
    } finally {
      process.env.TZ = 'America/Toronto';
    }
  });
});

describe('parseServerTimestamp', () => {
  it('treats a naive Base44 timestamp as UTC', () => {
    expect(parseServerTimestamp('2026-08-06T17:59:37.879000').toISOString()).toBe('2026-08-06T17:59:37.879Z');
  });
  it('keeps an explicit Z or offset', () => {
    expect(parseServerTimestamp('2026-08-06T17:59:37Z').toISOString()).toBe('2026-08-06T17:59:37.000Z');
    expect(parseServerTimestamp('2026-08-06T17:59:37+05:30').toISOString()).toBe('2026-08-06T12:29:37.000Z');
    expect(parseServerTimestamp('2026-08-06T17:59:37-0400').toISOString()).toBe('2026-08-06T21:59:37.000Z');
  });
  it('trims whitespace', () => {
    expect(parseServerTimestamp('  2026-08-06T10:00:00  ').toISOString()).toBe('2026-08-06T10:00:00.000Z');
  });
  it('passes valid Dates through and rejects empty, invalid Dates and non-strings', () => {
    const d = new Date('2026-01-01T00:00:00Z');
    expect(parseServerTimestamp(d)).toBe(d);
    expect(parseServerTimestamp(new Date('nope'))).toBeNull();
    expect(parseServerTimestamp(null)).toBeNull();
    expect(parseServerTimestamp('')).toBeNull();
    expect(parseServerTimestamp(1767225600000)).toBeNull();
    expect(parseServerTimestamp('garbage')).toBeNull();
  });
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G5-1: a malformed string ending in "Z" returns null like other bad input', () => {
    // dateUtils.js:16 returns new Date(trimmed) unchecked -> Invalid Date, which
    // makes date-fns format() throw a RangeError in whatever renders it.
    expect(parseServerTimestamp('not-a-dateZ')).toBeNull();
  });
  it('pins today: the malformed "Z" string comes back as an Invalid Date', () => {
    const r = parseServerTimestamp('not-a-dateZ');
    expect(r).toBeInstanceOf(Date);
    expect(Number.isNaN(r.getTime())).toBe(true);
  });
});

describe('formatDateISO', () => {
  it('a YYYY-MM-DD string round-trips unchanged in Toronto', () => {
    expect(formatDateISO('2026-03-15')).toBe('2026-03-15');
    expect(formatDateISO('2026-12-31')).toBe('2026-12-31');
  });
  it('a Date or epoch number is formatted in local time', () => {
    expect(formatDateISO(new Date(2026, 0, 2, 23, 30))).toBe('2026-01-02');
    // 2026-03-15T02:00Z is 10 pm on March 14 in Toronto
    expect(formatDateISO(Date.parse('2026-03-15T02:00:00Z'))).toBe('2026-03-14');
  });
  it('empty / invalid input gives an empty string', () => {
    expect(formatDateISO('')).toBe('');
    expect(formatDateISO(null)).toBe('');
    expect(formatDateISO('2026-13-45')).toBe('');
  });
  it('pins today: a full timestamp string is rejected (becomes "") because T00:00:00 is appended', () => {
    expect(formatDateISO('2026-03-15T10:00:00Z')).toBe('');
  });
});

describe('formatDateDisplay', () => {
  it('formats a date-only string as the typed day', () => {
    expect(formatDateDisplay('2026-01-15')).toBe('Jan 15, 2026');
  });
  it('formats Date objects', () => {
    expect(formatDateDisplay(new Date(2026, 6, 1))).toBe('Jul 1, 2026');
  });
  it('uses an em dash for missing or invalid input', () => {
    expect(formatDateDisplay(undefined)).toBe('—');
    expect(formatDateDisplay('junk')).toBe('—');
  });
});

describe('formatDateWithTime', () => {
  it('formats an explicit UTC instant in Toronto time', () => {
    expect(formatDateWithTime('2026-01-15T19:30:00Z')).toBe('Jan 15, 2026 at 2:30 PM');
    expect(formatDateWithTime(new Date(2026, 0, 15, 9, 5))).toBe('Jan 15, 2026 at 9:05 AM');
  });
  it('uses an em dash for missing or invalid input', () => {
    expect(formatDateWithTime(null)).toBe('—');
    expect(formatDateWithTime('nonsense')).toBe('—');
  });
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D6: a naive Base44 timestamp (UTC, no Z) is shown at the right Toronto hour', () => {
    // 17:59 UTC on Aug 6 is 1:59 PM EDT. dateUtils.js:61 parses it as local time.
    expect(formatDateWithTime('2026-08-06T17:59:37.879000')).toBe('Aug 6, 2026 at 1:59 PM');
  });
  it('pins today: the naive timestamp is shown 4 hours late', () => {
    expect(formatDateWithTime('2026-08-06T17:59:37.879000')).toBe('Aug 6, 2026 at 5:59 PM');
  });
  it('pins today: a date-only string is shown as the evening before (D6)', () => {
    expect(formatDateWithTime('2026-03-15')).toBe('Mar 14, 2026 at 8:00 PM');
  });
});

describe('parseDateISO', () => {
  it('parses YYYY-MM-DD as local midnight', () => {
    const d = parseDateISO('2026-02-28');
    expect([d.getMonth(), d.getDate(), d.getHours()]).toEqual([1, 28, 0]);
  });
  it('rejects impossible dates and other formats', () => {
    expect(parseDateISO('2026-02-30')).toBeNull();
    expect(parseDateISO('15/03/2026')).toBeNull();
    expect(parseDateISO('')).toBeNull();
  });
});

describe('parseLocalDate', () => {
  it('unwraps { date } and { confirmed } trade-schedule wrappers', () => {
    expect(parseLocalDate({ date: '2026-05-04', type: 'tentative' }).getDate()).toBe(4);
    expect(parseLocalDate({ confirmed: '2026-05-06' }).getDate()).toBe(6);
    expect(parseLocalDate({})).toBeNull();
  });
  it('keeps the real instant of full timestamps', () => {
    expect(parseLocalDate('2026-03-15T02:00:00Z').toISOString()).toBe('2026-03-15T02:00:00.000Z');
  });
  it('handles Dates, blanks, bad values and numbers', () => {
    const d = new Date(2026, 1, 1);
    expect(parseLocalDate(d)).toBe(d);
    expect(parseLocalDate(new Date('x'))).toBeNull();
    expect(parseLocalDate('   ')).toBeNull();
    expect(parseLocalDate('2026-02-31')).toBeNull();
    expect(parseLocalDate('bogus')).toBeNull();
    expect(parseLocalDate(12345)).toBeNull();
    expect(parseLocalDate(null)).toBeNull();
  });
  it('formatLocalDate supports a custom pattern and missing values', () => {
    expect(formatLocalDate({ date: '2026-07-01' }, 'yyyy/MM/dd')).toBe('2026/07/01');
    expect(formatLocalDate(null)).toBe('—');
  });
});
