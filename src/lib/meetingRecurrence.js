// Occurrence maths for recurring virtual meetings. This mirrors the backend rule
// in base44/shared/meetingRecurrence.ts so the form can preview exactly the dates
// the server will create.
export const MAX_OCCURRENCES = 20;

const pad = (n) => String(n).padStart(2, '0');
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

const parseIso = (iso) => {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

const toIso = (dt) => `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;

const daysInMonth = (year, monthIndex) => new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();

// The nth occurrence after the first, keeping the first meeting's day-of-month for
// monthly series (clamped to the last day of shorter months).
function nthDate(first, frequency, n) {
  if (frequency === 'monthly') {
    const totalMonths = first.getUTCMonth() + n;
    const year = first.getUTCFullYear() + Math.floor(totalMonths / 12);
    const month = ((totalMonths % 12) + 12) % 12;
    const day = Math.min(first.getUTCDate(), daysInMonth(year, month));
    return new Date(Date.UTC(year, month, day));
  }
  const days = frequency === 'daily' ? n : n * 7;
  return new Date(first.getTime() + days * 86400000);
}

/**
 * Every date the series covers, from the first meeting through the end date.
 * Returns { dates, error, truncated }.
 */
export function buildOccurrenceDates({ startDate, frequency = 'weekly', interval = 1, until }) {
  if (!ISO_RE.test(String(startDate || ''))) {
    return { dates: [], error: 'Pick a date for the first meeting' };
  }
  if (!ISO_RE.test(String(until || ''))) {
    return { dates: [], error: 'Pick an end date for the series' };
  }
  const step = Math.max(1, Math.min(12, Math.round(Number(interval) || 1)));
  const freq = ['daily', 'weekly', 'monthly'].includes(frequency) ? frequency : 'weekly';
  const first = parseIso(startDate);
  const end = parseIso(until);
  if (end.getTime() < first.getTime()) {
    return { dates: [], error: 'The end date must be on or after the first meeting' };
  }

  const dates = [];
  for (let i = 0; dates.length < MAX_OCCURRENCES; i += 1) {
    const dt = nthDate(first, freq, i * step);
    if (dt.getTime() > end.getTime()) break;
    dates.push(toIso(dt));
  }
  if (!dates.length) {
    return { dates: [], error: 'No meeting falls inside that range' };
  }
  return { dates, truncated: dates.length === MAX_OCCURRENCES };
}

const UNIT = {
  daily: ['day', 'days'],
  weekly: ['week', 'weeks'],
  monthly: ['month', 'months'],
};

export function formatSeriesEnd(iso) {
  if (!ISO_RE.test(String(iso || ''))) return '';
  const d = parseIso(iso);
  return d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

/** "Every 2 weeks until Mar 10, 2027" */
export function describeRecurrence({ frequency = 'weekly', interval = 1, until }) {
  const n = Math.max(1, Math.round(Number(interval) || 1));
  const [one, many] = UNIT[frequency] || UNIT.weekly;
  const base = n === 1 ? `Every ${one}` : `Every ${n} ${many}`;
  const end = formatSeriesEnd(until);
  return end ? `${base} until ${end}` : base;
}