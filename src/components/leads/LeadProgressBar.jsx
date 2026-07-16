import React, { useState, useRef } from 'react';
import { CheckCircle2, Clock, Circle } from 'lucide-react';

const JOB_STAGES = [
  { label: 'Quote Sent', value: 'quote_sent', percent: 15, color: 'bg-blue-500' },
  { label: 'Sold', value: 'sold', percent: 25, color: 'bg-emerald-500' },
  { label: 'Payment 1 Verified', value: 'payment_1_verified', percent: 35, color: 'bg-emerald-600' },
  { label: 'Materials Ordered', value: 'materials_ordered', percent: 45, color: 'bg-blue-600' },
  { label: 'Scheduled', value: 'scheduled', percent: 55, color: 'bg-purple-500' },
  { label: 'Payment 2 Verified', value: 'payment_2_verified', percent: 65, color: 'bg-emerald-600' },
  { label: 'PM Reviewed', value: 'pm_reviewed', percent: 72, color: 'bg-amber-500' },
  { label: 'Materials Delivered', value: 'materials_delivered', percent: 80, color: 'bg-blue-700' },
  { label: 'Job Started', value: 'job_started', percent: 88, color: 'bg-amber-600' },
  { label: 'Payment 3 Verified', value: 'payment_3_verified', percent: 95, color: 'bg-emerald-600' },
  { label: 'Job Completed', value: 'completed', percent: 100, color: 'bg-emerald-700' },
];

const TIMELINE_STEPS = [
  { key: 'new_lead',      label: 'New Lead',            check: (l, q, r, mo) => true },
  { key: 'quote_sent',    label: 'Quote Sent',          check: (l, q, r, mo) => !!q && (q.status === 'Sent' || q.status === 'Sold' || q.status === 'Sold Paid in Full') },
  { key: 'sold',          label: 'Sold',                check: (l, q, r, mo) => !!q && (q.status === 'Sold' || q.status === 'Sold Paid in Full') },
  { key: 'p1_verified',   label: 'Payment 1 Verified',  check: (l, q, r, mo) => !!r?.payment_1_verified },
  { key: 'tent_call',     label: 'Tentative Start Call', check: (l, q, r, mo) => !!q?.called_tentative_start },
  { key: 'mat_ordered',   label: 'Materials Ordered',   check: (l, q, r, mo) => !!mo },
  { key: 'scheduled',     label: 'Scheduled',           check: (l, q, r, mo) => !!(q?.trade_start_dates && Object.keys(q.trade_start_dates).length > 0) },
  { key: 'p2_verified',   label: 'Payment 2 Verified',  check: (l, q, r, mo) => !!r?.payment_2_verified },
  { key: 'pm_reviewed',   label: 'PM Reviewed',         check: (l, q, r, mo) => q?.documentation_status === 'complete' },
  { key: 'mat_delivered', label: 'Materials Delivered', check: (l, q, r, mo) => !!mo?.materials_arrived_date },
  { key: 'job_started',   label: 'Job Started',         check: (l, q, r, mo) => {
    if (!q?.trade_start_dates) return false;
    return Object.values(q.trade_start_dates).some(d => d && new Date(d) < new Date());
  }},
  { key: 'p3_verified',   label: 'Payment 3 Verified',  check: (l, q, r, mo) => !!r?.payment_3_verified },
  { key: 'completed',     label: 'Job Completed',       check: (l, q, r, mo) => q?.status === 'Sold Paid in Full' },
];

const LOST_STATUSES = ['Lost', 'No Opportunity', 'Cancelled'];

