// New UI: the figures behind the dashboard's insights and the Metrics page, worked out
// in one place so both show the same numbers.
import { format, subMonths, startOfMonth } from 'date-fns';

// A job's amount (before tax) and the day it was sold: one rule for the dashboard, Metrics and
// the Sales overview, so the three always agree. The sale day is sold_date, else the customer's
// signature date (New UI, 2026-12-14: before, a sale with no sold_date fell back to the day the
// quote was written), else the quote date or when it was created.
export const jobRevenue = (q) => q.subtotal || q.total || 0;
/** A date with no time ("2026-12-01") is that day here: read as UTC it is the evening before in
 * Canada, which moved a sale on the 1st into the month before. */
export const dayOf = (v) => {
  if (!v) return null;
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(v);
  return isNaN(d.getTime()) ? null : d;
};
export const jobDate = (q) => dayOf(q.sold_date || q.customer_signature_date || q.quote_date || q.created_date);

/** Revenue and sold jobs for each of the last `count` months, oldest first. */
export function monthlyRevenue(soldQuotes = [], count = 6, locale) {
  const months = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i--) {
    const d = startOfMonth(subMonths(now, i));
    months.push({ key: format(d, 'yyyy-MM'), label: format(d, 'MMM', { locale }), revenue: 0, jobs: 0 });
  }
  const byKey = Object.fromEntries(months.map((m) => [m.key, m]));
  soldQuotes.forEach((q) => {
    const d = jobDate(q);
    const m = d && byKey[format(d, 'yyyy-MM')];
    if (m) { m.revenue += jobRevenue(q); m.jobs += 1; }
  });
  months.forEach((m) => { m.average = m.jobs ? m.revenue / m.jobs : 0; });
  const totalRevenue = months.reduce((s, m) => s + m.revenue, 0);
  const totalJobs = months.reduce((s, m) => s + m.jobs, 0);
  const current = months[months.length - 1];
  const previous = months[months.length - 2] || null;
  // change of this month against last month, in percent (null when last month was zero)
  const change = previous && previous.revenue > 0 ? Math.round(((current.revenue - previous.revenue) / previous.revenue) * 100) : null;
  return { months, totalRevenue, totalJobs, current, previous, change };
}

export const LEAD_STATUSES = [
  { key: 'New', color: '#d95c2b' },
  { key: 'In Progress', color: 'var(--x-navy, #17243a)' },
  { key: 'On Hold', color: '#c9a24a' },
  { key: 'Pending', color: '#8a8f99' },
];

/** Active leads counted by status. */
export function leadStatusCounts(leads = []) {
  const counts = Object.fromEntries(LEAD_STATUSES.map((s) => [s.key, 0]));
  leads.forEach((l) => { if (l.status in counts) counts[l.status] += 1; });
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  return { counts, total };
}

/** Revenue and job count grouped by one field of the sold job, biggest first. */
export function revenueBy(soldQuotes = [], field, { top = 8, empty = 'Not set' } = {}) {
  const map = new Map();
  soldQuotes.forEach((q) => {
    const name = String(q[field] || '').trim() || empty;
    const row = map.get(name) || { name, revenue: 0, jobs: 0 };
    row.revenue += jobRevenue(q); row.jobs += 1;
    map.set(name, row);
  });
  const rows = [...map.values()].sort((a, b) => b.revenue - a.revenue);
  if (rows.length <= top) return rows;
  const rest = rows.slice(top).reduce((a, r) => ({ name: 'Other', revenue: a.revenue + r.revenue, jobs: a.jobs + r.jobs }), { name: 'Other', revenue: 0, jobs: 0 });
  return [...rows.slice(0, top), rest];
}

/** $1.2M / $340k / $950: short money for small spaces. */
export function shortMoney(v) {
  const n = Number(v) || 0;
  if (Math.abs(n) >= 1e6) return `$${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M`;
  if (Math.abs(n) >= 1e3) return `$${Math.round(n / 1e3)}k`;
  return `$${Math.round(n)}`;
}

/** Leads that came in during each of the last `count` months, oldest first. */
export function monthlyLeads(leads = [], count = 6, locale) {
  const months = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i--) {
    const d = startOfMonth(subMonths(now, i));
    months.push({ key: format(d, 'yyyy-MM'), label: format(d, 'MMM', { locale }), leads: 0 });
  }
  const byKey = Object.fromEntries(months.map((m) => [m.key, m]));
  leads.forEach((l) => {
    const d = new Date(l.created_date || 0);
    const m = !isNaN(d.getTime()) && byKey[format(d, 'yyyy-MM')];
    if (m) m.leads += 1;
  });
  return { months, total: months.reduce((a, m) => a + m.leads, 0), current: months[months.length - 1], previous: months[months.length - 2] || null };
}
