import React from 'react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { BellRing } from 'lucide-react';
import DateRangeFilter from '@/components/shared/DateRangeFilter';
import { useLanguage } from '@/lib/LanguageContext';

export default function DashboardHero({ user, showFilter, dateRange, setDateRange, startDate, setStartDate, endDate, setEndDate, managerRegion, view = 'today', setView, pendingCount = 0, notificationsCount = 0, onNotificationClick }) {
  const { t, isFrench } = useLanguage();
  const dateLocale = isFrench ? fr : undefined;
  const totalAlerts = pendingCount + notificationsCount;

  // New UI: a plain one-row header. Everything the photo banner held is still here (date,
  // region, Today / Calendar, alerts, period), without the picture, greeting or line of the day.
  return (
    <div className="mx-4 mt-8 flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-[#e7dfd1] pb-4 sm:mx-8 lg:mx-12">

      <p className="text-sm font-semibold text-[#17243a]/70">
        {format(new Date(), isFrench ? 'EEEE d MMMM yyyy' : 'EEEE, MMMM d, yyyy', { locale: dateLocale })}
      </p>
      {managerRegion && (
        <span className="rounded border border-[#17243a]/30 px-2 py-0.5 text-xs font-semibold text-[#17243a]">{managerRegion} {t('dash.hero.region')}</span>
      )}

      <div className="ml-auto flex flex-wrap items-center gap-3">
        {showFilter && (
          <div className="text-[#17243a]">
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

        {onNotificationClick && totalAlerts > 0 ? (
          <button
            type="button"
            onClick={onNotificationClick}
            title={t('dash.hero.pendingTitle', { pending: pendingCount, mentions: notificationsCount })}
            className="flex items-center gap-2 rounded-md border border-[#d95c2b] bg-[#d95c2b]/10 px-3 py-1.5 text-sm font-semibold text-[#b8481d] transition-colors hover:bg-[#d95c2b]/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d95c2b]"
          >
            <BellRing className="h-4 w-4" />
            <span>{totalAlerts}</span>
            {pendingCount > 0 && <span className="hidden md:inline">· {pendingCount} {t('dash.hero.approvals')}</span>}
            {notificationsCount > 0 && <span className="hidden md:inline">· {notificationsCount} {t('dash.hero.mentions')}</span>}
          </button>
        ) : null}
      </div>
    </div>
  );
}
