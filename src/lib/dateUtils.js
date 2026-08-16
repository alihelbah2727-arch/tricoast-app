import { format, parse, isValid } from 'date-fns';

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