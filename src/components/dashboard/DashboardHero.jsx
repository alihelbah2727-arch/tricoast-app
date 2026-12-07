import React from 'react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { BellRing } from 'lucide-react';
import DateRangeFilter from '@/components/shared/DateRangeFilter';
import { firstNameOf } from '@/lib/displayName';
import { useLanguage } from '@/lib/LanguageContext';

const HERO_IMAGE = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/c66ca7fc9_generated_317fc7bb.jpg';

// Labels are looked up by key so the hero follows the interface language
// (French inside Quebec, English everywhere else).
const VIEWS = [
  { id: 'today', labelKey: 'dash.hero.today' },
  { id: 'calendar', labelKey: 'dash.hero.calendar' },
];

const INSPIRATION_KEYS = [
  'dash.hero.inspiration.0',
  'dash.hero.inspiration.1',
  'dash.hero.inspiration.2',
  'dash.hero.inspiration.3',
  'dash.hero.inspiration.4',
  'dash.hero.inspiration.5',
  'dash.hero.inspiration.6',
  'dash.hero.inspiration.7',
  'dash.hero.inspiration.8',
  'dash.hero.inspiration.9',
];

export default function DashboardHero({ user, showFilter, dateRange, setDateRange, startDate, setStartDate, endDate, setEndDate, managerRegion, view = 'today', setView, pendingCount = 0, notificationsCount = 0, onNotificationClick }) {
  const { t, isFrench } = useLanguage();
  const dateLocale = isFrench ? fr : undefined;
  const inspiration = t(INSPIRATION_KEYS[new Date().getDate() % INSPIRATION_KEYS.length]);
  const totalAlerts = pendingCount + notificationsCount;
  const activeView = t(VIEWS.find(v => v.id === view)?.labelKey || 'dash.hero.today');
  const firstName = firstNameOf(user?.full_name) || t('dash.hero.there');
  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 12) return t('dash.hero.greetingMorning');
    if (h < 17) return t('dash.hero.greetingAfternoon');
    return t('dash.hero.greetingEvening');
  })();

  return (
    <div className="relative mx-4 mt-8 overflow-hidden border-b border-t-4 border-[#17243a] bg-[#17243a] sm:mx-8 lg:mx-12">
      <img src={HERO_IMAGE} alt="" className="absolute inset-0 h-full w-full object-cover opacity-55" />
      <div className="exec-hero-tint absolute inset-0" />
      <div className="exec-rise relative flex min-h-[360px] flex-col justify-between gap-8 p-6 text-[#f7f4ed] sm:p-10 lg:min-h-[420px] lg:p-12">
        <div>
          <span className="exec-label text-[#f7f4ed]/80">
            {activeView} · {format(new Date(), isFrench ? 'EEEE d MMMM yyyy' : 'EEEE, MMMM d, yyyy', { locale: dateLocale })}
          </span>
          <h1 className="exec-head mt-5 max-w-[900px] text-[38px] leading-[0.95] tracking-[-0.01em] sm:text-[54px] lg:text-[72px]">
            {greeting}, {firstName}
          </h1>
          <p className="mt-5 max-w-xl text-[13px] italic leading-relaxed text-[#f7f4ed]/75">✨ {inspiration}</p>
          {managerRegion && (
            <span className="exec-label mt-4 inline-block border border-[#f7f4ed]/40 px-2.5 py-1 text-[#f7f4ed]">{managerRegion} {t('dash.hero.region')}</span>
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
                {t(v.labelKey)}
              </button>
            ))}
          </div>

          {onNotificationClick && totalAlerts > 0 ? (
            <button
              type="button"
              onClick={onNotificationClick}
              title={t('dash.hero.pendingTitle', { pending: pendingCount, mentions: notificationsCount })}
              className="exec-btn flex items-center gap-2 lg:ml-auto"
            >
              <BellRing className="h-4 w-4" />
              <span>{totalAlerts}</span>
              {pendingCount > 0 && <span className="hidden md:inline">· {pendingCount} {t('dash.hero.approvals')}</span>}
              {notificationsCount > 0 && <span className="hidden md:inline">· {notificationsCount} {t('dash.hero.mentions')}</span>}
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