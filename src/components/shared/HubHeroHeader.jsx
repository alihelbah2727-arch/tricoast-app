import React from 'react';
import { format } from 'date-fns';

const FONT_STACK = '"Avenir Next","Nunito","Segoe UI",system-ui,sans-serif';

/**
 * Shared hub header — the same warm photo-hero language as the Sales and
 * Scheduling pages: a themed photo under a dark gradient, the page title lockup
 * on the left, a small stat line, and the hub's own controls on a light rail.
 * Purely presentation; every control it hosts comes from the hub itself.
 *
 * props.image   — the hero photo URL (exact asset, never recolored)
 * props.counts  — optional [{ label, value }] shown after the date
 * props.actions — optional nodes rendered in the white rail on the right
 */
export default function HubHeroHeader({ image, alt = '', eyebrow = 'Tri Coast OS', title, subtitle, counts = [], actions }) {
  return (
    <div
      className="relative overflow-hidden rounded-[24px] shadow-[0_14px_38px_rgba(37,35,31,.16)] mb-5 animate-rise"
      style={{ fontFamily: FONT_STACK }}
    >
      <img src={image} alt={alt} className="absolute inset-0 h-full w-full object-cover" />
      <div
        className="absolute inset-0"
        style={{ background: 'linear-gradient(96deg,rgba(24,30,32,.92) 0%,rgba(24,30,32,.74) 44%,rgba(24,30,32,.24) 100%)' }}
      />

      <div className="relative flex flex-wrap items-end justify-between gap-5 px-6 py-7 md:px-8 md:py-8">
        <div className="min-w-0">
          <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#f35f20]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#f35f20]" /> {eyebrow}
          </span>
          <h1 className="mt-2.5 text-[38px] md:text-[44px] leading-[1.03] font-extrabold tracking-[-.5px] text-white">{title}</h1>
          {subtitle && <p className="text-[15px] text-[#fdfaf4]/90 mt-1">{subtitle}</p>}
          <p className="mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-white/70">
            <span>{format(new Date(), 'EEEE, MMMM d, yyyy')}</span>
            {counts.filter(Boolean).map((c, i) => (
              <React.Fragment key={c.label ?? i}>
                <span className="text-white/30">·</span>
                <span>{c.value} {c.label}</span>
              </React.Fragment>
            ))}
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