function getProgress(lead, quote, report, materialOrder) {
  if (LOST_STATUSES.includes(lead?.status)) {
    return { percent: 0, stage: 'Lost', color: 'bg-slate-400' };
  }

  if (!quote) {
    switch (lead?.status) {
      case 'New':        return { percent: 5,  stage: 'New Lead',   color: 'bg-blue-400' };
      case 'In Progress':return { percent: 10, stage: 'In Progress',color: 'bg-amber-400' };
      case 'Pending':    return { percent: 12, stage: 'Pending',    color: 'bg-purple-400' };
      default:           return { percent: 5,  stage: 'New Lead',   color: 'bg-blue-400' };
    }
  }

  const quoteStatus = quote.status;

  if (quoteStatus === 'New' || quoteStatus === 'Pending') {
    return { percent: 12, stage: 'Quote Pending', color: 'bg-purple-400' };
  }
  if (quoteStatus === 'Sent') {
    return { percent: 15, stage: 'Quote Sent', color: 'bg-blue-500' };
  }
  if (quoteStatus === 'Sold Paid in Full') {
    return { percent: 100, stage: 'Job Completed', color: 'bg-emerald-700' };
  }
  if (quoteStatus === 'Sold' && !report?.payment_1_verified) {
    return { percent: 25, stage: 'Sold', color: 'bg-emerald-500' };
  }

  if (report?.payment_1_verified) {
    if (!materialOrder) return { percent: 35, stage: 'Payment 1 Verified', color: 'bg-emerald-600' };

    if (materialOrder.status === 'Incomplete' || !materialOrder.rough_vendor_order_date) {
      return { percent: 45, stage: 'Materials Ordered', color: 'bg-blue-600' };
    }

    const hasTradeSchedule = quote?.trade_start_dates && Object.keys(quote.trade_start_dates).length > 0;
    const isScheduled = hasTradeSchedule || quote?.scheduling_notified;

    if (!isScheduled) return { percent: 55, stage: 'Scheduled', color: 'bg-purple-500' };

    if (report?.payment_2_verified) {
      const pmReviewed = quote?.documentation_status === 'complete' ||
        (quote?.after_sold_notes && quote.after_sold_notes.toLowerCase().includes('reviewed'));

      if (!pmReviewed) return { percent: 72, stage: 'PM Reviewed', color: 'bg-amber-500' };

      if (!materialOrder?.materials_arrived_date) {
        return { percent: 80, stage: 'Materials Delivered', color: 'bg-blue-700' };
      }

      const jobStarted = hasTradeSchedule && Object.values(quote.trade_start_dates).some(date => new Date(date) < new Date());
      if (!jobStarted) return { percent: 88, stage: 'Job Started', color: 'bg-amber-600' };

      if (report?.payment_3_verified) return { percent: 95, stage: 'Payment 3 Verified', color: 'bg-emerald-600' };

      return { percent: 100, stage: 'Job Completed', color: 'bg-emerald-700' };
    }

    return { percent: 65, stage: 'Payment 2 Verified', color: 'bg-emerald-600' };
  }

  return { percent: 25, stage: 'Sold', color: 'bg-emerald-500' };
}

function StepsTooltip({ lead, quote, report, materialOrder, anchorRect }) {
  if (!anchorRect) return null;

  const tooltipWidth = 220;
  let left = anchorRect.left + anchorRect.width / 2 - tooltipWidth / 2;
  left = Math.max(8, Math.min(left, window.innerWidth - tooltipWidth - 8));
  const top = anchorRect.top - 8;

  return (
    <div
      className="fixed z-[9999] bg-popover border rounded-xl shadow-2xl p-3 pointer-events-none"
      style={{ left, top, width: tooltipWidth, transform: 'translateY(-100%)' }}
    >
      <p className="text-xs font-semibold text-foreground mb-2.5 uppercase tracking-wide">Job Timeline</p>
      <ul className="space-y-1.5">
        {TIMELINE_STEPS.map((step, idx) => {
          const done = step.check(lead, quote, report, materialOrder);
          const isCurrentStage = !done && TIMELINE_STEPS.slice(0, idx).every(s => s.check(lead, quote, report, materialOrder));
          return (
            <li key={step.key} className="flex items-start gap-2 text-xs">
              <span className="mt-0.5 shrink-0">
                {done
                  ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  : isCurrentStage
                    ? <Clock className="w-3.5 h-3.5 text-amber-500" />
                    : <Circle className="w-3.5 h-3.5 text-muted-foreground/30" />
                }
              </span>
              <span className={
                done ? 'text-muted-foreground line-through'
                : isCurrentStage ? 'text-amber-700 font-semibold'
                : 'text-muted-foreground/50'
              }>
                {step.label}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function LeadProgressBar({ lead, quote, report, materialOrder, schedulingData }) {
  const { percent, stage, color } = getProgress(lead, quote, report, materialOrder);
  const [anchorRect, setAnchorRect] = useState(null);
  const ref = useRef(null);

  const handleMouseEnter = () => {
    if (ref.current) setAnchorRect(ref.current.getBoundingClientRect());
  };
  const handleMouseLeave = () => setAnchorRect(null);

  return (
    <>
      <div
        ref={ref}
        className="space-y-1.5 cursor-help"
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
      >
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-muted-foreground">{stage}</span>
          <span className="text-muted-foreground">{percent}%</span>
        </div>
        <div className="relative h-2 bg-muted rounded-full overflow-hidden">
          <div
            className={`absolute left-0 top-0 h-full ${color} transition-all duration-500 ease-out`}
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
      {anchorRect && (
        <StepsTooltip
          lead={lead}
          quote={quote}
          report={report}
          materialOrder={materialOrder}
          anchorRect={anchorRect}
        />
      )}
    </>
  );
}