import { format, parse, isValid } from 'date-fns';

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