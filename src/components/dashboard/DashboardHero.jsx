import React from 'react';
import { format } from 'date-fns';
import { BellRing } from 'lucide-react';
import DateRangeFilter from '@/components/shared/DateRangeFilter';

const VIEWS = [
  { id: 'today', label: 'Today' },
  { id: 'pipeline', label: 'Pipeline' },
  { id: 'calendar', label: 'Calendar' },
];

const INSPIRATIONS = [
  'Every great renovation starts with a single conversation.',
  'Today is a perfect day to turn a customer\'s vision into reality.',
  'Small progress today builds tomorrow\'s pipeline.',
  'Kind words open doors — go make someone\'s day.',
  'Discipline is doing the boring follow-up so the dream can happen.',
  'A clean quote today is a signed contract tomorrow.',
  'Lead with empathy, close with confidence.',
  'Excellence is the next 5 minutes. Show up for them.',
  'Be the rep your customers tell their friends about.',
  'Progress beats perfection — take the next step.',
];

export default function DashboardHero({ user, showFilter, dateRange, setDateRange, startDate, setStartDate, endDate, setEndDate, managerRegion, view = 'today', setView, pendingCount = 0, notificationsCount = 0, onNotificationClick }) {
  const inspiration = INSPIRATIONS[new Date().getDate() % INSPIRATIONS.length];
  const totalAlerts = pendingCount + notificationsCount;
  const firstName = (() => {
    if (!user?.full_name) return 'there';
    const first = user.full_name.split(' ')[0].replace(/[._]/g, ' ').trim().split(' ')[0];
    return first.charAt(0).toUpperCase() + first.slice(1);
  })();
  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  })();

  return (
    <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-secondary via-secondary to-accent text-white shadow-md shadow-slate-300/40">
      <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-primary/25 blur-3xl" />
      <div className="pointer-events-none absolute -left-24 -bottom-24 h-64 w-64 rounded-full bg-primary/10 blur-3xl" />
      <svg className="pointer-events-none absolute right-4 top-4 opacity-25" width="180" height="180" viewBox="0 0 180 180" fill="none">
        <circle cx="150" cy="30" r="110" stroke="#F26522" strokeWidth="1.5" opacity="0.5" />
        <circle cx="150" cy="30" r="78" stroke="#F26522" strokeWidth="1.5" opacity="0.35" />
        <circle cx="150" cy="30" r="46" stroke="#F26522" strokeWidth="1.5" opacity="0.2" />
      </svg>
      <div className="relative p-6 lg:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" /> Tri Coast OS
          </span>
          <h1 className="mt-3 text-2xl sm:text-3xl font-bold tracking-tight">{greeting}, {firstName} 👋</h1>
          <p className="mt-1.5 text-sm text-white/70">{format(new Date(), 'EEEE, MMMM d, yyyy')}</p>
          <p className="mt-2 text-sm italic text-white/80 max-w-md leading-snug">✨ {inspiration}</p>
          {managerRegion && (
            <span className="mt-3 inline-block text-xs font-medium px-2.5 py-1 rounded-full bg-white/10 text-white/90 ring-1 ring-white/20">{managerRegion} Region</span>
          )}
        </div>
        <div className="shrink-0 flex flex-col gap-3 items-stretch lg:items-end">
          <div className="flex items-center gap-2 justify-between lg:justify-end">
            <div className="inline-flex rounded-xl bg-white/10 p-1 ring-1 ring-white/20">
              {VIEWS.map(v => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setView?.(v.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${view === v.id ? 'bg-primary text-white shadow' : 'text-white/70 hover:text-white'}`}
                >
                  {v.label}
                </button>
              ))}
            </div>
            {onNotificationClick && totalAlerts > 0 ? (
              <button
                type="button"
                onClick={onNotificationClick}
                title={`${pendingCount} pending approval(s) · ${notificationsCount} unread mention(s)`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 ring-1 ring-white/20 text-white hover:bg-white/15 transition"
              >
                <BellRing className="w-4 h-4" />
                <span className="text-xs font-bold">{totalAlerts}</span>
                {pendingCount > 0 && <span className="text-[10px] font-semibold uppercase tracking-wide text-primary hidden md:inline">·{pendingCount} approvals</span>}
                {notificationsCount > 0 && <span className="text-[10px] font-semibold uppercase tracking-wide text-white/70 hidden md:inline">·{notificationsCount} mentions</span>}
              </button>
            ) : null}
          </div>
          {showFilter && (
            <div className="bg-white/95 text-slate-700 rounded-xl px-3 py-2 shadow-sm ring-1 ring-white/40">
              <DateRangeFilter
                dateRange={dateRange}
                setDateRange={setDateRange}
                startDate={startDate}
                setStartDate={setStartDate}
                endDate={endDate}
                setEndDate={setEndDate}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}