import React, { useState, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  ChevronLeft, ChevronRight, CalendarDays, Clock, Truck, CreditCard,
  HardHat, FileText, PhoneCall, AlertCircle, RefreshCw
} from 'lucide-react';
import {
  startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval,
  format, isSameDay, isSameMonth, isToday, addMonths, subMonths
} from 'date-fns';

const ALLOWED_ROLES = ['admin', 'finance', 'scheduling', 'po_orderer', 'project_manager', 'data_admin'];

const EVENT_TYPES = {
  site_visit:        { label: 'Site Visit',        dot: 'bg-blue-500',    chip: 'bg-blue-50 text-blue-700',    icon: Clock },
  job_start:         { label: 'Job Start',         dot: 'bg-emerald-500',  chip: 'bg-emerald-50 text-emerald-700', icon: HardHat },
  trade_start:       { label: 'Trade Start',        dot: 'bg-teal-500',     chip: 'bg-teal-50 text-teal-700',     icon: HardHat },
  payment_due:       { label: 'Payment Due',        dot: 'bg-violet-500',   chip: 'bg-violet-50 text-violet-700', icon: CreditCard },
  payment_reprocess: { label: 'Payment Re-process',dot: 'bg-amber-500',    chip: 'bg-amber-50 text-amber-700',   icon: RefreshCw },
  material_eta:      { label: 'Material ETA',       dot: 'bg-orange-500',   chip: 'bg-orange-50 text-orange-700', icon: Truck },
  po_sent:           { label: 'PO Sent',           dot: 'bg-slate-500',    chip: 'bg-slate-100 text-slate-700',  icon: FileText },
  follow_up:         { label: 'Follow-up',         dot: 'bg-indigo-500',   chip: 'bg-indigo-50 text-indigo-700', icon: PhoneCall },
};

// Event types that can be dragged on the calendar grid to reschedule
const DRAGGABLE_TYPES = new Set(['job_start', 'trade_start', 'material_eta', 'site_visit', 'follow_up']);

