// Occurrence maths for recurring virtual meetings. Kept in step with the form's
// preview at src/lib/meetingRecurrence.js — a series is capped at MAX_OCCURRENCES
// so one save can never create an unbounded run of meetings.

export const MAX_OCCURRENCES = 20;

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const pad = (n: number) => String(n).padStart(2, '0');

function parseIso(iso: string): Date {
  const [y, m, d] = String(iso).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function toIso(dt: Date): string {
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

// The nth occurrence after the first, keeping the first meeting's day-of-month for
// monthly series (clamped to the last day of shorter months).
function nthDate(first: Date, frequency: string, n: number): Date {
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

export type OccurrencePlan = { dates: string[]; error?: string; truncated?: boolean };

export function buildOccurrenceDates({ startDate, frequency = 'weekly', interval = 1, until }: {
  startDate: string;
  frequency?: string;
  interval?: number;
  until: string;
}): OccurrencePlan {
  if (!ISO_RE.test(String(startDate || ''))) {
    return { dates: [], error: 'A valid first meeting date is required' };
  }
  if (!ISO_RE.test(String(until || ''))) {
    return { dates: [], error: 'An end date is required for a recurring meeting' };
  }
  const step = Math.max(1, Math.min(12, Math.round(Number(interval) || 1)));
  const freq = ['daily', 'weekly', 'monthly'].includes(frequency) ? frequency : 'weekly';
  const first = parseIso(startDate);
  const end = parseIso(until);
  if (end.getTime() < first.getTime()) {
    return { dates: [], error: 'The end date must be on or after the first meeting' };
  }

  const dates: string[] = [];
  for (let i = 0; dates.length < MAX_OCCURRENCES; i += 1) {
    const dt = nthDate(first, freq, i * step);
    if (dt.getTime() > end.getTime()) break;
    dates.push(toIso(dt));
  }
  if (!dates.length) return { dates: [], error: 'No meeting falls inside that range' };
  return { dates, truncated: dates.length === MAX_OCCURRENCES };
}

export function formatSeriesEnd(iso: string): string {
  if (!ISO_RE.test(String(iso || ''))) return '';
  return parseIso(iso).toLocaleDateString('en-CA', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  });
}

export function describeRecurrence({ frequency = 'weekly', interval = 1, until }: {
  frequency?: string;
  interval?: number;
  until?: string;
}): string {
  const n = Math.max(1, Math.round(Number(interval) || 1));
  const units: Record<string, string[]> = {
    daily: ['day', 'days'],
    weekly: ['week', 'weeks'],
    monthly: ['month', 'months'],
  };
  const [one, many] = units[frequency] || units.weekly;
  const base = n === 1 ? `Every ${one}` : `Every ${n} ${many}`;
  const end = formatSeriesEnd(String(until || ''));
  return end ? `${base} until ${end}` : base;
}