import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { format, isToday, isTomorrow, differenceInCalendarDays } from 'date-fns';
import { fr } from 'date-fns/locale';
import { parseLocalDate } from '@/lib/dateUtils';
import { Hammer, MapPin } from 'lucide-react';
import { useLanguage } from '@/lib/LanguageContext';

export default function DashboardCalendarView({ soldQuotes = [], leads = [] }) {
  const { isFrench } = useLanguage();
  const dateLocale = isFrench ? fr : undefined;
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
      .filter(e => parseLocalDate(e.date) >= today)
      .sort((a, b) => parseLocalDate(a.date) - parseLocalDate(b.date))
      .slice(0, 30);
  }, [soldQuotes, leads]);

  const grouped = useMemo(() => {
    const map = {};
    events.forEach(e => {
      const key = format(parseLocalDate(e.date), 'yyyy-MM-dd');
      (map[key] = map[key] || []).push(e);
    });
    return Object.entries(map);
  }, [events]);

  const dayLabel = (d) => {
    const dt = parseLocalDate(d);
    if (isToday(dt)) return 'Today';
    if (isTomorrow(dt)) return 'Tomorrow';
    const diff = differenceInCalendarDays(dt, new Date());
    if (diff <= 6) return format(dt, 'EEEE', { locale: dateLocale });
    return format(dt, isFrench ? 'EEE d MMM' : 'EEE, MMM d', { locale: dateLocale });
  };

  return (
    <div className="exec-panel overflow-hidden">
      <div className="flex items-center gap-3 border-b border-[#e7dfd1] px-6 py-4">
        <span className="block h-1 w-7 bg-[#d95c2b]" />
        <h2 className="exec-head text-[20px] tracking-[0.06em] text-[#17243a]">Upcoming Schedule</h2>
      </div>
      {grouped.length === 0 ? (
        <p className="px-6 py-10 text-center text-[13px] text-[#5b6577]">No upcoming job starts or site visits.</p>
      ) : (
        <div className="divide-y">
          {grouped.map(([day, items]) => (
            <div key={day} className="border-b border-[#e7dfd1] px-6 py-3 last:border-b-0">
              <p className="exec-label mb-2 text-[#8a8f99]">{dayLabel(day)}</p>
              <div className="space-y-1">
                {items.map((e, i) => (
                  <Link key={i} to={e.to} className="flex items-center gap-3 border border-transparent p-2 transition hover:border-[#e7dfd1] hover:bg-[#f7f4ed]">
                    <span className={`shrink-0 ${e.type.includes('Lead') ? 'text-[#c9a24a]' : 'text-[#d95c2b]'}`}>
                      {e.type.includes('Lead') ? <MapPin className="h-4 w-4" /> : <Hammer className="h-4 w-4" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-[#17243a]">{e.label}</p>
                      <p className="text-[12px] text-[#5b6577]">{e.type} · {e.sub}</p>
                    </div>
                    <span className="shrink-0 text-[12px] text-[#8a8f99]">{format(parseLocalDate(e.date), isFrench ? 'd MMM' : 'MMM d', { locale: dateLocale })}</span>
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