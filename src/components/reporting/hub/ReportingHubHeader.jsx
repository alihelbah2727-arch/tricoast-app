import React from 'react';
import { format } from 'date-fns';

const HERO_IMG = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/aa0f3b636_generated_9959dcd7.png';
const FONT_STACK = '"Avenir Next","Nunito","Segoe UI",system-ui,sans-serif';

/**
 * Reports hub header — the same photo-hero language as the other hubs: a
 * renovation photo under a dark gradient, the title lockup on the left and the
 * hub's own controls on a light rail to the right.
 */
export default function ReportingHubHeader({ actions, reportCount = 0, categoryCount = 0 }) {
  return (
    <div
      className="relative overflow-hidden rounded-[24px] shadow-[0_14px_38px_rgba(37,35,31,.16)] animate-rise"
      style={{ fontFamily: FONT_STACK }}
    >
      <img src={HERO_IMG} alt="" className="absolute inset-0 h-full w-full object-cover" />
      <div
        className="absolute inset-0"
        style={{ background: 'linear-gradient(96deg,rgba(24,30,32,.93) 0%,rgba(24,30,32,.76) 44%,rgba(24,30,32,.24) 100%)' }}
      />

      <div className="relative flex flex-wrap items-end justify-between gap-5 px-6 py-7 md:px-8 md:py-8">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#f35f20]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#f35f20]" /> Tri Coast OS
          </span>
          <h1 className="mt-2.5 text-[38px] md:text-[44px] leading-[1.03] font-extrabold tracking-[-.5px] text-white">
            Reports
          </h1>
          <p className="text-[15px] text-[#fdfaf4]/90 mt-1">
            Every company-wide figure and report, in one place — no hub hopping.
          </p>
          <p className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-white/70">
            <span>{format(new Date(), 'EEEE, MMMM d, yyyy')}</span>
            <span className="text-white/30">·</span>
            <span className="font-semibold text-white/90">
              {reportCount} reports in {categoryCount} categories
            </span>
          </p>
        </div>

        {actions && (
          <div className="flex items-center gap-2 rounded-[14px] bg-white/95 px-2 py-2 shadow-[0_8px_22px_rgba(24,30,32,.22)] ring-1 ring-white/50">
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}