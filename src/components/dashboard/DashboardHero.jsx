import React from 'react';
import { format } from 'date-fns';
import { BellRing } from 'lucide-react';
import DateRangeFilter from '@/components/shared/DateRangeFilter';

const HERO_IMAGE = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/c66ca7fc9_generated_317fc7bb.jpg';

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
  const activeView = VIEWS.find(v => v.id === view)?.label || 'Today';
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
    <div className="relative mx-4 mt-8 overflow-hidden border-b border-t-4 border-[#17243a] bg-[#17243a] sm:mx-8 lg:mx-12">
      <img src={HERO_IMAGE} alt="" className="absolute inset-0 h-full w-full object-cover opacity-55" />
      <div className="exec-hero-tint absolute inset-0" />
      <div className="exec-rise relative flex min-h-[360px] flex-col justify-between gap-8 p-6 text-[#f7f4ed] sm:p-10 lg:min-h-[420px] lg:p-12">
        <div>
          <span className="exec-label text-[#f7f4ed]/80">
            {activeView} · {format(new Date(), 'EEEE, MMMM d, yyyy')}
          </span>
          <h1 className="exec-head mt-5 max-w-[900px] text-[38px] leading-[0.95] tracking-[-0.01em] sm:text-[54px] lg:text-[72px]">
            {greeting}, {firstName}
          </h1>
          <p className="mt-5 max-w-xl text-[13px] italic leading-relaxed text-[#f7f4ed]/75">✨ {inspiration}</p>
          {managerRegion && (
            <span className="exec-label mt-4 inline-block border border-[#f7f4ed]/40 px-2.5 py-1 text-[#f7f4ed]">{managerRegion} Region</span>
          )}
        </div>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
          <div className="flex flex-wrap gap-3">
            {VIEWS.map(v => (
              <button
                key={v.id}
                type="button"
                onClick={() => setView?.(v.id)}
                className={`exec-btn ${view === v.id ? 'exec-btn-on' : ''}`}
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
              className="exec-btn flex items-center gap-2 lg:ml-auto"
            >
              <BellRing className="h-4 w-4" />
              <span>{totalAlerts}</span>
              {pendingCount > 0 && <span className="hidden md:inline">· {pendingCount} approvals</span>}
              {notificationsCount > 0 && <span className="hidden md:inline">· {notificationsCount} mentions</span>}
            </button>
          ) : null}

          {showFilter && (
            <div className={`bg-[#f7f4ed] px-3 py-2 text-[#17243a] ${onNotificationClick && totalAlerts > 0 ? '' : 'lg:ml-auto'}`}>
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