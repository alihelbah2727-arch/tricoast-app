import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatCurrency } from '@/lib/quoteUtils';
import CalendarMultiFilter from '@/components/calendar/CalendarMultiFilter';
import {
  ChevronLeft, ChevronRight, CalendarDays, Clock, Truck, CreditCard,
  HardHat, FileText, PhoneCall, AlertCircle, RefreshCw, Search, X, Users, Plus,
  Package, CalendarClock, Filter, GitBranch, Trash2, Ban, CalendarRange, Video, MoreHorizontal
} from 'lucide-react';
import QuickAddDialog from '@/components/calendar/QuickAddDialog';
import MeetingDetailsDialog from '@/components/calendar/MeetingDetailsDialog';
import LeadDetailDialog from '@/components/leads/LeadDetailDialog';
import AvailabilityBlockDialog from '@/components/calendar/AvailabilityBlockDialog';
import DayHoursBar from '@/components/calendar/DayHoursBar';
import DayTimeline from '@/components/calendar/DayTimeline';
import GanttChart from '@/components/scheduling/GanttChart';
import JobMap from '@/components/scheduling/JobMap';
import {
  startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval,
  format, isSameDay, isSameMonth, isToday, addMonths, subMonths,
  addWeeks, subWeeks, addDays, subDays
} from 'date-fns';
import { formatLocalDate } from '@/lib/dateUtils';
import { getTradeStyle } from '@/lib/tradeColors';
import {
  loadDayHours, saveDayHours, defaultDayHours, hhmmToMinutes, PRESET_WINDOW_MINUTES,
} from '@/lib/dayHours';

const ALLOWED_ROLES = ['admin', 'sales_manager', 'finance', 'scheduling', 'po_orderer', 'project_manager', 'data_admin', 'contractor', 'subcontractor', 'contract_admin', 'user'];

const EVENT_TYPES = {
  site_visit:        { label: 'Site Visit',        dot: 'bg-blue-500',    chip: 'bg-blue-50 text-blue-700',    icon: Clock },
  job_start:         { label: 'Job Start',         dot: 'bg-emerald-500',  chip: 'bg-emerald-50 text-emerald-700', icon: HardHat },
  trade_start:       { label: 'Trade Start',        dot: 'bg-teal-500',     chip: 'bg-teal-50 text-teal-700',     icon: HardHat },
  payment_due:       { label: 'Payment Due',        dot: 'bg-violet-500',   chip: 'bg-violet-50 text-violet-700', icon: CreditCard },
  payment_reprocess: { label: 'Payment Re-process',dot: 'bg-amber-500',    chip: 'bg-amber-50 text-amber-700',   icon: RefreshCw },
  material_eta:      { label: 'Material ETA',       dot: 'bg-orange-500',   chip: 'bg-orange-50 text-orange-700', icon: Truck },
  po_sent:           { label: 'PO Sent',           dot: 'bg-slate-500',    chip: 'bg-slate-100 text-slate-700',  icon: FileText },
  follow_up:         { label: 'Follow-up',         dot: 'bg-indigo-500',   chip: 'bg-indigo-50 text-indigo-700', icon: PhoneCall },
  delivery_date:     { label: 'Delivery Date',     dot: 'bg-cyan-500',     chip: 'bg-cyan-50 text-cyan-700',     icon: Package },
  tentative_date:    { label: 'Tentative Date',    dot: 'bg-fuchsia-500',  chip: 'bg-fuchsia-50 text-fuchsia-700', icon: CalendarClock },
  ai_block:          { label: 'AI Block',          dot: 'bg-slate-700',    chip: 'bg-slate-100 text-slate-700 border border-slate-300', icon: Ban },
  gantt_task:        { label: 'Gantt Task',        dot: 'bg-lime-500',     chip: 'bg-lime-50 text-lime-700',     icon: CalendarRange },
  meeting:           { label: 'Virtual Meeting',    dot: 'bg-sky-500',      chip: 'bg-sky-50 text-sky-700',       icon: Video },
};

// Trade entries (a trade start and its tentative counterpart) take the trade's
// own colour — the one its bar uses on the Gantt chart — instead of the generic
// type colour, so a trade is recognisable the same way on both views.
function eventStyle(ev) {
  const base = EVENT_TYPES[ev.type] || EVENT_TYPES.job_start;
  // A plain calendar event uses the meeting event type but has no video link.
  if (ev.type === 'meeting' && ev.meta?.isEvent) {
    return { ...base, label: 'Event', dot: 'bg-violet-500', chip: 'bg-violet-50 text-violet-700', icon: CalendarDays };
  }
  const trade = getTradeStyle(ev?.meta?.trade);
  if (trade && (ev.type === 'trade_start' || ev.type === 'tentative_date')) {
    return { ...base, dot: trade.dot, chip: trade.chip };
  }
  return base;
}

// The only event-type filters consultants (role 'user') need on this calendar.
const CONSULTANT_TYPES = ['site_visit', 'job_start', 'ai_block', 'follow_up', 'meeting'];

// Event types that can be dragged on the calendar grid to reschedule
const DRAGGABLE_TYPES = new Set(['job_start', 'trade_start', 'material_eta', 'site_visit', 'follow_up', 'delivery_date', 'tentative_date', 'meeting']);

// Event types that open the related record when clicked, instead of navigating away.
const CLICK_OPENS_RECORD = new Set(['site_visit', 'ai_block', 'meeting']);

function asDate(v) {
  if (!v || typeof v !== 'string') return null;
  const s = v.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

const TIME_WINDOW_LABELS = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
  all_day: 'All Day',
  custom: 'Custom',
};

// Build a short time/time-window label for a Lead site visit.
function siteVisitTimeLabel(l) {
  const start = (l.site_visit_start_time || '').trim();
  const end = (l.site_visit_end_time || '').trim();
  const win = l.site_visit_time_window;
  // Custom window with explicit start/end times takes priority
  if (start && end) return `${start}–${end}`;
  if (start) return start;
  if (end) return end;
  if (win && TIME_WINDOW_LABELS[win]) return TIME_WINDOW_LABELS[win];
  return '';
}

// Best-effort parse of free-text projected_duration (e.g. "5 days", "1-2 weeks", "3w") into days.
function parseDurationDays(v) {
  if (!v || typeof v !== 'string') return 0;
  const s = v.toLowerCase();
  let weeks = 0, days = 0;
  const wm = s.match(/(\d+(?:\.\d+)?)\s*(?:[-–]|to)\s*(\d+(?:\.\d+)?)\s*(?:w|wk|week)s?\b/);
  if (wm) weeks = Math.max(parseFloat(wm[1]), parseFloat(wm[2]));
  else { const m = s.match(/(\d+(?:\.\d+)?)\s*(?:w|wk|week)s?\b/); if (m) weeks = parseFloat(m[1]); }
  const dm = s.match(/(\d+(?:\.\d+)?)\s*(?:[-–]|to)\s*(\d+(?:\.\d+)?)\s*(?:d|day)s?\b/);
  if (dm) days = Math.max(parseFloat(dm[1]), parseFloat(dm[2]));
  else { const m = s.match(/(\d+(?:\.\d+)?)\s*(?:d|day)s?\b/); if (m) days = parseFloat(m[1]); }
  let total = Math.round(weeks * 7 + days);
  if (!total && /\bmonth/.test(s)) total = 30;
  return total;
}

