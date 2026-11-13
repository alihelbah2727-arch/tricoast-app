import React from 'react';
import { format } from 'date-fns';

const HERO_IMG = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/829afe2b0_generated_image.png';
const FONT_STACK = '"Avenir Next","Nunito","Segoe UI",system-ui,sans-serif';

/**
 * Subcontractor Hub header — the same photo-hero band as the Scheduling Hub so
 * both hubs read as one system: renovation photo under a dark gradient, the
 * title lockup and live counts on the left and the hub's own actions (passed in
 * via `actions`) on a light rail right. Presentation only.
 */
export default function SubcontractorHubHeader({
  contractorName,
  activeCount = 0,
  completedCount = 0,
  pendingCount = 0,
  actions,
}) {
  return (
    <div
      className="relative overflow-hidden rounded-[24px] shadow-[0_10px_26px_rgba(37,35,31,.14)] animate-rise"
      style={{ fontFamily: FONT_STACK }}
    >
      <img src={HERO_IMG} alt="" className="absolute inset-0 h-full w-full object-cover" />
      <div
        className="absolute inset-0"
        style={{ background: 'linear-gradient(96deg,rgba(24,30,32,.92) 0%,rgba(24,30,32,.74) 44%,rgba(24,30,32,.24) 100%)' }}
      />

      <div className="relative flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 md:px-6 md:py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#f35f20]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#f35f20]" /> Tri Coast OS
            </span>
            <span className="text-white/25">·</span>
            <h1 className="text-[22px] md:text-[26px] leading-tight font-extrabold tracking-[-.4px] text-white">Subcontractor Hub</h1>
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-[#fdfaf4]/85">
            <span>{contractorName ? `${contractorName} — every job assigned to you, in one tree.` : 'Every job assigned to you, in one tree.'}</span>
            <span className="text-white/25">·</span>
            <span className="text-xs text-white/65">{format(new Date(), 'EEE, MMM d, yyyy')}</span>
            <span className="text-white/25">·</span>
            <span className="text-xs font-semibold text-white/90">{activeCount} active</span>
            {completedCount > 0 && (
              <>
                <span className="text-white/25">·</span>
                <span className="text-xs text-white/65">{completedCount} completed</span>
              </>
            )}
            {pendingCount > 0 && (
              <>
                <span className="text-white/25">·</span>
                <span className="text-xs font-semibold text-amber-200">{pendingCount} awaiting your acceptance</span>
              </>
            )}
          </p>
        </div>

        {actions && (
          <div className="flex items-center gap-1.5 rounded-[12px] bg-white/95 px-1.5 py-1.5 shadow-[0_6px_16px_rgba(24,30,32,.2)] ring-1 ring-white/50">
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}