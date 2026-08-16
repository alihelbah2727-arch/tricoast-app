import { format, parse, isValid } from 'date-fns';

/**
 * Canonical timezone for all display formatting across Tri Coast OS.
 * America/New_York = US Eastern Time (EST/EDT, auto-adjusts for DST).
 * The Base44 backend stores every timestamp in UTC; we convert to ET for display
 * so every user sees the same hours regardless of their browser's local zone.
 */
export const DISPLAY_TIMEZONE = 'America/New_York';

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
  // date-only strings are calendar dates with no time component — return as-is
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput)) {
    return dateInput;
  }
  // datetime values: project to the ET calendar day (stable regardless of browser zone)
  const date = parseServerTimestamp(dateInput) ?? new Date(dateInput);
  if (!isValid(date)) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: DISPLAY_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * Format a date for display (e.g., "Jan 15, 2026").
 * Used in UI, reports, and user-facing text. Renders in ET.
 */
export function formatDateDisplay(dateInput) {
  if (!dateInput) return '—';
  // date-only strings: anchor at noon UTC so the ET calendar day is always correct
  const date =
    typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput)
      ? new Date(dateInput + 'T12:00:00Z')
      : (parseServerTimestamp(dateInput) ?? new Date(dateInput));
  if (!isValid(date)) return '—';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: DISPLAY_TIMEZONE,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

/**
 * Format a date with time for logs/activity (e.g., "Jan 15, 2026 at 2:30 PM").
 * Parses the server's UTC timestamp correctly and renders the time in ET.
 */
export function formatDateWithTime(dateInput) {
  if (!dateInput) return '—';
  const date =
    typeof dateInput === 'string'
      ? parseServerTimestamp(dateInput) ?? new Date(dateInput)
      : new Date(dateInput);
  if (!isValid(date)) return '—';
  const datePart = new Intl.DateTimeFormat('en-US', {
    timeZone: DISPLAY_TIMEZONE,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
  const timePart = new Intl.DateTimeFormat('en-US', {
    timeZone: DISPLAY_TIMEZONE,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
  return `${datePart} at ${timePart}`;
}

/**
 * Parse a date string in YYYY-MM-DD format back to a Date object.
 */
export function parseDateISO(dateString) {
  if (!dateString) return null;
  
  const date = parse(dateString, 'yyyy-MM-dd', new Date());
  return isValid(date) ? date : null;
}