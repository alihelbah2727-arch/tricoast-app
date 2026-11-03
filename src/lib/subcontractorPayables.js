import { format } from 'date-fns';

export const STATUS_COLORS = {
  Paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Pending: 'bg-amber-50 text-amber-700 border-amber-200',
  Overdue: 'bg-rose-50 text-rose-700 border-rose-200',
};

export const TRADE_COLORS = {
  Carpentry: 'bg-amber-50 text-amber-700',
  Countertops: 'bg-stone-50 text-stone-700',
  Electrical: 'bg-yellow-50 text-yellow-700',
  Glass: 'bg-cyan-50 text-cyan-700',
  HVAC: 'bg-emerald-50 text-emerald-700',
  Labour: 'bg-slate-50 text-slate-700',
  Multiple: 'bg-purple-50 text-purple-700',
  Painting: 'bg-rose-50 text-rose-700',
  Plumbing: 'bg-blue-50 text-blue-700',
  Remediation: 'bg-orange-50 text-orange-700',
  Tile: 'bg-teal-50 text-teal-700',
};

export function safeFormatDate(raw) {
  if (!raw) return '—';
  try {
    const d = new Date(typeof raw === 'string' && !raw.includes('T') ? raw + 'T12:00:00' : raw);
    if (isNaN(d.getTime())) return String(raw);
    return format(d, 'MMM d, yyyy');
  } catch {
    return String(raw);
  }
}