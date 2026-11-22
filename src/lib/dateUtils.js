import { format, parse, parseISO, isValid } from 'date-fns';

/**
 * Parse a server timestamp (e.g. created_date / updated_date) into a UTC-correct Date.
 * Base44 returns these as naive ISO strings WITHOUT a "Z" suffix (e.g. "2026-08-06T17:59:37.879000"),
 * so browsers misinterpret the UTC hours as local hours — causing logs to appear hours ahead/behind.
 * This marks naive strings as UTC so the resulting Date represents the real instant.
 */
export function parseServerTimestamp(value) {
  if (!value) return null;
  if (value instanceof Date) return isValid(value) ? value : null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  // Already carries explicit tz info (Z, +HH:MM, or -HH:MM)
  if (/[zZ]$/.test(trimmed) || /[+\-]\d{2}:?\d{2}$/.test(trimmed)) {
    return new Date(trimmed);
  }
  // Naive ISO — treat as UTC per Base44 storage convention
  const d = new Date(trimmed + 'Z');
  return isValid(d) ? d : null;
}

/**
 * Format a date to YYYY-MM-DD ISO string for inputs and storage.
 * Ensures consistent date handling across the app.
 */
export function formatDateISO(dateInput) {
  if (!dateInput) return '';
  
  const date = typeof dateInput === 'string' 
    ? new Date(dateInput + 'T00:00:00')
    : new Date(dateInput);
  
  if (!isValid(date)) return '';
  
  return format(date, 'yyyy-MM-dd');
}

/**
 * Format a date for display (e.g., "Jan 15, 2026").
 * Used in UI, reports, and user-facing text.
 */
export function formatDateDisplay(dateInput) {
  if (!dateInput) return '—';
  
  const date = typeof dateInput === 'string' 
    ? new Date(dateInput + 'T00:00:00')
    : new Date(dateInput);
  
  if (!isValid(date)) return '—';
  
  return format(date, 'MMM d, yyyy');
}

/**
 * Format a date with time for logs/activity (e.g., "Jan 15, 2026 at 2:30 PM").
 */
export function formatDateWithTime(dateInput) {
  if (!dateInput) return '—';
  
  const date = typeof dateInput === 'string'
    ? new Date(dateInput)
    : new Date(dateInput);
  
  if (!isValid(date)) return '—';
  
  return format(date, 'MMM d, yyyy \'at\' h:mm a');
}

/**
 * Parse a date string in YYYY-MM-DD format back to a Date object.
 */
export function parseDateISO(dateString) {
  if (!dateString) return null;
  
  const date = parse(dateString, 'yyyy-MM-dd', new Date());
  return isValid(date) ? date : null;
}

/**
 * Parse a calendar date the way a person reads it.
 *
 * `new Date('2026-11-30')` is parsed as UTC midnight, so anywhere west of UTC
 * (e.g. America/Toronto) it formats as the previous day — a job scheduled for
 * the 30th showing on the 29th. Date-only values (YYYY-MM-DD, or the
 * `{ date, type }` / `{ date, confirmed }` wrappers used by trade schedules)
 * are therefore parsed as LOCAL midnight. Full timestamps keep their real
 * instant, so this is a safe drop-in wherever a date is displayed.
 */
export function parseLocalDate(value) {
  if (!value) return null;
  if (value instanceof Date) return isValid(value) ? value : null;
  if (typeof value === 'object') return parseLocalDate(value.date || value.confirmed || null);
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const d = parseISO(trimmed);
    return isValid(d) ? d : null;
  }
  const d = new Date(trimmed);
  return isValid(d) ? d : null;
}

/**
 * Format any calendar date for display without the UTC off-by-one day.
 */
export function formatLocalDate(value, pattern = 'MMM d, yyyy') {
  const d = parseLocalDate(value);
  return d ? format(d, pattern) : '—';
}