export default function MasterCalendar() {
  const { user } = useAuth();
  const [month, setMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [enabledTypes, setEnabledTypes] = useState(() => user?.role === 'user' ? CONSULTANT_TYPES : Object.keys(EVENT_TYPES));
  const [role, setRole] = useState(null);
  const [viewMode, setViewMode] = useState('month');
  // Per-weekday visible hours for the day view (persisted per browser).
  const [dayHours, setDayHours] = useState(() => loadDayHours());
  // New UI: the filter panel and the event-type panel are closed until asked for
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [typesOpen, setTypesOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [matchesOpen, setMatchesOpen] = useState(false);
  // Multi-select filters: an empty array means "all" for that filter.
  const [repFilter, setRepFilter] = useState([]);
  const [regionFilter, setRegionFilter] = useState([]);
  const [renoFilter, setRenoFilter] = useState([]);
  const [pmFilter, setPmFilter] = useState([]);
  const [subFilter, setSubFilter] = useState([]);
  const [statusFilter, setStatusFilter] = useState([]);
  const [customerFilter, setCustomerFilter] = useState([]);
  const [lateOnly, setLateOnly] = useState(false);
  const [overlapOnly, setOverlapOnly] = useState(false);
  const [topTab, setTopTab] = useState('calendar');

  useEffect(() => {
    setRole(user?.role || null);
  }, [user]);

  // When the role resolves to consultant, constrain the enabled event types to
  // the consultant subset so non-relevant events never render even if the
  // initial state was computed before the role was known.
  useEffect(() => {
    if (user?.role === 'user') {
      setEnabledTypes(prev => prev.filter(t => CONSULTANT_TYPES.includes(t)));
    }
  }, [user?.role]);

  const allowedTypes = role === 'user' ? CONSULTANT_TYPES : Object.keys(EVENT_TYPES);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['masterCalendarEvents'],
    queryFn: async () => {
      const [leads, recentQuotes, soldActive, soldPaid, reports, materials, activities, blocks, tasks, meetings] = await Promise.all([
        base44.entities.Lead.list('-created_date', 500),
        base44.entities.Quote.list('-created_date', 500),
        base44.entities.Quote.filter({ status: 'Sold' }, '-sold_date', 1000),
        base44.entities.Quote.filter({ status: 'Sold Paid in Full' }, '-sold_date', 1000),
        base44.entities.QuoteReport.list('-created_date', 500),
        base44.entities.MaterialLineItem.list('-created_date', 2000),
        base44.entities.LeadActivity.filter({ type: 'follow_up' }, 'follow_up_date', 500),
        base44.entities.CallingAvailabilityBlock.list('-created_date', 500).catch(() => []),
        base44.entities.ScheduleTask.list('-start_date', 2000).catch(() => []),
        base44.entities.CalendarMeeting.list('-meeting_date', 300).catch(() => []),
      ]);
      // Sold jobs are often scheduled long after they're created, so merge all sold quotes in
      // alongside the 500 newest — otherwise their trade/job dates never reach the calendar.
      const seen = new Set();
      const quotes = [];
      [...soldActive, ...soldPaid, ...recentQuotes].forEach(q => {
        if (!seen.has(q.id)) { seen.add(q.id); quotes.push(q); }
      });
      // Consultants (role 'user') already receive only their own leads/quotes via RLS,
      // but QuoteReport and MaterialLineItem are open-read — scope them to the
      // consultant's own quotes so the calendar shows only their records.
      let scopedReports = reports;
      let scopedMaterials = materials;
      let scopedTasks = tasks || [];
      if (role === 'user') {
        const qids = new Set(quotes.map(q => q.id));
        scopedReports = reports.filter(r => qids.has(r.quote_id));
        scopedMaterials = materials.filter(m => qids.has(m.quote_id));
        scopedTasks = (tasks || []).filter(t => qids.has(t.quote_id));
      }
      // Accepted / declined / awaiting-response answers per virtual meeting.
      const meetingIds = (meetings || []).map(m => m.id).filter(Boolean);
      let rsvpCounts = {};
      if (meetingIds.length) {
        const res = await base44.functions.invoke('getMeetingRsvpCounts', { meeting_ids: meetingIds }).catch(() => null);
        rsvpCounts = res?.data?.counts || {};
      }
      return { leads, quotes, reports: scopedReports, materials: scopedMaterials, activities, blocks: blocks || [], tasks: scopedTasks, meetings: meetings || [], rsvpCounts };
    },
    enabled: !!role && ALLOWED_ROLES.includes(role),
  });

  const quoteMap = useMemo(() => (data ? Object.fromEntries(data.quotes.map(q => [q.id, q])) : {}), [data]);
  const leadMap = useMemo(() => (data ? Object.fromEntries(data.leads.map(l => [l.id, l])) : {}), [data]);
  const blockMap = useMemo(() => (data ? Object.fromEntries((data.blocks || []).map(b => [b.id, b])) : {}), [data]);
  const meetingMap = useMemo(() => (data ? Object.fromEntries((data.meetings || []).map(m => [m.id, m])) : {}), [data]);

  const events = useMemo(() => {
    if (!data) return [];
    const evs = [];
    const push = (dateStr, type, title, subtitle, link, meta, ctx) => {
      const d = asDate(dateStr);
      if (!d) return;
      evs.push({ date: d, type, title, subtitle, link, meta, filter: ctx || {} });
    };

    data.leads.forEach(l => {
      const svTime = siteVisitTimeLabel(l);
      const svSub = [svTime, l.renovation_type, l.assigned_to_name && `Rep: ${l.assigned_to_name}`].filter(Boolean).join(' · ');
      push(l.site_visit_date, 'site_visit', `Site Visit — ${l.customer_name || 'Lead'}`, svSub, '/leads',
        { kind: 'lead', id: l.id, field: 'site_visit_date' },
        { customer: l.customer_name || '', rep: l.assigned_to_name || '', region: l.region || '', reno: l.renovation_type || '' });
    });
    data.quotes.forEach(q => {
      const ctxQ = { customer: q.customer_name || q.quote_number || '', rep: q.sales_rep_name || '', region: q.region || '', reno: q.renovation_type || '', pm: q.project_manager_name || '', status: q.status || '' };
      // New UI: a consultant sees job starts for their sold jobs only (owner, 2026-12-13).
      if (!(role === 'user' && !['Sold', 'Sold Paid in Full'].includes(q.status))) push(q.job_start_date, 'job_start', `Job Start — ${q.customer_name || q.quote_number}`, q.renovation_type, `/quote/${q.id}`, { kind: 'quote', id: q.id, field: 'job_start_date' }, ctxQ);
      push(q.customer_delivery_date, 'delivery_date', `Delivery Date — ${q.customer_name || q.quote_number}`, q.renovation_type, `/quote/${q.id}`, { kind: 'quote', id: q.id, field: 'customer_delivery_date' }, ctxQ);
      if (q.trade_start_dates && typeof q.trade_start_dates === 'object') {
        Object.entries(q.trade_start_dates).forEach(([trade, dt]) => {
          const td = typeof dt === 'object' ? (dt?.date ?? null) : dt;
          const isTentative = typeof dt === 'object' ? (dt?.type === 'tentative') : true;
          const ctxTrade = { ...ctxQ, sub: q.trade_contractors?.[trade] || '' };
          if (isTentative) {
            push(td, 'tentative_date', `Tentative Start — ${q.customer_name || q.quote_number} — ${trade}`, q.quote_number, `/quote/${q.id}`, { kind: 'quote', id: q.id, field: 'trade_start_dates', trade }, ctxTrade);
          } else {
            push(td, 'trade_start', `${q.customer_name || q.quote_number} — ${trade} Start`, q.quote_number, `/quote/${q.id}`, { kind: 'quote', id: q.id, field: 'trade_start_dates', trade }, ctxTrade);
          }
        });
      }
    });
    data.reports.forEach(r => {
      const q = quoteMap[r.quote_id];
      const cust = q?.customer_name || r.quote_number;
      const link = q ? `/quote/${q.id}` : null;
      const ctxR = { customer: cust || '', rep: q?.sales_rep_name || '', region: q?.region || '', reno: q?.renovation_type || '', pm: q?.project_manager_name || '', status: q?.status || '' };
      push(r.payment_1_date, 'payment_due', `Payment 1 Due — ${cust}`, r.quote_number, link, { kind: 'report', id: r.id, field: 'payment_1_date' }, ctxR);
      push(r.payment_2_date, 'payment_due', `Payment 2 Due — ${cust}`, r.quote_number, link, { kind: 'report', id: r.id, field: 'payment_2_date' }, ctxR);
      push(r.payment_3_date, 'payment_due', `Payment 3 Due — ${cust}`, r.quote_number, link, { kind: 'report', id: r.id, field: 'payment_3_date' }, ctxR);
      push(r.payment_1_reprocess_date, 'payment_reprocess', `Payment 1 Re-process — ${cust}`, r.quote_number, link, { kind: 'report', id: r.id, field: 'payment_1_reprocess_date' }, ctxR);
      push(r.payment_2_reprocess_date, 'payment_reprocess', `Payment 2 Re-process — ${cust}`, r.quote_number, link, { kind: 'report', id: r.id, field: 'payment_2_reprocess_date' }, ctxR);
      push(r.payment_3_reprocess_date, 'payment_reprocess', `Payment 3 Re-process — ${cust}`, r.quote_number, link, { kind: 'report', id: r.id, field: 'payment_3_reprocess_date' }, ctxR);
    });
    data.materials.forEach(m => {
      const q = m.quote_id ? quoteMap[m.quote_id] : null;
      const ctxM = { customer: q?.customer_name || '', rep: q?.sales_rep_name || '', region: q?.region || '', reno: q?.renovation_type || '', pm: q?.project_manager_name || '', status: q?.status || '' };
      const etaD = asDate(m.eta);
      const jobD = q?.job_start_date ? asDate(q.job_start_date) : null;
      const late = !!(etaD && jobD && etaD > jobD);
      push(m.eta, 'material_eta', `Material ETA — ${m.material || m.vendor_name || 'Material'}`, m.vendor_name, null, { kind: 'material', id: m.id, field: 'eta', late }, ctxM);
    });
    // Aggregate PO Sent events: one entry per day per customer, listing what was sent
    // (instead of one row per material line item sent the same day).
    const poGroups = {};
    data.materials.forEach(m => {
      if (!m.po_sent_date) return;
      const d = asDate(m.po_sent_date);
      if (!d) return;
      const q = m.quote_id ? quoteMap[m.quote_id] : null;
      const cust = q?.customer_name || m.customer_name || m.vendor_name || 'Material';
      const ctx = { customer: cust, rep: q?.sales_rep_name || '', region: q?.region || '', reno: q?.renovation_type || '', pm: q?.project_manager_name || '', status: q?.status || '' };
      const key = `${d}|${cust}`;
      const g = poGroups[key] ||= { date: d, customer: cust, ctx, qid: m.quote_id, items: [] };
      g.items.push(m.material || m.sku || m.vendor_name || 'Item');
    });
    Object.values(poGroups).forEach(g => {
      const count = g.items.length;
      const preview = g.items.slice(0, 3).join(', ');
      const more = count > 3 ? ` +${count - 3} more` : '';
      push(g.date, 'po_sent', `PO Sent — ${g.customer} (${count})`, `${preview}${more}`, g.qid ? `/quote/${g.qid}` : '/material-orders', null, g.ctx);
    });
    data.activities.forEach(a => {
      const l = leadMap[a.lead_id];
      // New UI: a consultant sees follow-ups on their own leads or set by them, not everyone's.
      if (role === 'user' && !l && a.actor_email !== user?.email) return;
      if (role === 'user' && l && l.assigned_to_email && l.assigned_to_email !== user?.email && a.actor_email !== user?.email) return;
      const ctxA = { customer: l?.customer_name || '', rep: l?.assigned_to_name || '', region: l?.region || '', reno: l?.renovation_type || '' };
      push(a.follow_up_date, 'follow_up', `Follow-up — ${l?.customer_name || 'Lead'}`, a.notes || '', '/leads', { kind: 'activity', id: a.id, field: 'follow_up_date' }, ctxA);
    });
    // Personal AI-calling availability blocks — render on every day they cover
    // (capped at 14 days so a long block can't flood the grid).
    (data.blocks || []).forEach(b => {
      const sd = String(b.start_at || '').slice(0, 10);
      const ed = String(b.end_at || '').slice(0, 10);
      if (!sd || !ed) return;
      const st = String(b.start_at || '').slice(11, 16);
      const en = String(b.end_at || '').slice(11, 16);
      const label = b.title || 'AI Calling blocked';
      let cur = new Date(sd + 'T00:00:00');
      const endD = new Date(ed + 'T00:00:00');
      let n = 0;
      while (cur <= endD && n < 14) {
        const ds = format(cur, 'yyyy-MM-dd');
        const isStart = ds === sd, isEnd = ds === ed;
        const sub = (isStart && isEnd) ? `${st}–${en}` : (isStart ? `from ${st}` : isEnd ? `until ${en}` : 'all day');
        push(ds, 'ai_block', `🚫 ${label}`, sub, null, { kind: 'block', id: b.id }, { rep: b.rep_name || '' });
        cur.setDate(cur.getDate() + 1);
        n++;
      }
    });
    // Gantt-scheduled template tasks — one event on the task's start date so it
    // appears in the list & day-agenda views; the grid renders the full date
    // range as a span (see taskSpans below), so a single chip here is enough.
    (data.tasks || []).forEach(t => {
      const startD = asDate(t.start_date);
      if (!startD) return;
      const endD = asDate(t.end_date) || startD;
      const q = t.quote_id ? quoteMap[t.quote_id] : null;
      const cust = q?.customer_name || q?.quote_number || 'Task';
      const range = startD !== endD
        ? `${format(new Date(startD + 'T00:00:00'), 'MMM d')} – ${format(new Date(endD + 'T00:00:00'), 'MMM d, yyyy')}`
        : format(new Date(startD + 'T00:00:00'), 'MMM d, yyyy');
      const subParts = [range, t.trade, t.assigned_contractor_name, t.is_milestone ? 'Milestone' : null].filter(Boolean);
      const ctxT = { customer: q?.customer_name || '', rep: q?.sales_rep_name || '', region: q?.region || '', reno: q?.renovation_type || '', pm: q?.project_manager_name || '', status: q?.status || '', sub: t.assigned_contractor_name || t.trade || '' };
      push(t.start_date, 'gantt_task', `${t.name || t.trade || 'Task'} — ${cust}`, subParts.join(' · '), q ? `/quote/${q.id}` : null, { kind: 'task', id: t.id, field: 'start_date', trade: t.trade }, ctxT);
    });
    // Meetings and events created from the event form: a virtual meeting carries
    // its video link, a plain event has none.
    (data.meetings || []).forEach(m => {
      const range = [m.start_time, m.end_time].filter(Boolean).join(' – ');
      const invites = (m.invitee_emails || []).length;
      const rsvp = data.rsvpCounts?.[m.id] || null;
      const sub = [
        range,
        m.organizer_name && `Organizer: ${m.organizer_name}`,
        invites ? `${invites} invitee${invites !== 1 ? 's' : ''}` : null,
        rsvp?.total ? `${rsvp.accepted} accepted · ${rsvp.declined} declined · ${rsvp.awaiting} awaiting` : null,
      ].filter(Boolean).join(' · ');
      const isEvent = m.event_type === 'Event';
      push(m.meeting_date, 'meeting', `${isEvent ? 'Event' : 'Virtual Meeting'} — ${m.title}`, sub, null, { kind: 'meeting', id: m.id, field: 'meeting_date', rsvp, isEvent }, {});
    });
    return evs;
  }, [data, quoteMap, leadMap, role, user?.email]);

  // All filters except the "overlapping trade starts" toggle — used as the
  // base for computing overlap days so the conflict detection respects the
  // user's rep/region/reno/etc. selections.
  const baseFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter(e => {
      if (!enabledTypes.includes(e.type)) return false;
      if (repFilter.length && !repFilter.includes(e.filter?.rep || '')) return false;
      if (regionFilter.length && !regionFilter.includes(e.filter?.region || '')) return false;
      if (renoFilter.length && !renoFilter.includes(e.filter?.reno || '')) return false;
      if (pmFilter.length && !pmFilter.includes(e.filter?.pm || '')) return false;
      if (subFilter.length && !subFilter.includes(e.filter?.sub || '')) return false;
      if (statusFilter.length && !statusFilter.includes(e.filter?.status || '')) return false;
      if (customerFilter.length && !customerFilter.includes(e.filter?.customer || '')) return false;
      if (lateOnly && !(e.type === 'material_eta' && e.meta?.late)) return false;
      if (q) {
        const hay = `${e.title} ${e.subtitle || ''} ${e.filter?.customer || ''} ${e.filter?.rep || ''} ${e.filter?.reno || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [events, enabledTypes, search, repFilter, regionFilter, renoFilter, pmFilter, subFilter, statusFilter, customerFilter, lateOnly]);

  // Dates where two or more different jobs have a trade_start on the same day.
  const overlapDates = useMemo(() => {
    const map = {};
    baseFiltered.forEach(e => {
      if (e.type !== 'trade_start' || !e.meta?.id) return;
      (map[e.date] ||= new Set()).add(e.meta.id);
    });
    return new Set(Object.entries(map).filter(([, s]) => s.size >= 2).map(([d]) => d));
  }, [baseFiltered]);

  const filteredEvents = useMemo(() => {
    if (!overlapOnly) return baseFiltered;
    return baseFiltered.filter(e => overlapDates.has(e.date));
  }, [baseFiltered, overlapOnly, overlapDates]);

  const byDate = useMemo(() => {
    const map = {};
    filteredEvents.forEach(e => { (map[e.date] ||= []).push(e); });
    return map;
  }, [filteredEvents]);

  const days = useMemo(() => {
    if (viewMode === 'week') return eachDayOfInterval({ start: startOfWeek(selectedDate, { weekStartsOn: 0 }), end: endOfWeek(selectedDate, { weekStartsOn: 0 }) });
    if (viewMode === 'day') return [selectedDate];
    return eachDayOfInterval({ start: startOfWeek(startOfMonth(month), { weekStartsOn: 0 }), end: endOfWeek(endOfMonth(month), { weekStartsOn: 0 }) });
  }, [viewMode, month, selectedDate]);

  const selectedDateStr = format(selectedDate, 'yyyy-MM-dd');
  const selectedEvents = byDate[selectedDateStr] || [];

  const [rescheduling, setRescheduling] = useState(null);
  const [deleting, setDeleting] = useState(null);
  // New UI: the selected-day panel
  const [panelOpen, setPanelOpen] = useState(true);   // hidden = the month takes the full width
  const [openKinds, setOpenKinds] = useState([]);     // which groups are unfolded
  const [rowMenu, setRowMenu] = useState(null);       // which row's "…" menu is open
  const [addOpen, setAddOpen] = useState(false);
  // the selected day's events grouped by kind, biggest group first
  const dayGroups = useMemo(() => {
    const map = new Map();
    selectedEvents.forEach((e) => { const cfg = eventStyle(e); if (!map.has(cfg.label)) map.set(cfg.label, { label: cfg.label, cfg, events: [] }); map.get(cfg.label).events.push(e); });
    return [...map.values()].sort((x, y) => y.events.length - x.events.length);
  }, [selectedEvents]);
  const reportAmount = (id, field) => { const r = (data?.reports || []).find((x) => x.id === id); return r ? Number(r[field.replace('_date', '_amount')]) || 0 : 0; };
  const [quickAdd, setQuickAdd] = useState({ open: false, date: null });
  const [blockDialog, setBlockDialog] = useState({ open: false, block: null, defaultDate: null });
  const [leadDialog, setLeadDialog] = useState({ open: false, lead: null });
  const [meetingDialog, setMeetingDialog] = useState({ open: false, meeting: null });
  const draggedEventRef = useRef(null);

  const openBlockFor = (event) => {
    const b = event?.meta?.id ? blockMap[event.meta.id] : null;
    setBlockDialog({ open: true, block: b || null, defaultDate: event?.date || null });
  };

  // Site-visit and AI-block entries are lead-facing: clicking one opens that
  // lead's details card in place so the user keeps their calendar position. An
  // availability block that references a lead opens the same card; a plain block
  // (no lead link) keeps its block editor.
  const openLeadCard = (event) => {
    const meta = event?.meta || {};
    if (meta.kind === 'meeting') {
      const m = meta.id ? meetingMap[meta.id] : null;
      if (m) setMeetingDialog({ open: true, meeting: m });
      return;
    }
    if (meta.kind === 'block') {
      const b = meta.id ? blockMap[meta.id] : null;
      const linkedLead = b?.lead_id ? leadMap[b.lead_id] : null;
      if (!linkedLead) { openBlockFor(event); return; }
      setLeadDialog({ open: true, lead: linkedLead });
      return;
    }
    const l = meta.id ? leadMap[meta.id] : null;
    if (l) setLeadDialog({ open: true, lead: l });
  };

  const reschedule = async (event, newDateStr) => {
    const meta = event.meta || {};
    if (!meta.kind || !meta.id) return;
    if (event.date === newDateStr) return;
    setRescheduling(event.title);
    try {
      if (meta.kind === 'quote') {
        if (meta.field === 'trade_start_dates') {
          const q = quoteMap[meta.id] || await base44.entities.Quote.get(meta.id);
          const existing = q?.trade_start_dates || {};
          const entry = existing[meta.trade];
          const type = typeof entry === 'object' ? (entry?.type || 'tentative') : 'tentative';
          await base44.entities.Quote.update(meta.id, { trade_start_dates: { ...existing, [meta.trade]: { date: newDateStr, type } } });
        } else {
          await base44.entities.Quote.update(meta.id, { [meta.field]: newDateStr });
        }
      } else if (meta.kind === 'material') {
        await base44.entities.MaterialLineItem.update(meta.id, { [meta.field]: newDateStr });
      } else if (meta.kind === 'lead') {
        await base44.entities.Lead.update(meta.id, { [meta.field]: newDateStr });
      } else if (meta.kind === 'activity') {
        await base44.entities.LeadActivity.update(meta.id, { [meta.field]: newDateStr });
      } else if (meta.kind === 'report') {
        await base44.entities.QuoteReport.update(meta.id, { [meta.field]: newDateStr });
      } else if (meta.kind === 'meeting') {
        const meeting = meetingMap[meta.id] || await base44.entities.CalendarMeeting.get(meta.id);
        const previousDate = meeting?.meeting_date || event.date;
        await base44.entities.CalendarMeeting.update(meta.id, { meeting_date: newDateStr });
        if ((meeting?.invitee_emails || []).length) {
          try {
            const res = await base44.functions.invoke('notifyMeetingRescheduled', {
              meeting_id: meta.id,
              previous_date: previousDate,
            });
            const sent = res?.data?.sent ?? 0;
            const failed = res?.data?.failed ?? 0;
            if (failed > 0) {
              toast.warning(`Meeting moved — ${sent} invitee${sent === 1 ? '' : 's'} notified, ${failed} failed`);
            } else if (sent > 0) {
              toast.success(`${sent} invitee${sent === 1 ? '' : 's'} notified of the new date`);
            }
          } catch (err) {
            console.error('meeting reschedule notify error', err);
            toast.warning('Meeting moved, but the invitees could not be emailed');
          }
        }
      }
      toast.success(`Rescheduled to ${formatLocalDate(newDateStr)}`);
      await refetch();
    } catch (e) {
      console.error('reschedule error', e);
      toast.error('Failed to reschedule — please try again');
    } finally {
      setRescheduling(null);
    }
  };

  const deleteEvent = async (event) => {
    const meta = event.meta || {};
    if (!meta.kind || !meta.id) return;
    const isActivity = meta.kind === 'activity';
    const isBlock = meta.kind === 'block';
    const isMeeting = meta.kind === 'meeting';
    let cancelNotice = null;
    const label = EVENT_TYPES[event.type]?.label || 'event';
    const msg = isActivity
      ? `Delete this follow-up? This permanently removes the activity record.`
      : isBlock
      ? `Delete this blocked time? AI calling will be able to schedule into it again.`
      : isMeeting
      ? `Delete this meeting? The meeting, its video link and its invitation record are removed, and everyone invited is emailed a cancellation.`
      : `Remove this ${label} from the calendar? The underlying record is kept — only its date is cleared.`;
    if (!window.confirm(msg)) return;
    setDeleting(event.title);
    try {
      if (meta.kind === 'quote') {
        if (meta.field === 'trade_start_dates') {
          const q = quoteMap[meta.id] || await base44.entities.Quote.get(meta.id);
          const existing = q?.trade_start_dates || {};
          const next = { ...existing };
          delete next[meta.trade];
          await base44.entities.Quote.update(meta.id, { trade_start_dates: next });
        } else {
          await base44.entities.Quote.update(meta.id, { [meta.field]: null });
        }
      } else if (meta.kind === 'material') {
        await base44.entities.MaterialLineItem.update(meta.id, { [meta.field]: null });
      } else if (meta.kind === 'lead') {
        await base44.entities.Lead.update(meta.id, { [meta.field]: null });
      } else if (meta.kind === 'activity') {
        await base44.entities.LeadActivity.delete(meta.id);
      } else if (meta.kind === 'report') {
        await base44.entities.QuoteReport.update(meta.id, { [meta.field]: null });
      } else if (meta.kind === 'block') {
        await base44.entities.CallingAvailabilityBlock.delete(meta.id);
      } else if (meta.kind === 'meeting') {
        // Notify invitees before the record goes away — the invitee list lives on it.
        const meeting = meetingMap[meta.id] || await base44.entities.CalendarMeeting.get(meta.id).catch(() => null);
        if ((meeting?.invitee_emails || []).length) {
          try {
            const res = await base44.functions.invoke('notifyMeetingCancelled', { meeting_id: meta.id });
            cancelNotice = { sent: res?.data?.sent ?? 0, failed: res?.data?.failed ?? 0 };
          } catch (err) {
            console.error('meeting cancellation notify error', err);
            cancelNotice = { error: true };
          }
        }
        await base44.entities.CalendarMeeting.delete(meta.id);
      }
      toast.success(isActivity ? 'Follow-up deleted' : isBlock ? 'Blocked time removed' : isMeeting ? 'Meeting deleted' : `${label} removed from calendar`);
      if (isMeeting && cancelNotice) {
        if (cancelNotice.error) {
          toast.warning('Meeting deleted, but the invitees could not be emailed');
        } else if (cancelNotice.failed > 0) {
          toast.warning(`Cancellation sent to ${cancelNotice.sent} invitee${cancelNotice.sent === 1 ? '' : 's'}, ${cancelNotice.failed} failed`);
        } else if (cancelNotice.sent > 0) {
          toast.success(`${cancelNotice.sent} invitee${cancelNotice.sent === 1 ? '' : 's'} notified the meeting was cancelled`);
        }
      }
      await refetch();
    } catch (e) {
      console.error('delete event error', e);
      toast.error('Failed to remove event — please try again');
    } finally {
      setDeleting(null);
    }
  };

  const handleDragStart = (e, event) => {
    draggedEventRef.current = event;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', event.title); } catch (_) {}
    }
  };
  const handleDragOver = (e) => {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  };
  const handleDrop = (e, day) => {
    e.preventDefault();
    const evt = draggedEventRef.current;
    draggedEventRef.current = null;
    if (!evt) return;
    reschedule(evt, format(day, 'yyyy-MM-dd'));
  };

  const reps = useMemo(() => [...new Set(events.map(e => e.filter?.rep).filter(Boolean))].sort(), [events]);
  const regions = useMemo(() => [...new Set(events.map(e => e.filter?.region).filter(Boolean))].sort(), [events]);
  const renos = useMemo(() => [...new Set(events.map(e => e.filter?.reno).filter(Boolean))].sort(), [events]);
  const pms = useMemo(() => [...new Set(events.map(e => e.filter?.pm).filter(Boolean))].sort(), [events]);
  const subs = useMemo(() => [...new Set(events.map(e => e.filter?.sub).filter(Boolean))].sort(), [events]);
  const statuses = useMemo(() => [...new Set(events.map(e => e.filter?.status).filter(Boolean))].sort(), [events]);
  const customers = useMemo(() => [...new Set(events.map(e => e.filter?.customer).filter(Boolean))].sort(), [events]);

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return [...filteredEvents].sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title)).slice(0, 12);
  }, [search, filteredEvents]);

  const jumpTo = (ev) => {
    const d = new Date(ev.date + 'T00:00:00');
    setSelectedDate(d);
    setMonth(d);
    setMatchesOpen(false);
  };

  const navPrev = () => {
    if (viewMode === 'week') { const d = subWeeks(selectedDate, 1); setSelectedDate(d); setMonth(d); }
    else if (viewMode === 'day') { const d = subDays(selectedDate, 1); setSelectedDate(d); setMonth(d); }
    else setMonth(subMonths(month, 1));
  };
  const navNext = () => {
    if (viewMode === 'week') { const d = addWeeks(selectedDate, 1); setSelectedDate(d); setMonth(d); }
    else if (viewMode === 'day') { const d = addDays(selectedDate, 1); setSelectedDate(d); setMonth(d); }
    else setMonth(addMonths(month, 1));
  };
  const navLabel = useMemo(() => {
    if (viewMode === 'week') {
      const s = startOfWeek(selectedDate, { weekStartsOn: 0 }); const e = endOfWeek(selectedDate, { weekStartsOn: 0 });
      return `${format(s, 'MMM d')} – ${format(e, 'MMM d, yyyy')}`;
    }
    if (viewMode === 'day') return format(selectedDate, 'EEEE, MMM d, yyyy');
    return format(month, 'MMMM yyyy');
  }, [viewMode, selectedDate, month]);

  const cellMin = viewMode === 'week' ? 'min-h-[150px]' : viewMode === 'day' ? 'min-h-[460px]' : 'min-h-[88px] sm:min-h-[100px]';
  const chipsMax = viewMode === 'month' ? 3 : 999;

  const listEvents = useMemo(() => {
    const anchor = format(startOfMonth(month), 'yyyy-MM-dd');
    return filteredEvents.filter(e => e.date >= anchor).sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  }, [filteredEvents, month]);
  const listByDate = useMemo(() => {
    const map = {};
    listEvents.forEach(e => { (map[e.date] ||= []).push(e); });
    return map;
  }, [listEvents]);

  // Map tab date scope — own anchor + range, independent of the calendar's viewMode/selectedDate.
  const [mapRange, setMapRange] = useState('month');
  const [mapAnchor, setMapAnchor] = useState(new Date());
  const mapNavLabel = useMemo(() => {
    if (mapRange === 'week') {
      const s = startOfWeek(mapAnchor, { weekStartsOn: 0 });
      const e = endOfWeek(mapAnchor, { weekStartsOn: 0 });
      return `${format(s, 'MMM d')} – ${format(e, 'MMM d, yyyy')}`;
    }
    if (mapRange === 'month') return format(mapAnchor, 'MMMM yyyy');
    return 'All upcoming';
  }, [mapRange, mapAnchor]);
  const mapEvents = useMemo(() => {
    if (topTab !== 'map' || mapRange === 'all') return filteredEvents;
    const start = mapRange === 'week' ? startOfWeek(mapAnchor, { weekStartsOn: 0 }) : startOfWeek(startOfMonth(mapAnchor), { weekStartsOn: 0 });
    const end = mapRange === 'week' ? endOfWeek(mapAnchor, { weekStartsOn: 0 }) : endOfWeek(endOfMonth(mapAnchor), { weekStartsOn: 0 });
    const s = format(start, 'yyyy-MM-dd');
    const e = format(end, 'yyyy-MM-dd');
    return filteredEvents.filter((ev) => ev.date >= s && ev.date <= e);
  }, [filteredEvents, topTab, mapRange, mapAnchor]);
  const mapNavPrev = () => setMapAnchor((d) => (mapRange === 'week' ? subWeeks(d, 1) : subMonths(d, 1)));
  const mapNavNext = () => setMapAnchor((d) => (mapRange === 'week' ? addWeeks(d, 1) : addMonths(d, 1)));

  // Per-day conflict & capacity metadata
  const dayMeta = useMemo(() => {
    const map = {};
    filteredEvents.forEach(e => {
      const m = (map[e.date] ||= { tradeQuotes: new Set(), lateMaterials: 0, repLoad: {}, conLoad: {}, jobCount: 0, tradeCount: 0 });
      if (e.type === 'trade_start') {
        m.tradeCount += 1;
        if (e.meta?.id) m.tradeQuotes.add(e.meta.id);
        if (e.filter?.rep) m.repLoad[e.filter.rep] = (m.repLoad[e.filter.rep] || 0) + 1;
        const q = e.meta?.id ? quoteMap[e.meta.id] : null;
        const con = q?.trade_contractors?.[e.meta.trade];
        if (con) m.conLoad[con] = (m.conLoad[con] || 0) + 1;
      } else if (e.type === 'job_start') {
        m.jobCount += 1;
        if (e.filter?.rep) m.repLoad[e.filter.rep] = (m.repLoad[e.filter.rep] || 0) + 1;
      } else if (e.type === 'material_eta') {
        if (e.meta?.late) m.lateMaterials += 1;
      }
    });
    return map;
  }, [filteredEvents, quoteMap]);

  const visibleConflicts = useMemo(() => {
    if (!days.length) return 0;
    return days.filter(d => {
      const dm = dayMeta[format(d, 'yyyy-MM-dd')];
      return dm && (dm.tradeQuotes.size >= 2 || dm.lateMaterials > 0);
    }).length;
  }, [days, dayMeta]);

  // Multi-day job spans (parsed from free-text projected_duration)
  const jobSpans = useMemo(() => {
    const spans = [];
    filteredEvents.forEach(e => {
      if (e.type !== 'job_start' || !e.meta?.id) return;
      const q = quoteMap[e.meta.id];
      const days = parseDurationDays(q?.projected_duration);
      if (!days || days < 2) return;
      const end = format(addDays(new Date(e.date + 'T00:00:00'), days - 1), 'yyyy-MM-dd');
      spans.push({ key: e.meta.id, start: e.date, end, days, title: e.title, subtitle: e.subtitle, link: e.link, meta: e.meta, filter: e.filter, type: e.type });
    });
    return spans;
  }, [filteredEvents, quoteMap]);
  const spannedQuoteIds = useMemo(() => new Set(jobSpans.map(s => s.key)), [jobSpans]);

  // Gantt task spans — render each scheduled task as a bar covering its
  // [start_date, end_date] range on the calendar grid, the same way multi-day
  // job starts render. One-day tasks render as a normal span on their start.
  const taskSpans = useMemo(() => {
    if (!data) return [];
    if (!enabledTypes.includes('gantt_task')) return [];
    const spans = [];
    data.tasks.forEach(t => {
      const start = asDate(t.start_date);
      if (!start) return;
      const end = asDate(t.end_date) || start;
      const days = Math.round((new Date(end + 'T00:00:00') - new Date(start + 'T00:00:00')) / 86400000) + 1;
      if (days < 1) return;
      const q = t.quote_id ? quoteMap[t.quote_id] : null;
      const cust = q?.customer_name || q?.quote_number || 'Task';
      const subParts = [q?.quote_number, t.trade, t.assigned_contractor_name, t.is_milestone ? 'Milestone' : null].filter(Boolean);
      const ctxT = { customer: q?.customer_name || '', rep: q?.sales_rep_name || '', region: q?.region || '', reno: q?.renovation_type || '', pm: q?.project_manager_name || '', status: q?.status || '', sub: t.assigned_contractor_name || t.trade || '' };
      spans.push({ key: t.id, start, end, days, title: `${t.name || t.trade || 'Task'} — ${cust}`, subtitle: subParts.join(' · '), link: q ? `/quote/${q.id}` : null, meta: { kind: 'task', id: t.id, field: 'start_date', trade: t.trade }, filter: ctxT, type: 'gantt_task' });
    });
    return spans;
  }, [data, quoteMap, enabledTypes]);
  const spannedTaskIds = useMemo(() => new Set(taskSpans.map(s => s.key)), [taskSpans]);

  // ── Day view: visible hours of the open weekday ────────────────────────────
  const dayWeekday = selectedDate.getDay();
  const dayHoursForDate = dayHours[dayWeekday] || defaultDayHours()[dayWeekday];
  const dayRangeStart = hhmmToMinutes(dayHoursForDate.start) ?? 8 * 60;
  const dayRangeEnd = hhmmToMinutes(dayHoursForDate.end) ?? 18 * 60;

  const updateDayHours = (next) => {
    setDayHours((prev) => {
      const merged = { ...prev, [dayWeekday]: next };
      saveDayHours(merged);
      return merged;
    });
  };

  // Multi-day job / task spans covering the open day.
  const daySpans = useMemo(
    () => [...jobSpans, ...taskSpans].filter((s) => selectedDateStr >= s.start && selectedDateStr <= s.end),
    [jobSpans, taskSpans, selectedDateStr],
  );

  // Day-view events — spanned jobs/tasks already render as one span chip.
  const dayViewEvents = useMemo(
    () => selectedEvents.filter((e) => !(
      (e.type === 'job_start' && spannedQuoteIds.has(e.meta?.id))
      || (e.type === 'gantt_task' && spannedTaskIds.has(e.meta?.id))
    )),
    [selectedEvents, spannedQuoteIds, spannedTaskIds],
  );

  // Time of day for a day-view event, when the record carries one.
  const dayEventTime = (ev) => {
    if (ev.type === 'meeting') {
      const m = meetingMap[ev.meta?.id];
      const s = hhmmToMinutes(m?.start_time);
      if (s == null) return null;
      return {
        startMin: s,
        endMin: hhmmToMinutes(m?.end_time),
        label: [m.start_time, m.end_time].filter(Boolean).join('–'),
      };
    }
    if (ev.type === 'site_visit') {
      const l = leadMap[ev.meta?.id];
      if (!l) return null;
      const s = hhmmToMinutes(l.site_visit_start_time);
      const e = hhmmToMinutes(l.site_visit_end_time);
      if (s == null && e == null) {
        const preset = PRESET_WINDOW_MINUTES[l.site_visit_time_window];
        return preset ? { startMin: preset.start, endMin: preset.end, label: preset.label } : null;
      }
      return { startMin: s ?? e, endMin: e, label: siteVisitTimeLabel(l) };
    }
    if (ev.type === 'ai_block') {
      const b = (data?.blocks || []).find((x) => x.id === ev.meta?.id);
      if (!b) return null;
      const startIso = String(b.start_at || '');
      const endIso = String(b.end_at || '');
      // A block spanning several days only has times on its first/last day.
      const s = startIso.slice(0, 10) === selectedDateStr ? hhmmToMinutes(startIso.slice(11, 16)) : null;
      const e = endIso.slice(0, 10) === selectedDateStr ? hhmmToMinutes(endIso.slice(11, 16)) : null;
      if (s == null) return null;
      return {
        startMin: s,
        endMin: e,
        label: [startIso.slice(11, 16), endIso.slice(11, 16)].filter(Boolean).join('–'),
      };
    }
    return null;
  };

  if (role && !ALLOWED_ROLES.includes(role)) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <AlertCircle className="w-10 h-10 text-amber-500 mb-3" />
        <h2 className="text-lg font-semibold">Access restricted</h2>
        <p className="text-sm text-muted-foreground max-w-sm">
          Your role doesn't have access to the shared calendar.
        </p>
      </div>
    );
  }

  const filterCount = [repFilter, regionFilter, renoFilter, pmFilter, subFilter, statusFilter, customerFilter].filter(f => f.length > 0).length + (lateOnly ? 1 : 0) + (overlapOnly ? 1 : 0);

  return (
    <div className="space-y-3">
      {/* New UI: one header row (title, top tabs, month arrows) instead of three stacked rows */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-xl font-bold flex items-center gap-2">
          <CalendarDays className="w-5 h-5 text-primary" /> Master Calendar
        </h1>
        <div className="inline-flex items-center rounded-md border border-border bg-card overflow-hidden text-xs">
          {['calendar', 'gantt', 'map'].map(t => (
            <button key={t} onClick={() => setTopTab(t)} className={`px-3 py-1.5 capitalize font-medium ${topTab === t ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted/50'}`}>{t === 'gantt' ? 'Gantt' : t === 'map' ? 'Map' : 'Calendar'}</button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => { const t = new Date(); setMonth(t); setSelectedDate(t); }}>Today</Button>
          <Button variant="outline" size="icon" className="h-8 w-8" onClick={navPrev}><ChevronLeft className="w-4 h-4" /></Button>
          <span className="text-sm font-semibold min-w-[150px] text-center">{navLabel}</span>
          <Button variant="outline" size="icon" className="h-8 w-8" onClick={navNext}><ChevronRight className="w-4 h-4" /></Button>
        </div>
      </div>

      {topTab === 'gantt' ? (
        isLoading ? (
          <Card className="p-4">
            <div className="flex justify-center py-20">
              <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
            </div>
          </Card>
        ) : (
          <Card className="p-4">
            <GanttChart quotes={data?.quotes || []} />
          </Card>
        )
      ) : (
      <>
      {/* Toolbar: views + search + filters */}
      <div className="flex flex-wrap items-center gap-2">
        {topTab === 'calendar' && (
        <div className="inline-flex items-center rounded-md border border-border bg-card overflow-hidden text-xs">
          {['month', 'week', 'day', 'list'].map(m => (
            <button key={m} onClick={() => setViewMode(m)} className={`px-3 py-1.5 capitalize font-medium ${viewMode === m ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted/50'}`}>{m}</button>
          ))}
        </div>
        )}

        <div className="relative">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
            <Input value={search} onChange={e => { setSearch(e.target.value); setMatchesOpen(true); }} onFocus={() => setMatchesOpen(true)} onBlur={() => setTimeout(() => setMatchesOpen(false), 150)} placeholder="Search customer / job…" className="pl-8 pr-8 h-9 w-full sm:w-[240px]" />
            {search && <button type="button" onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="w-3.5 h-3.5" /></button>}
          </div>
          {matchesOpen && search && (
            <div className="absolute z-30 mt-1 w-full sm:w-[320px] bg-popover border border-border rounded-md shadow-lg max-h-80 overflow-auto">
              {matches.length === 0 ? (
                <div className="px-3 py-2 text-sm text-muted-foreground">No matches.</div>
              ) : matches.map((ev, i) => {
                const cfg = eventStyle(ev);
                return (
                  <button key={i} type="button" onMouseDown={e => { e.preventDefault(); jumpTo(ev); }} className="w-full text-left px-2.5 py-2 flex items-center gap-2 hover:bg-muted/50 border-b border-border last:border-0">
                    <span className={`w-2 h-2 rounded-full ${cfg.dot} shrink-0`} />
                    <span className="text-xs text-muted-foreground w-[88px] shrink-0">{format(new Date(ev.date + 'T00:00:00'), 'MMM d, yy')}</span>
                    <span className="text-sm truncate">{ev.title}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* New UI: the filters and the event types sit behind two buttons, each showing how many are in use */}
        <Button variant={filtersOpen || filterCount > 0 ? 'default' : 'outline'} size="sm" onClick={() => setFiltersOpen(v => !v)} className="h-9 gap-1.5" aria-expanded={filtersOpen}>
          <Filter className="w-3.5 h-3.5" /> Filters{filterCount > 0 ? ` · ${filterCount}` : ''}
        </Button>
        <Button variant={typesOpen ? 'default' : 'outline'} size="sm" onClick={() => setTypesOpen(v => !v)} className="h-9 gap-1.5" aria-expanded={typesOpen}>
          <span className="flex -space-x-0.5">{allowedTypes.filter(k => enabledTypes.includes(k)).slice(0, 5).map(k => <span key={k} className={`w-2 h-2 rounded-full ring-1 ring-background ${EVENT_TYPES[k].dot}`} />)}</span>
          Event types · {allowedTypes.filter(k => enabledTypes.includes(k)).length} of {allowedTypes.length}
        </Button>

        {!panelOpen && (
          <Button variant="outline" size="sm" onClick={() => setPanelOpen(true)} className="h-9 gap-1.5" title="Show the list for the selected day">
            <CalendarDays className="w-3.5 h-3.5" /> {format(selectedDate, 'MMM d')} · {selectedEvents.length}
          </Button>
        )}

        {(() => {
          const filtersActive = repFilter.length > 0 || regionFilter.length > 0 || renoFilter.length > 0
            || pmFilter.length > 0 || subFilter.length > 0 || statusFilter.length > 0 || customerFilter.length > 0
            || lateOnly || overlapOnly || !!search
            || allowedTypes.some(t => !enabledTypes.includes(t));
          if (!filtersActive) return null;
          const clearAll = () => {
            setRepFilter([]);
            setRegionFilter([]);
            setRenoFilter([]);
            setPmFilter([]);
            setSubFilter([]);
            setStatusFilter([]);
            setCustomerFilter([]);
            setLateOnly(false);
            setOverlapOnly(false);
            setSearch('');
            setMatchesOpen(false);
            setEnabledTypes([]);
          };
          return (
            <Button
              variant="outline"
              size="sm"
              onClick={clearAll}
              className="h-9 gap-1.5"
              title="Unselect every filter and every event type"
            >
              <X className="w-3.5 h-3.5" /> Clear all
            </Button>
          );
        })()}
      </div>

      {filtersOpen && (
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card p-2.5">
        {role !== 'user' && (
        <CalendarMultiFilter label="All reps" options={reps} values={repFilter} onChange={setRepFilter} className="w-[150px]" />
        )}
        <CalendarMultiFilter label="All regions" options={regions} values={regionFilter} onChange={setRegionFilter} className="w-[150px]" />
        <CalendarMultiFilter label="All renovation types" options={renos} values={renoFilter} onChange={setRenoFilter} className="w-[170px]" />
        {role !== 'user' && (
        <CalendarMultiFilter label="All project managers" options={pms} values={pmFilter} onChange={setPmFilter} className="w-[170px]" />
        )}
        {role !== 'user' && (
        <CalendarMultiFilter label="All subcontractors" options={subs} values={subFilter} onChange={setSubFilter} className="w-[170px]" />
        )}
        <CalendarMultiFilter label="All job statuses" options={statuses} values={statusFilter} onChange={setStatusFilter} className="w-[150px]" />
        <CalendarMultiFilter label="All customers" options={customers} values={customerFilter} onChange={setCustomerFilter} className="w-[200px]" />
        {role !== 'user' && (
        <Button
          variant={lateOnly ? 'default' : 'outline'}
          size="sm"
          onClick={() => setLateOnly(v => !v)}
          className="h-9 gap-1.5"
          title="Show only material ETAs that land after their job start date"
        >
          <Filter className="w-3.5 h-3.5" /> Late materials only
        </Button>
        )}
        {role !== 'user' && (
        <Button
          variant={overlapOnly ? 'default' : 'outline'}
          size="sm"
          onClick={() => setOverlapOnly(v => !v)}
          className="h-9 gap-1.5"
          title={`Show only days where 2+ jobs have trades starting the same day${overlapDates.size ? ` (${overlapDates.size} day${overlapDates.size !== 1 ? 's' : ''} in view)` : ''}`}
        >
          <GitBranch className="w-3.5 h-3.5" /> Overlapping trade starts{overlapOnly && overlapDates.size > 0 ? ` · ${overlapDates.size}d` : ''}
        </Button>
        )}
      </div>
      )}

      {/* Legend / type filters */}
      {typesOpen && (
      <div className="flex flex-wrap gap-2 rounded-md border border-border bg-card p-2.5">
        {allowedTypes.map(key => {
          const cfg = EVENT_TYPES[key];
          const active = enabledTypes.includes(key);
          return (
            <button
              key={key}
              onClick={() => setEnabledTypes(prev => active ? prev.filter(k => k !== key) : [...prev, key])}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-all ${
                active ? cfg.chip + ' border-transparent' : 'bg-muted/40 text-muted-foreground border-border opacity-60'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${active ? cfg.dot : 'bg-muted-foreground/40'}`} />
              {cfg.label}
            </button>
          );
        })}
      </div>
      )}

      {visibleConflicts > 0 && (
        <div className="flex items-center gap-2 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span><b>{visibleConflicts}</b> day{visibleConflicts !== 1 ? 's' : ''} in this view with scheduling conflicts — overlapping trade starts or material ETAs after job start.</span>
        </div>
      )}

      {topTab === 'map' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-md border border-border bg-card overflow-hidden text-xs">
              {['week', 'month', 'all'].map(r => (
                <button key={r} onClick={() => setMapRange(r)} className={`px-3 py-1.5 capitalize font-medium ${mapRange === r ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted/50'}`}>{r === 'all' ? 'All upcoming' : r}</button>
              ))}
            </div>
            {mapRange !== 'all' && (
              <div className="flex items-center gap-1.5">
                <Button variant="outline" size="sm" onClick={() => setMapAnchor(new Date())}>Today</Button>
                <Button variant="outline" size="icon" onClick={mapNavPrev}><ChevronLeft className="w-4 h-4" /></Button>
                <span className="text-sm font-semibold min-w-[150px] text-center">{mapNavLabel}</span>
                <Button variant="outline" size="icon" onClick={mapNavNext}><ChevronRight className="w-4 h-4" /></Button>
              </div>
            )}
            <span className="text-xs text-muted-foreground ml-auto">{mapEvents.length} event{mapEvents.length !== 1 ? 's' : ''} in range</span>
          </div>
          <JobMap events={mapEvents} data={data} isLoading={isLoading} />
        </div>
      ) : viewMode === 'list' ? (
        <Card className="p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold">{format(month, 'MMMM yyyy')} — forward agenda</h3>
            <span className="text-xs text-muted-foreground">{listEvents.length} event{listEvents.length !== 1 ? 's' : ''}</span>
          </div>
          {isLoading ? (
            <div className="flex justify-center py-12"><div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
          ) : listEvents.length === 0 ? (
            <p className="text-sm text-muted-foreground py-8 text-center">No events in this range.</p>
          ) : (
            <div className="space-y-4 max-h-[72vh] overflow-y-auto pr-1">
              {Object.entries(listByDate).map(([date, evs]) => (
                <div key={date} onDragOver={handleDragOver} onDrop={(e) => handleDrop(e, new Date(date + 'T00:00:00'))}>
                  <div className="sticky top-0 z-10 bg-card py-1 mb-1 text-xs font-semibold text-muted-foreground border-b border-border flex items-center gap-2">
                    {format(new Date(date + 'T00:00:00'), 'EEE, MMM d, yyyy')}
                    {(() => { const dm = dayMeta[date]; if (!dm || (dm.tradeQuotes.size < 2 && dm.lateMaterials === 0)) return null; return <span className="text-[10px] px-1 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 inline-flex items-center gap-0.5"><AlertCircle className="w-2.5 h-2.5" />conflict</span>; })()}
                    {(() => { const dm = dayMeta[date]; if (!dm) return null; const repN = Object.keys(dm.repLoad).length; const conN = Object.keys(dm.conLoad).length; if (!repN && !conN) return null; return <span className="text-[10px] text-muted-foreground inline-flex items-center gap-1"><Users className="w-2.5 h-2.5" />{repN}{conN > 0 && <><HardHat className="w-2.5 h-2.5" />{conN}</>}</span>; })()}
                  </div>
                  <div className="space-y-2">
                    {evs.map((e, i) => {
                      const cfg = eventStyle(e);
                      const Icon = cfg.icon;
                      const canDrag = DRAGGABLE_TYPES.has(e.type) && !!e.meta;
                      const content = (
                        <div draggable={canDrag} onDragStart={canDrag ? (ev) => handleDragStart(ev, e) : undefined} className={`flex items-start gap-2.5 p-2.5 rounded-lg border border-border hover:bg-muted/30 transition-colors ${canDrag ? 'cursor-grab active:cursor-grabbing' : ''}`}>
                          <span className={`p-1.5 rounded-md ${cfg.chip} shrink-0`}><Icon className="w-3.5 h-3.5" /></span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium leading-snug">{e.title}</p>
                            {e.subtitle && <p className="text-xs text-muted-foreground truncate mt-0.5">{e.subtitle}</p>}
                          </div>
                          {e.meta?.kind && e.meta?.id && e.meta.kind !== 'task' && (
                            <button type="button" title="Remove from calendar" disabled={!!deleting} onClick={(ev) => { ev.preventDefault(); ev.stopPropagation(); deleteEvent(e); }} className="shrink-0 ml-1 text-muted-foreground/70 hover:text-destructive transition-colors p-1 rounded hover:bg-destructive/10 disabled:opacity-40">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                      return CLICK_OPENS_RECORD.has(e.type)
                        ? <button key={i} type="button" onClick={() => openLeadCard(e)} className="text-left w-full">{content}</button>
                        : e.link ? <Link key={i} to={e.link}>{content}</Link> : <div key={i}>{content}</div>;
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      ) : (
      <div className={`grid grid-cols-1 gap-4 ${panelOpen ? 'lg:grid-cols-3' : ''}`}>
        {/* Calendar grid */}
        <Card className={`p-4 ${panelOpen ? 'lg:col-span-2' : ''}`}>
          {isLoading ? (
            <div className="flex justify-center py-20">
              <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
            </div>
          ) : (
            <>
              {viewMode === 'day' && (
                <div onDragOver={handleDragOver} onDrop={(e) => handleDrop(e, selectedDate)}>
                  <DayHoursBar
                    weekdayLabel={format(selectedDate, 'EEEE')}
                    value={dayHoursForDate}
                    onChange={updateDayHours}
                    onReset={() => updateDayHours(defaultDayHours()[dayWeekday])}
                  />
                  <DayTimeline
                    events={dayViewEvents}
                    spans={daySpans}
                    startMin={dayRangeStart}
                    endMin={dayRangeEnd}
                    timeOf={dayEventTime}
                    styleOf={eventStyle}
                    isClickable={(ev) => CLICK_OPENS_RECORD.has(ev.type)}
                    onEventClick={openLeadCard}
                    isDraggable={(ev) => DRAGGABLE_TYPES.has(ev.type) && !!ev.meta}
                    onDragStart={(evt, e) => handleDragStart(e, evt)}
                  />
                </div>
              )}
              {viewMode !== 'day' && (
                <div className="grid grid-cols-7 mb-2">
                  {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d => (
                    <div key={d} className="text-center text-xs font-semibold text-muted-foreground py-1">{d}</div>
                  ))}
                </div>
              )}
              {viewMode !== 'day' && (
              <div className="grid grid-cols-7 gap-1">
                {days.map(day => {
                  const ds = format(day, 'yyyy-MM-dd');
                  const dayEvents = byDate[ds] || [];
                  const inMonth = isSameMonth(day, month);
                  const isSel = isSameDay(day, selectedDate);
                  const today = isToday(day);
                  return (
                    <div
                      key={ds}
                      onClick={() => { setSelectedDate(day); setPanelOpen(true); }}
                      onDragOver={handleDragOver}
                      onDrop={(e) => handleDrop(e, day)}
                      className={`group ${cellMin} p-1.5 rounded-md border text-left flex flex-col gap-1 transition-colors ${
                        isSel ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/30'
                      } ${!inMonth ? 'opacity-40' : ''}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-xs font-medium ${today ? 'bg-primary text-primary-foreground rounded-full w-5 h-5 flex items-center justify-center' : ''}`}>
                          {format(day, 'd')}
                        </span>
                        <div className="flex items-center gap-1">
                          {(() => {
                            const dm = dayMeta[ds];
                            if (!dm) return null;
                            const conflict = dm.tradeQuotes.size >= 2 || dm.lateMaterials > 0;
                            if (!conflict) return null;
                            const tip = [dm.tradeQuotes.size >= 2 ? `${dm.tradeQuotes.size} jobs with trades starting` : null, dm.lateMaterials > 0 ? `${dm.lateMaterials} material ETA after job start` : null].filter(Boolean).join(' · ');
                            const tag = [dm.tradeQuotes.size >= 2 ? 'T' : null, dm.lateMaterials > 0 ? 'M' : null].filter(Boolean).join('');
                            return <span title={tip} className="text-[9px] px-1 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 flex items-center gap-0.5"><AlertCircle className="w-2.5 h-2.5" />{tag}</span>;
                          })()}
                          <button
                            type="button"
                            title="Quick add on this day"
                            onClick={(ev) => { ev.stopPropagation(); setSelectedDate(day); setQuickAdd({ open: true, date: ds }); }}
                            className="opacity-0 group-hover:opacity-100 transition-opacity text-[12px] leading-none w-4 h-4 rounded flex items-center justify-center text-muted-foreground/80 hover:text-primary hover:bg-primary/10"
                          >
                            +
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-col gap-0.5 mt-0.5">
                        {(() => {
                          const cellSpans = [...jobSpans, ...taskSpans].filter(s => ds >= s.start && ds <= s.end);
                          const otherEvs = dayEvents.filter(e => !((e.type === 'job_start' && spannedQuoteIds.has(e.meta?.id)) || (e.type === 'gantt_task' && spannedTaskIds.has(e.meta?.id))));
                          const rows = [
                            ...cellSpans.map(sp => ({ kind: 'span', sp, isStart: sp.start === ds, isEnd: sp.end === ds })),
                            ...otherEvs.map(e => ({ kind: 'ev', e })),
                          ];
                          const total = rows.length;
                          return (
                            <>
                              {rows.slice(0, chipsMax).map((row, i) => {
                                if (row.kind === 'span') {
                                  const sp = row.sp;
                                  const cfg = EVENT_TYPES[sp.type] || EVENT_TYPES.job_start;
                                  const canDragSpan = DRAGGABLE_TYPES.has(sp.type);
                                  const radius = row.isStart && row.isEnd ? 'rounded' : row.isStart ? 'rounded-l' : row.isEnd ? 'rounded-r' : 'rounded-none';
                                  const ml = row.isStart ? '' : '-ml-1.5';
                                  const mr = row.isEnd ? '' : '-mr-1.5';
                                  const dragEv = { date: sp.start, type: sp.type, title: sp.title, subtitle: sp.subtitle, link: sp.link, meta: sp.meta, filter: sp.filter };
                                  return (
                                    <div
                                      key={'sp' + i}
                                      title={`${sp.title} · ${sp.days}-day ${sp.type === 'gantt_task' ? 'task' : 'job'}${canDragSpan ? ' — drag to reschedule' : ''}`}
                                      draggable={canDragSpan}
                                      onDragStart={canDragSpan ? (ev) => handleDragStart(ev, dragEv) : undefined}
                                      className={`flex items-center gap-1 text-[10px] leading-tight px-1 py-0.5 ${cfg.chip} ${radius} ${ml} ${mr} ${!row.isStart ? 'border-l-2 border-emerald-400/70' : ''} ${canDragSpan ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'} truncate`}
                                    >
                                      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot} shrink-0 ${row.isStart ? '' : 'invisible'}`} />
                                      <span className="truncate">{row.isStart ? `${sp.type === 'gantt_task' ? sp.title : sp.title.replace(/^[^—]+—\s*/, '')} · ${sp.days}d` : '↳'}</span>
                                    </div>
                                  );
                                }
                                const e = row.e;
                                const cfg = eventStyle(e);
                                const canDrag = DRAGGABLE_TYPES.has(e.type) && !!e.meta;
                                const isLate = e.type === 'material_eta' && e.meta?.late;
                                const opensRecord = CLICK_OPENS_RECORD.has(e.type);
                                return (
                                  <div
                                    key={'ev' + i}
                                    title={opensRecord ? `${e.title} — click for lead details` : canDrag ? `${e.title} — drag to reschedule` : e.title}
                                    draggable={canDrag}
                                    onDragStart={canDrag ? (ev) => handleDragStart(ev, e) : undefined}
                                    onClick={opensRecord ? (ev) => { ev.stopPropagation(); openLeadCard(e); } : undefined}
                                    className={`flex items-center gap-1 text-[10px] leading-tight px-1 py-0.5 rounded truncate ${cfg.chip} ${isLate ? 'ring-1 ring-red-400' : ''} ${canDrag ? 'cursor-grab active:cursor-grabbing hover:ring-1 hover:ring-primary/40' : 'cursor-default'} ${opensRecord ? 'cursor-pointer' : ''}`}
                                  >
                                    <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot} shrink-0`} />
                                    <span className="truncate">{e.title.replace(/^[^—]+—\s*/, '')}</span>
                                    {e.type === 'meeting' && e.meta?.rsvp?.total > 0 && (
                                      <span className="shrink-0 tabular-nums opacity-80" title={`${e.meta.rsvp.accepted} accepted · ${e.meta.rsvp.declined} declined · ${e.meta.rsvp.awaiting} awaiting`}>
                                        ✓{e.meta.rsvp.accepted} ✕{e.meta.rsvp.declined} ⋯{e.meta.rsvp.awaiting}
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                              {viewMode === 'month' && total > chipsMax && <span className="text-[10px] text-muted-foreground px-1">+{total - chipsMax} more</span>}
                            </>
                          );
                        })()}
                      </div>
                      {(() => {
                        const dm = dayMeta[ds];
                        if (!dm) return null;
                        const repN = Object.keys(dm.repLoad).length;
                        const conN = Object.keys(dm.conLoad).length;
                        if (!repN && !conN) return null;
                        return (
                          <div className="mt-auto pt-1 flex flex-wrap items-center gap-1.5 text-[9px] text-muted-foreground">
                            {repN > 0 && <span className="inline-flex items-center gap-0.5" title={`${repN} rep(s) with jobs/trades starting`}><Users className="w-2.5 h-2.5" />{repN}</span>}
                            {conN > 0 && <span className="inline-flex items-center gap-0.5" title={`${conN} contractor(s) with trade starts`}><HardHat className="w-2.5 h-2.5" />{conN}</span>}
                          </div>
                        );
                      })()}
                    </div>
                  );
                })}
              </div>
              )}
            </>
          )}
        </Card>

        {/* Day agenda. New UI: "Selected day", grouped by kind of event with a count per group. */}
        {panelOpen && (
        <Card className="p-4">
          <div className="flex items-start justify-between gap-2 mb-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wide text-primary">Selected day</p>
              <h3 className="text-base font-semibold leading-tight">{format(selectedDate, 'EEEE, MMM d, yyyy')}</h3>
              <p className="text-xs text-muted-foreground">{selectedEvents.length} event{selectedEvents.length !== 1 ? 's' : ''} · click another day in the calendar to change</p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {rescheduling && (
                <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                  <RefreshCw className="w-3 h-3 animate-spin" /> saving…
                </span>
              )}
              <div className="relative">
                <Button variant="outline" size="sm" onClick={() => setAddOpen(v => !v)} aria-expanded={addOpen}><Plus className="w-3.5 h-3.5" /> Add</Button>
                {addOpen && (
                  <div className="absolute right-0 z-20 mt-1 w-48 rounded-md border border-border bg-popover py-1 shadow-lg" onMouseLeave={() => setAddOpen(false)}>
                    <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-muted/60" onClick={() => { setAddOpen(false); setQuickAdd({ open: true, date: selectedDateStr }); }}><Plus className="w-3.5 h-3.5" /> Quick add</button>
                    <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-muted/60" onClick={() => { setAddOpen(false); setQuickAdd({ open: true, date: selectedDateStr, mode: 'meeting' }); }} title="Create a virtual meeting and email the invite"><Video className="w-3.5 h-3.5" /> New meeting</button>
                    <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-muted/60" onClick={() => { setAddOpen(false); setBlockDialog({ open: true, block: null, defaultDate: selectedDateStr }); }} title="Block a time range from AI calling routing"><Ban className="w-3.5 h-3.5" /> Block time</button>
                  </div>
                )}
              </div>
              <button type="button" onClick={() => setPanelOpen(false)} title="Hide this panel: the calendar takes the full width" className="rounded p-1.5 text-muted-foreground hover:bg-muted/60 hover:text-foreground"><X className="w-4 h-4" /></button>
            </div>
          </div>
          <div className="space-y-2 max-h-[62vh] overflow-y-auto pr-1">
            {selectedEvents.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">Nothing on this day.</p>
            ) : dayGroups.map((g) => {
              const open = dayGroups.length === 1 || openKinds.includes(g.label);
              const GIcon = g.cfg.icon;
              return (
                <div key={g.label} className="rounded-lg border border-border">
                  <button type="button" onClick={() => setOpenKinds(k => (k.includes(g.label) ? k.filter(x => x !== g.label) : [...k, g.label]))} aria-expanded={open} className="flex w-full items-center gap-2.5 px-2.5 py-2 text-left hover:bg-muted/30">
                    <span className={`p-1.5 rounded-md ${g.cfg.chip} shrink-0`}><GIcon className="w-3.5 h-3.5" /></span>
                    <span className="flex-1 text-sm font-semibold">{g.label}</span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold tabular-nums">{g.events.length}</span>
                    <ChevronRight className={`w-4 h-4 text-muted-foreground transition-transform ${open ? 'rotate-90' : ''}`} />
                  </button>
                  {open && (
                    <div className="space-y-1 border-t border-border p-1.5">
                      {g.events.map((e, i) => {
                        const canDrag = DRAGGABLE_TYPES.has(e.type) && !!e.meta;
                        const key = g.label + i;
                        const amount = e.meta?.kind === 'report' && /^payment_\d_date$/.test(e.meta.field || '') ? reportAmount(e.meta.id, e.meta.field) : null;
                        const detail = [e.subtitle, e.filter?.rep && !String(e.subtitle || '').includes(e.filter.rep) ? `Rep: ${e.filter.rep}` : '', amount ? formatCurrency(amount) : ''].filter(Boolean).join(' · ');
                        const removable = e.meta?.kind && e.meta?.id && e.meta.kind !== 'task';
                        const content = (
                          <div draggable={canDrag} onDragStart={canDrag ? (ev) => handleDragStart(ev, e) : undefined} className={`flex items-start gap-2 rounded-md px-2 py-1.5 hover:bg-muted/40 ${canDrag ? 'cursor-grab active:cursor-grabbing' : ''}`}>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium leading-snug">{e.title}</p>
                              {detail && <p className="text-xs text-muted-foreground truncate mt-0.5">{detail}</p>}
                            </div>
                            {removable && (
                              <span className="relative shrink-0">
                                <button type="button" title="More" onClick={(ev) => { ev.preventDefault(); ev.stopPropagation(); setRowMenu(m => (m === key ? null : key)); }} className="rounded p-1 text-muted-foreground/70 hover:bg-muted hover:text-foreground"><MoreHorizontal className="w-4 h-4" /></button>
                                {rowMenu === key && (
                                  <span className="absolute right-0 z-20 mt-1 block w-52 rounded-md border border-border bg-popover py-1 shadow-lg">
                                    <button type="button" disabled={!!deleting} onClick={(ev) => { ev.preventDefault(); ev.stopPropagation(); setRowMenu(null); deleteEvent(e); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium text-red-500 hover:bg-red-500/10 disabled:opacity-40"><Trash2 className="w-3.5 h-3.5" /> Remove from calendar…</button>
                                  </span>
                                )}
                              </span>
                            )}
                          </div>
                        );
                        return CLICK_OPENS_RECORD.has(e.type) ? (
                          <div key={key} role="button" tabIndex={0} onClick={() => openLeadCard(e)} onKeyDown={(ev) => { if (ev.key === 'Enter') openLeadCard(e); }} className="cursor-pointer text-left w-full">{content}</div>
                        ) : e.link ? (
                          <Link key={key} to={e.link} className="block">{content}</Link>
                        ) : (
                          <div key={key}>{content}</div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {(() => {
            const dm = dayMeta[selectedDateStr];
            if (!dm) return null;
            const repEntries = Object.entries(dm.repLoad).sort((a, b) => b[1] - a[1]);
            const conEntries = Object.entries(dm.conLoad).sort((a, b) => b[1] - a[1]);
            const conflict = dm.tradeQuotes.size >= 2 || dm.lateMaterials > 0;
            if (!conflict && !repEntries.length && !conEntries.length) return null;
            return (
              <div className="mt-3 pt-3 border-t border-border space-y-2 text-xs">
                <p className="font-semibold flex items-center gap-1.5"><Users className="w-3.5 h-3.5" /> Capacity & conflicts</p>
                {dm.tradeQuotes.size >= 2 && (
                  <div className="flex items-start gap-1.5 text-red-700 bg-red-50 border border-red-200 rounded p-2"><AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" /><span><b>Overlapping trade starts:</b> {dm.tradeQuotes.size} different jobs have trades starting this day — verify crew availability.</span></div>
                )}
                {dm.lateMaterials > 0 && (
                  <div className="flex items-start gap-1.5 text-amber-700 bg-amber-50 border border-amber-200 rounded p-2"><AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" /><span><b>{dm.lateMaterials} material ETA{dm.lateMaterials !== 1 ? 's' : ''} after job start</b> — materials may arrive after work begins.</span></div>
                )}
                {repEntries.length > 0 && (
                  <div>
                    <p className="text-muted-foreground mb-1">Rep workload</p>
                    <div className="flex flex-wrap gap-1.5">
                      {repEntries.map(([r, c]) => <span key={r} className="px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">{r}: {c}</span>)}
                    </div>
                  </div>
                )}
                {conEntries.length > 0 && (
                  <div>
                    <p className="text-muted-foreground mb-1">Contractor workload</p>
                    <div className="flex flex-wrap gap-1.5">
                      {conEntries.map(([c, n]) => <span key={c} className="px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">{c}: {n}</span>)}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
          <p className="text-[11px] text-muted-foreground/80 mt-3 flex items-center gap-1">
            <AlertCircle className="w-3 h-3" /> Drag job / trade / material chips onto another day to reschedule.
          </p>
        </Card>
        )}
      </div>
      )}
      </>
      )}

      <QuickAddDialog
        open={quickAdd.open}
        date={quickAdd.date || selectedDateStr}
        initialMode={quickAdd.mode || 'follow_up'}
        leads={data?.leads || []}
        onClose={() => setQuickAdd({ open: false, date: null, mode: null })}
        onSaved={async (info) => {
          if (info?.mode !== 'meeting' && info?.mode !== 'event') toast.success('Added');
          await refetch();
        }}
      />

      <MeetingDetailsDialog
        open={meetingDialog.open}
        meeting={meetingDialog.meeting}
        onClose={() => { setMeetingDialog({ open: false, meeting: null }); refetch(); }}
        onUpdated={(updated) => { setMeetingDialog({ open: true, meeting: updated }); refetch(); }}
      />

      <AvailabilityBlockDialog
        open={blockDialog.open}
        block={blockDialog.block}
        defaultDate={blockDialog.defaultDate}
        onOpenChange={(o) => setBlockDialog((s) => ({ ...s, open: o }))}
        onSaved={async () => { await refetch(); }}
      />

      <LeadDetailDialog
        lead={leadDialog.lead}
        open={leadDialog.open}
        onClose={() => setLeadDialog({ open: false, lead: null })}
        currentUser={user}
        allLeads={data?.leads || []}
        onLeadUpdate={async () => {
          await refetch();
          const fresh = leadDialog.lead
            ? await base44.entities.Lead.get(leadDialog.lead.id).catch(() => null)
            : null;
          if (fresh) setLeadDialog((s) => ({ ...s, lead: fresh }));
        }}
      />
    </div>
  );
}