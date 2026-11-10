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

export default function DashboardHero({ user, showFilter, dateRange, setDateRange, startDate, setStartDate, endDate, setEndDate, managerRegion, view = 'today', setView, pendingCount = 0, notificationsCount = 0, onNotificationClick }) {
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
    <div className="relative mx-4 mt-4 mb-3 overflow-hidden border-t-4 border-[#17243a] bg-[#17243a] sm:mx-8 lg:mx-12">
      <img src={HERO_IMAGE} alt="" className="absolute inset-0 h-full w-full object-cover opacity-45" />
      <div className="exec-hero-tint absolute inset-0" />
      <div className="exec-rise relative flex flex-col gap-3 px-4 py-3.5 text-[#f7f4ed] sm:px-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="exec-label text-[10px] text-[#f7f4ed]/75">
              {activeView} · {format(new Date(), 'EEE, MMM d')}
            </span>
            {managerRegion && (
              <span className="exec-label border border-[#f7f4ed]/40 px-1.5 py-0.5 text-[10px] text-[#f7f4ed]">{managerRegion} Region</span>
            )}
          </div>
          <h1 className="exec-head mt-1 text-[22px] leading-none tracking-[-0.01em] sm:text-[26px]">
            {greeting}, {firstName}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          <div className="flex flex-wrap gap-1.5">
            {VIEWS.map(v => (
              <button
                key={v.id}
                type="button"
                onClick={() => setView?.(v.id)}
                className={`exec-btn px-3 py-1.5 text-[11px] ${view === v.id ? 'exec-btn-on' : ''}`}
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
              className="exec-btn flex items-center gap-1.5 px-3 py-1.5 text-[11px]"
            >
              <BellRing className="h-3.5 w-3.5" />
              <span>{totalAlerts}</span>
              {pendingCount > 0 && <span className="hidden md:inline">· {pendingCount} approvals</span>}
              {notificationsCount > 0 && <span className="hidden md:inline">· {notificationsCount} mentions</span>}
            </button>
          ) : null}

          {showFilter && (
            <div className="bg-[#f7f4ed] px-2 py-1 text-[#17243a]">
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