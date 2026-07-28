/**
 * Canadian (Ontario) statutory holidays — computed for current + next 3 years.
 * Returns a Set of 'YYYY-MM-DD' strings.
 */

function pad(n) { return String(n).padStart(2, '0'); }

// nth weekday in a month: e.g. nthDay(2024, 8, 1, 1) = first Monday in Aug 2024
function nthDay(year, month, weekday, nth) {
  // month: 1-based
  let count = 0;
  for (let d = 1; d <= 31; d++) {
    const dt = new Date(year, month - 1, d);
    if (dt.getMonth() !== month - 1) break;
    if (dt.getDay() === weekday) {
      count++;
      if (count === nth) return `${year}-${pad(month)}-${pad(d)}`;
    }
  }
  return null;
}

// last weekday in a month
function lastDay(year, month, weekday) {
  let last = null;
  for (let d = 1; d <= 31; d++) {
    const dt = new Date(year, month - 1, d);
    if (dt.getMonth() !== month - 1) break;
    if (dt.getDay() === weekday) last = `${year}-${pad(month)}-${pad(d)}`;
  }
  return last;
}

// Easter Sunday (Gregorian) for a given year
function easterSunday(Y) {
  const a = Y % 19, b = Math.floor(Y / 100), c = Y % 100;
  const d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

function addDays(year, month, day, n) {
  const d = new Date(year, month - 1, day + n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function getCanadianHolidays(year) {
  const holidays = new Set();

  // New Year's Day
  holidays.add(`${year}-01-01`);

  // Family Day — 3rd Monday in February (Ontario)
  holidays.add(nthDay(year, 2, 1, 3));

  // Good Friday — 2 days before Easter
  const { month: em, day: ed } = easterSunday(year);
  holidays.add(addDays(year, em, ed, -2));

  // Victoria Day — last Monday on or before May 25
  for (let d = 25; d >= 19; d--) {
    const dt = new Date(year, 4, d);
    if (dt.getDay() === 1) { holidays.add(`${year}-05-${pad(d)}`); break; }
  }

  // Canada Day — July 1
  holidays.add(`${year}-07-01`);

  // Civic Holiday (Simcoe Day) — 1st Monday in August (Ontario)
  holidays.add(nthDay(year, 8, 1, 1));

  // Labour Day — 1st Monday in September
  holidays.add(nthDay(year, 9, 1, 1));

  // Thanksgiving — 2nd Monday in October
  holidays.add(nthDay(year, 10, 1, 2));

  // Remembrance Day — November 11
  holidays.add(`${year}-11-11`);

  // Christmas Day — December 25
  holidays.add(`${year}-12-25`);

  // Boxing Day — December 26
  holidays.add(`${year}-12-26`);

  holidays.delete(null);
  return holidays;
}

// Build a combined set for current year + next 3 years
function buildHolidaySet() {
  const currentYear = new Date().getFullYear();
  const all = new Set();
  for (let y = currentYear; y <= currentYear + 3; y++) {
    getCanadianHolidays(y).forEach(d => all.add(d));
  }
  return all;
}

export const CANADIAN_HOLIDAYS = buildHolidaySet();

/**
 * Returns true if the date should be blocked:
 * - Saturday (day 6)
 * - Sunday (day 0)
 * - Canadian statutory holiday
 */
export function isBlockedDate(dateStr) {
  if (!dateStr) return false;
  const d = new Date(dateStr + 'T12:00:00');
  const day = d.getDay();
  if (day === 0 || day === 6) return true;
  return CANADIAN_HOLIDAYS.has(dateStr);
}

/**
 * Returns a descriptive reason why a date is blocked, or null if it's valid.
 */
export function getBlockedReason(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr + 'T12:00:00');
  const day = d.getDay();
  if (day === 0) return 'Sunday — no work scheduled';
  if (day === 6) return 'Saturday — no work scheduled';
  if (CANADIAN_HOLIDAYS.has(dateStr)) return 'Canadian statutory holiday — no work scheduled';
  return null;
}