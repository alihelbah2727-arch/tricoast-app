// New UI: "Coming up". A dashboard card with the next seven days as a strip (a count and a
// dot per kind of event on each day), and a pop-up with those seven days as columns:
// every event with its time, customer, kind and consultant, filters, and week arrows.
// The month view, Gantt, map and rescheduling stay on the Master Calendar.
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { format, addDays, isToday } from 'date-fns';
import { fr } from 'date-fns/locale';
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useLanguage } from '@/lib/LanguageContext';
import { formatPersonName } from '@/lib/displayName';
import { EVENT_KINDS, kindOf, weekOf } from '@/lib/comingUp';

/** The card: same size as the other dashboard cards. */
export function ComingUpCard({ events, onClick }) {
  const { isFrench } = useLanguage();
  const locale = isFrench ? fr : undefined;
  const week = useMemo(() => weekOf(events), [events]);
  const total = week.reduce((n, d) => n + d.events.length, 0);
  return (
    <button type="button" onClick={onClick} className="group flex h-[188px] w-full flex-col rounded-xl border border-[#e7dfd1] bg-[#fbf9f4] p-6 text-left transition-all hover:-translate-y-0.5 hover:border-[#17243a]/45 hover:shadow-[0_14px_30px_-22px_rgba(23,36,58,0.6)]">
      <div className="flex items-center gap-2">
        <CalendarDays className="h-5 w-5 shrink-0 text-[#d95c2b]" />
        <p className="truncate text-[14px] font-bold uppercase tracking-wide text-[#17243a]">Coming up</p>
        <span className="text-[13px] text-[#5b6577]">{total} in the next 7 days</span>
        <ArrowRight className="ml-auto h-5 w-5 shrink-0 text-[#8a8f99] transition-transform group-hover:translate-x-0.5 group-hover:text-[#d95c2b]" />
      </div>
      <div className="mt-auto grid grid-cols-7 gap-1.5">
        {week.map((d) => {
          const kinds = EVENT_KINDS.filter((k) => d.events.some((e) => e.kind === k.id));
          const today = isToday(d.date);
          return (
            <div key={d.key} className={`flex flex-col items-center rounded-md border py-1.5 ${today ? 'border-[#d95c2b] bg-[#d95c2b]/10' : 'border-[#e7dfd1]'}`} title={`${format(d.date, 'EEEE, MMM d', { locale })}: ${d.events.length} events`}>
              <span className="text-[10.5px] font-semibold uppercase text-[#5b6577]">{format(d.date, 'EEE', { locale })}</span>
              <span className="text-[12px] text-[#5b6577]">{format(d.date, 'd')}</span>
              <span className={`text-[19px] font-bold leading-tight tabular-nums ${d.events.length ? 'text-[#17243a]' : 'text-[#8a8f99]'}`}>{d.events.length}</span>
              <span className="flex h-2 items-center gap-0.5">{kinds.map((k) => <span key={k.id} className="h-1.5 w-1.5 rounded-full" style={{ background: k.color }} />)}</span>
            </div>
          );
        })}
      </div>
    </button>
  );
}

const SELECT = 'rounded-md border border-[#e7dfd1] bg-white px-2.5 py-1.5 text-[13px] text-[#17243a]';