function asDate(v) {
  if (!v || typeof v !== 'string') return null;
  const s = v.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

export default function MasterCalendar() {
  const [month, setMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [enabledTypes, setEnabledTypes] = useState(() => Object.keys(EVENT_TYPES));
  const [role, setRole] = useState(null);

  useQuery({
    queryKey: ['me', 'mastercalendar'],
    queryFn: async () => {
      const u = await base44.auth.me();
      setRole(u?.role);
      return u;
    },
  });

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['masterCalendarEvents'],
    queryFn: async () => {
      const [leads, quotes, reports, materials, activities] = await Promise.all([
        base44.entities.Lead.list('-created_date', 500),
        base44.entities.Quote.list('-created_date', 500),
        base44.entities.QuoteReport.list('-created_date', 500),
        base44.entities.MaterialLineItem.list('-created_date', 1000),
        base44.entities.LeadActivity.filter({ type: 'follow_up' }, 'follow_up_date', 500),
      ]);
      return { leads, quotes, reports, materials, activities };
    },
    enabled: !!role && ALLOWED_ROLES.includes(role),
  });

  const quoteMap = useMemo(() => (data ? Object.fromEntries(data.quotes.map(q => [q.id, q])) : {}), [data]);
  const leadMap = useMemo(() => (data ? Object.fromEntries(data.leads.map(l => [l.id, l])) : {}), [data]);

  const events = useMemo(() => {
    if (!data) return [];
    const evs = [];
    const push = (dateStr, type, title, subtitle, link, meta) => {
      const d = asDate(dateStr);
      if (!d) return;
      evs.push({ date: d, type, title, subtitle, link, meta });
    };

    data.leads.forEach(l => {
      push(l.site_visit_date, 'site_visit', `Site Visit — ${l.customer_name || 'Lead'}`, l.renovation_type, '/leads', { kind: 'lead', id: l.id, field: 'site_visit_date' });
    });
    data.quotes.forEach(q => {
      push(q.job_start_date, 'job_start', `Job Start — ${q.customer_name || q.quote_number}`, q.renovation_type, `/quote/${q.id}`, { kind: 'quote', id: q.id, field: 'job_start_date' });
      if (q.trade_start_dates && typeof q.trade_start_dates === 'object') {
        Object.entries(q.trade_start_dates).forEach(([trade, dt]) => {
          const td = typeof dt === 'object' ? (dt?.date ?? null) : dt;
          push(td, 'trade_start', `${trade} Start — ${q.customer_name || q.quote_number}`, q.quote_number, `/quote/${q.id}`, { kind: 'quote', id: q.id, field: 'trade_start_dates', trade });
        });
      }
    });
    data.reports.forEach(r => {
      const q = quoteMap[r.quote_id];
      const cust = q?.customer_name || r.quote_number;
      const link = q ? `/quote/${q.id}` : null;
      push(r.payment_1_date, 'payment_due', `Payment 1 Due — ${cust}`, r.quote_number, link, { kind: 'report', id: r.id, field: 'payment_1_date' });
      push(r.payment_2_date, 'payment_due', `Payment 2 Due — ${cust}`, r.quote_number, link, { kind: 'report', id: r.id, field: 'payment_2_date' });
      push(r.payment_3_date, 'payment_due', `Payment 3 Due — ${cust}`, r.quote_number, link, { kind: 'report', id: r.id, field: 'payment_3_date' });
      push(r.payment_1_reprocess_date, 'payment_reprocess', `Payment 1 Re-process — ${cust}`, r.quote_number, link, { kind: 'report', id: r.id, field: 'payment_1_reprocess_date' });
      push(r.payment_2_reprocess_date, 'payment_reprocess', `Payment 2 Re-process — ${cust}`, r.quote_number, link, { kind: 'report', id: r.id, field: 'payment_2_reprocess_date' });
      push(r.payment_3_reprocess_date, 'payment_reprocess', `Payment 3 Re-process — ${cust}`, r.quote_number, link, { kind: 'report', id: r.id, field: 'payment_3_reprocess_date' });
    });
    data.materials.forEach(m => {
      push(m.eta, 'material_eta', `Material ETA — ${m.material || m.vendor_name || 'Material'}`, m.vendor_name, null, { kind: 'material', id: m.id, field: 'eta' });
      if (m.po_sent_date) push(m.po_sent_date, 'po_sent', `PO Sent — ${m.material || m.vendor_name || 'Material'}`, m.vendor_name, '/material-orders');
    });
    data.activities.forEach(a => {
      const l = leadMap[a.lead_id];
      push(a.follow_up_date, 'follow_up', `Follow-up — ${l?.customer_name || 'Lead'}`, a.notes || '', '/leads', { kind: 'activity', id: a.id, field: 'follow_up_date' });
    });
    return evs;
  }, [data, quoteMap, leadMap]);

  const filteredEvents = useMemo(() => events.filter(e => enabledTypes.includes(e.type)), [events, enabledTypes]);
  const byDate = useMemo(() => {
    const map = {};
    filteredEvents.forEach(e => { (map[e.date] ||= []).push(e); });
    return map;
  }, [filteredEvents]);

  const days = useMemo(() => {
    const start = startOfWeek(startOfMonth(month), { weekStartsOn: 0 });
    const end = endOfWeek(endOfMonth(month), { weekStartsOn: 0 });
    return eachDayOfInterval({ start, end });
  }, [month]);

  const selectedDateStr = format(selectedDate, 'yyyy-MM-dd');
  const selectedEvents = byDate[selectedDateStr] || [];

  const [rescheduling, setRescheduling] = useState(null);
  const draggedEventRef = useRef(null);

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
      }
      toast.success(`Rescheduled to ${format(new Date(newDateStr), 'MMM d, yyyy')}`);
      await refetch();
    } catch (e) {
      console.error('reschedule error', e);
      toast.error('Failed to reschedule — please try again');
    } finally {
      setRescheduling(null);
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

  if (role && !ALLOWED_ROLES.includes(role)) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <AlertCircle className="w-10 h-10 text-amber-500 mb-3" />
        <h2 className="text-lg font-semibold">Access restricted</h2>
        <p className="text-sm text-muted-foreground max-w-sm">
          The shared calendar is available to Admin, Finance, Scheduling, Purchasing, and Project Manager roles.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <CalendarDays className="w-6 h-6 text-primary" /> Master Calendar
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            One shared view across operations, finance, purchasing & scheduling.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => { setMonth(new Date()); setSelectedDate(new Date()); }}>Today</Button>
          <Button variant="outline" size="icon" onClick={() => setMonth(subMonths(month, 1))}><ChevronLeft className="w-4 h-4" /></Button>
          <span className="text-sm font-semibold min-w-[140px] text-center">{format(month, 'MMMM yyyy')}</span>
          <Button variant="outline" size="icon" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight className="w-4 h-4" /></Button>
        </div>
      </div>

      {/* Legend / type filters */}
      <div className="flex flex-wrap gap-2">
        {Object.entries(EVENT_TYPES).map(([key, cfg]) => {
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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Calendar grid */}
        <Card className="p-4 lg:col-span-2">
          {isLoading ? (
            <div className="flex justify-center py-20">
              <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-7 mb-2">
                {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d => (
                  <div key={d} className="text-center text-xs font-semibold text-muted-foreground py-1">{d}</div>
                ))}
              </div>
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
                      onClick={() => setSelectedDate(day)}
                      onDragOver={handleDragOver}
                      onDrop={(e) => handleDrop(e, day)}
                      className={`min-h-[88px] sm:min-h-[100px] p-1.5 rounded-md border text-left flex flex-col gap-1 transition-colors ${
                        isSel ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/30'
                      } ${!inMonth ? 'opacity-40' : ''}`}
                    >
                      <span className={`text-xs font-medium ${today ? 'bg-primary text-primary-foreground rounded-full w-5 h-5 flex items-center justify-center' : ''}`}>
                        {format(day, 'd')}
                      </span>
                      <div className="flex flex-col gap-0.5 mt-0.5">
                        {dayEvents.slice(0, 3).map((e, i) => {
                          const cfg = EVENT_TYPES[e.type];
                          const canDrag = DRAGGABLE_TYPES.has(e.type) && !!e.meta;
                          return (
                            <div
                              key={i}
                              title={canDrag ? `${e.title} — drag to reschedule` : e.title}
                              draggable={canDrag}
                              onDragStart={canDrag ? (ev) => handleDragStart(ev, e) : undefined}
                              className={`flex items-center gap-1 text-[10px] leading-tight px-1 py-0.5 rounded truncate ${cfg.chip} ${canDrag ? 'cursor-grab active:cursor-grabbing hover:ring-1 hover:ring-primary/40' : 'cursor-default'}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot} shrink-0`} />
                              <span className="truncate">{e.title.replace(/^[^—]+—\s*/, '')}</span>
                            </div>
                          );
                        })}
                        {dayEvents.length > 3 && <span className="text-[10px] text-muted-foreground px-1">+{dayEvents.length - 3} more</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </Card>

        {/* Day agenda */}
        <Card className="p-4">
          <div className="flex items-center justify-between mb-1">
            <h3 className="text-sm font-semibold">{format(selectedDate, 'EEEE, MMM d, yyyy')}</h3>
            {rescheduling && (
              <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                <RefreshCw className="w-3 h-3 animate-spin" /> saving…
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground mb-3">{selectedEvents.length} event{selectedEvents.length !== 1 ? 's' : ''}</p>
          <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
            {selectedEvents.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">No events scheduled.</p>
            ) : selectedEvents.map((e, i) => {
              const cfg = EVENT_TYPES[e.type];
              const Icon = cfg.icon;
              const canDrag = DRAGGABLE_TYPES.has(e.type) && !!e.meta;
              const content = (
                <div
                  draggable={canDrag}
                  onDragStart={canDrag ? (ev) => handleDragStart(ev, e) : undefined}
                  className={`flex items-start gap-2.5 p-2.5 rounded-lg border border-border hover:bg-muted/30 transition-colors ${canDrag ? 'cursor-grab active:cursor-grabbing' : ''}`}
                >
                  <span className={`p-1.5 rounded-md ${cfg.chip} shrink-0`}><Icon className="w-3.5 h-3.5" /></span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium leading-snug">{e.title}</p>
                    {e.subtitle && <p className="text-xs text-muted-foreground truncate mt-0.5">{e.subtitle}</p>}
                  </div>
                </div>
              );
              return e.link ? (
                <Link key={i} to={e.link}>{content}</Link>
              ) : (
                <div key={i}>{content}</div>
              );
            })}
          </div>
          <p className="text-[11px] text-muted-foreground/80 mt-3 flex items-center gap-1">
            <AlertCircle className="w-3 h-3" /> Drag job / trade / material chips onto another day to reschedule.
          </p>
        </Card>
      </div>
    </div>
  );
}