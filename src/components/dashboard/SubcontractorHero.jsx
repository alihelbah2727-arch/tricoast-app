import React from 'react';
import { format } from 'date-fns';
import { BookOpen } from 'lucide-react';

const HERO_IMAGE = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/c66ca7fc9_generated_317fc7bb.jpg';

/**
 * Subcontractor welcome header — same executive treatment as the standard
 * dashboard hero (navy band, cream type, orange accent), carrying only the
 * subcontractor's own welcome copy and Hub Manual control.
 */
export default function SubcontractorHero({ name, jobCount, pendingCount, onOpenManual }) {
  return (
    <div className="relative overflow-hidden border-b border-t-4 border-[#17243a] bg-[#17243a]">
      <img src={HERO_IMAGE} alt="" className="absolute inset-0 h-full w-full object-cover opacity-45" />
      <div className="exec-hero-tint absolute inset-0" />
      <div className="exec-rise relative flex flex-col justify-between gap-7 p-6 text-[#f7f4ed] sm:p-10">
        <div>
          <span className="exec-label text-[#f7f4ed]/80">
            Subcontractor Hub · {format(new Date(), 'EEEE, MMMM d, yyyy')}
          </span>
          <h1 className="exec-head mt-5 max-w-[900px] text-[32px] leading-[0.98] tracking-[-0.01em] sm:text-[46px] lg:text-[56px]">
            Welcome back, {name}
          </h1>
          {jobCount != null && (
            <p className="mt-4 max-w-xl text-[13px] leading-relaxed text-[#f7f4ed]/75">
              {jobCount} active job{jobCount !== 1 ? 's' : ''} assigned to you
              {pendingCount > 0 && ` · ${pendingCount} pending acceptance`}
            </p>
          )}
        </div>

        {onOpenManual && (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onOpenManual}
              title="What does everything on this page mean?"
              className="exec-btn inline-flex items-center gap-2"
            >
              <BookOpen className="h-4 w-4" /> Hub Manual
            </button>
          </div>
        )}
      </div>
    </div>
  );
}