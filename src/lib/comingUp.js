// New UI: what is coming up, for the dashboard's "Coming up" card and its week pop-up.
// Four kinds of event, read from records the dashboard already has (no extra reads):
// site visits, job starts, trade starts and deliveries. Payments, POs, meetings and
// rescheduling stay on the Master Calendar.
import { format, addDays } from 'date-fns';

// same colours as the Master Calendar uses for these kinds
export const EVENT_KINDS = [
  { id: 'site_visit', label: 'Site visit', color: '#3b82f6' },
  { id: 'job_start', label: 'Job start', color: '#10b981' },
  { id: 'trade_start', label: 'Trade start', color: '#14b8a6' },
  { id: 'delivery', label: 'Delivery', color: '#06b6d4' },
];
export const kindOf = (id) => EVENT_KINDS.find((k) => k.id === id) || EVENT_KINDS[0];

const dayOf = (v) => (v ? String(v).slice(0, 10) : '');
const okDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d);
const timeOf = (start, end) => { const s = String(start || '').trim(), e = String(end || '').trim(); return s ? (e ? `${s} – ${e}` : s) : ''; };

/** Every dated event of the sold jobs and leads given, soonest first. */
export function buildEvents(soldQuotes = [], leads = []) {
  const list = [];
  const add = (date, kind, o) => { const d = dayOf(date); if (okDay(d)) list.push({ date: d, kind, time: '', detail: '', rep: '', region: '', ...o }); };
  soldQuotes.forEach((q) => {
    const base = { title: q.customer_name || q.quote_number || 'Job', rep: q.sales_rep_name || '', region: q.region || '', to: `/quote/${q.id}` };
    add(q.job_start_date, 'job_start', { ...base, detail: q.renovation_type || '' });
    add(q.site_visit_date, 'site_visit', { ...base, detail: q.renovation_type || '' });
    add(q.customer_delivery_date, 'delivery', { ...base, detail: 'Materials delivery' });
    if (q.trade_start_dates && typeof q.trade_start_dates === 'object') {
      Object.entries(q.trade_start_dates).forEach(([trade, v]) => {
        const tentative = v && typeof v === 'object' && v.type === 'tentative';
        if (!tentative) add(typeof v === 'string' ? v : v?.date, 'trade_start', { ...base, detail: trade });
      });
    }
  });
  leads.forEach((l) => {
    add(l.site_visit_date, 'site_visit', { title: l.customer_name || 'Lead', detail: l.renovation_type || l.lead_type || 'Lead', time: timeOf(l.site_visit_start_time, l.site_visit_end_time), rep: l.assigned_to_name || '', region: l.region || '', to: `/leads?leadId=${l.id}` });
  });
  return list.sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99')));
}

/** Seven days from `start` (a Date), each with its events. */
export function weekOf(events, start = new Date()) {
  return Array.from({ length: 7 }, (_, i) => {
    const d = addDays(start, i);
    const key = format(d, 'yyyy-MM-dd');
    return { key, date: d, events: events.filter((e) => e.date === key) };
  });
}
