import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { format, isToday, isTomorrow, differenceInCalendarDays } from 'date-fns';
import { Hammer, MapPin } from 'lucide-react';

export default function DashboardCalendarView({ soldQuotes = [], leads = [] }) {
  const events = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const list = [];
    soldQuotes.forEach(q => {
      if (q.job_start_date) {
        list.push({ date: q.job_start_date, type: 'Job Start', label: q.customer_name, sub: q.renovation_type, to: `/quote/${q.id}` });
      }
      if (q.site_visit_date) {
        list.push({ date: q.site_visit_date, type: 'Site Visit', label: q.customer_name, sub: q.renovation_type, to: `/quote/${q.id}` });
      }
    });
    leads.forEach(l => {
      if (l.site_visit_date) {
        list.push({ date: l.site_visit_date, type: 'Lead Site Visit', label: l.customer_name, sub: l.renovation_type || l.region, to: '/leads' });
      }
    });
    return list
      .filter(e => new Date(e.date) >= today)
      .sort((a, b) => new Date(a.date) - new Date(b.date))
      .slice(0, 30);
  }, [soldQuotes, leads]);

  const grouped = useMemo(() => {
    const map = {};
    events.forEach(e => {
      const key = format(new Date(e.date), 'yyyy-MM-dd');
      (map[key] = map[key] || []).push(e);
    });
    return Object.entries(map);
  }, [events]);

  const dayLabel = (d) => {
    const dt = new Date(d);
    if (isToday(dt)) return 'Today';
    if (isTomorrow(dt)) return 'Tomorrow';
    const diff = differenceInCalendarDays(dt, new Date());
    return diff <= 6 ? format(dt, 'EEEE') : format(dt, 'EEE, MMM d');
  };

  return (
    <div className="rounded-2xl border border-slate-200/70 bg-white overflow-hidden">
      <div className="flex items-center gap-2 px-5 py-3 border-b bg-slate-50/60">
        <span className="h-4 w-1 rounded-full bg-gradient-to-b from-orange-400 to-emerald-400" />
        <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider">Upcoming Schedule</h2>
      </div>
      {grouped.length === 0 ? (
        <p className="text-sm text-slate-400 text-center py-10">No upcoming job starts or site visits.</p>
      ) : (
        <div className="divide-y">
          {grouped.map(([day, items]) => (
            <div key={day} className="px-5 py-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">{dayLabel(day)}</p>
              <div className="space-y-2">
                {items.map((e, i) => (
                  <Link key={i} to={e.to} className="flex items-center gap-3 p-2 rounded-lg hover:bg-slate-50 transition">
                    <div className={`p-1.5 rounded-lg shrink-0 ${e.type.includes('Lead') ? 'bg-blue-100 text-blue-700' : 'bg-amber-100 text-amber-700'}`}>
                      {e.type.includes('Lead') ? <MapPin className="w-4 h-4" /> : <Hammer className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-800 truncate">{e.label}</p>
                      <p className="text-xs text-slate-500">{e.type} · {e.sub}</p>
                    </div>
                    <span className="text-xs text-slate-400 shrink-0">{format(new Date(e.date), 'MMM d')}</span>
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}