/** The pop-up body: seven days as columns. */
export function ComingUpWeek({ events }) {
  const { isFrench } = useLanguage();
  const locale = isFrench ? fr : undefined;
  const [offset, setOffset] = useState(0);           // weeks from today
  const [off, setOff] = useState(() => new Set());   // kinds switched off
  const [rep, setRep] = useState('');
  const [region, setRegion] = useState('');
  const reps = useMemo(() => [...new Set(events.map((e) => e.rep).filter(Boolean))].sort(), [events]);
  const regions = useMemo(() => [...new Set(events.map((e) => e.region).filter(Boolean))].sort(), [events]);
  const shown = useMemo(() => events.filter((e) => !off.has(e.kind) && (!rep || e.rep === rep) && (!region || e.region === region)), [events, off, rep, region]);
  const start = addDays(new Date(), offset * 7);
  const week = useMemo(() => weekOf(shown, start), [shown, offset]); // eslint-disable-line
  const total = week.reduce((n, d) => n + d.events.length, 0);
  const toggle = (id) => setOff((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-lg border border-[#e7dfd1] bg-white p-1">
          <button type="button" onClick={() => setOffset((o) => o - 1)} disabled={offset <= 0} title="Earlier week" className="nu-tab rounded-md p-1.5 disabled:opacity-30"><ChevronLeft className="h-4 w-4" /></button>
          <span className="min-w-[190px] px-1 text-center text-[13px] font-semibold text-[#17243a]">{format(start, 'MMM d', { locale })} – {format(addDays(start, 6), 'MMM d, yyyy', { locale })}</span>
          <button type="button" onClick={() => setOffset((o) => o + 1)} title="Later week" className="nu-tab rounded-md p-1.5"><ChevronRight className="h-4 w-4" /></button>
        </div>
        {offset !== 0 && <button type="button" onClick={() => setOffset(0)} className="text-[12.5px] font-semibold text-[#b8481d] hover:underline">Back to this week</button>}
        <span className="text-[13px] text-[#5b6577]">{total} events</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {EVENT_KINDS.map((k) => (
            <button key={k.id} type="button" aria-pressed={!off.has(k.id)} onClick={() => toggle(k.id)} className={`inline-flex items-center gap-1.5 rounded-full border border-[#e7dfd1] px-2.5 py-1 text-[12.5px] font-semibold text-[#17243a] ${off.has(k.id) ? 'opacity-40' : 'bg-white'}`}>
              <span className="h-2 w-2 rounded-full" style={{ background: k.color }} />{k.label}
            </button>
          ))}
          <select value={rep} onChange={(e) => setRep(e.target.value)} className={SELECT} aria-label="Consultant"><option value="">All consultants</option>{reps.map((r) => <option key={r} value={r}>{formatPersonName(r)}</option>)}</select>
          <select value={region} onChange={(e) => setRegion(e.target.value)} className={SELECT} aria-label="Region"><option value="">All regions</option>{regions.map((r) => <option key={r} value={r}>{r}</option>)}</select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 md:grid-cols-7">
        {week.map((d) => (
          <div key={d.key} className={`flex min-h-[260px] flex-col rounded-md border ${isToday(d.date) ? 'border-[#d95c2b]' : 'border-[#e7dfd1]'} bg-[#fbf9f4]`}>
            <div className={`flex items-baseline justify-between border-b border-[#e7dfd1] px-2.5 py-1.5 ${isToday(d.date) ? 'bg-[#d95c2b]/10' : ''}`}>
              <span className="text-[12.5px] font-bold text-[#17243a]">{isToday(d.date) ? 'Today' : format(d.date, 'EEE', { locale })} <span className="font-normal text-[#5b6577]">{format(d.date, 'MMM d', { locale })}</span></span>
              <span className="text-[12px] font-semibold tabular-nums text-[#5b6577]">{d.events.length || ''}</span>
            </div>
            <div className="max-h-[420px] flex-1 space-y-1.5 overflow-y-auto p-1.5">
              {d.events.length === 0 && <p className="px-1 py-2 text-[12px] text-[#8a8f99]">Nothing</p>}
              {d.events.map((e, i) => {
                const k = kindOf(e.kind);
                return (
                  <Link key={i} to={e.to} className="block rounded border border-[#e7dfd1] bg-white px-2 py-1.5 hover:border-[#17243a]/45" style={{ borderLeft: `3px solid ${k.color}` }}>
                    <p className="truncate text-[12.5px] font-semibold text-[#17243a]" title={e.title}>{e.title}</p>
                    <p className="truncate text-[11.5px] text-[#5b6577]">{k.label}{e.detail ? ` · ${e.detail}` : ''}</p>
                    {(e.time || e.rep) && <p className="truncate text-[11.5px] text-[#5b6577]">{[e.time, e.rep && formatPersonName(e.rep)].filter(Boolean).join(' · ')}</p>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <Link to="/master-calendar" className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#b8481d] hover:underline">Month view, Gantt, map and rescheduling: open the Master Calendar <ArrowRight className="h-3.5 w-3.5" /></Link>
    </div>
  );
}
