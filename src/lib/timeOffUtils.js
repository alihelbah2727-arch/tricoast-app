import { format, parseISO, isWithinInterval, isBefore, isAfter } from 'date-fns';

/**
 * Returns the status of a leave record relative to today.
 * - Scheduled: start_date is in the future
 * - Active: today falls within [start_date, end_date]
 * - Completed: end_date is in the past
 */
export function getLeaveStatus(startStr, endStr, today = new Date()) {
  if (!startStr || !endStr) return 'Scheduled';
  const start = parseISO(startStr);
  const end = parseISO(endStr);
  // end_date is inclusive → compare against end of that day
  const endOfDay = new Date(end);
  endOfDay.setHours(23, 59, 59, 999);

  if (isBefore(today, start)) return 'Scheduled';
  if (isAfter(today, endOfDay)) return 'Completed';
  return 'Active';
}

/**
 * Is this leave record currently active (employee is out today)?
 */
export function isActiveLeave(record, today = new Date()) {
  if (record.status === 'Cancelled') return false;
  if (record.status === 'Completed') return false;
  return getLeaveStatus(record.start_date, record.end_date, today) === 'Active';
}

/**
 * Is this leave upcoming (scheduled for the future)?
 */
export function isUpcomingLeave(record, today = new Date()) {
  if (record.status === 'Cancelled') return false;
  return getLeaveStatus(record.start_date, record.end_date, today) === 'Scheduled';
}

/**
 * Format a date range for display, e.g. "Sep 10 – Sep 17"
 */
export function formatDateRange(startStr, endStr) {
  if (!startStr || !endStr) return '';
  const start = parseISO(startStr);
  const end = parseISO(endStr);
  if (startStr === endStr) return format(start, 'MMM d, yyyy');
  const sameYear = start.getFullYear() === end.getFullYear();
  const sameMonth = start.getMonth() === end.getMonth();
  if (sameMonth && sameYear) return `${format(start, 'MMM d')} – ${format(end, 'd, yyyy')}`;
  return `${format(start, 'MMM d, yyyy')} – ${format(end, 'MMM d, yyyy')}`;
}

/**
 * Compute the number of calendar days in a leave range (inclusive).
 */
export function getLeaveDays(startStr, endStr) {
  if (!startStr || !endStr) return 0;
  const start = parseISO(startStr);
  const end = parseISO(endStr);
  const diff = Math.round((end - start) / (1000 * 60 * 60 * 24)) + 1;
  return Math.max(1, diff);
}

export const LEAVE_TYPE_ICONS = {
  'Vacation': '🌴',
  'PTO': '🏖️',
  'Sick Leave': '🤒',
  'Personal Leave': '👤',
  'Bereavement': '🕊️',
  'Unpaid Leave': '⏸️',
  'Maternity/Paternity': '👶',
  'Other': '📅',
};

export const LEAVE_TYPE_COLORS = {
  'Vacation': 'bg-blue-50 text-blue-700 border-blue-200',
  'PTO': 'bg-teal-50 text-teal-700 border-teal-200',
  'Sick Leave': 'bg-red-50 text-red-700 border-red-200',
  'Personal Leave': 'bg-purple-50 text-purple-700 border-purple-200',
  'Bereavement': 'bg-slate-100 text-slate-700 border-slate-300',
  'Unpaid Leave': 'bg-amber-50 text-amber-700 border-amber-200',
  'Maternity/Paternity': 'bg-pink-50 text-pink-700 border-pink-200',
  'Other': 'bg-muted text-muted-foreground border-border',
};

export const LEAVE_STATUS_COLORS = {
  'Scheduled': 'bg-blue-50 text-blue-700',
  'Active': 'bg-amber-50 text-amber-700',
  'Completed': 'bg-emerald-50 text-emerald-700',
  'Cancelled': 'bg-muted text-muted-foreground line-through',
};