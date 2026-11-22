import React, { useState, useRef } from 'react';
import { CheckCircle2, Clock, Circle } from 'lucide-react';

const TIMELINE_STEPS = [
  {
    key: 'lead_created',
    label: 'Lead Created',
    check: (l, q, r, mo, od) => true,
    date:  (l, q, r, mo, od) => l?.date_lead_captured || l?.created_date || null,
  },
  {
    key: 'in_progress',
    label: 'In Progress',
    check: (l, q, r, mo, od) => true,
    date:  (l, q, r, mo, od) => null,
  },
  {
    key: 'site_visit',
    label: 'Site Visit Date',
    check: (l, q, r, mo, od) => !!(l?.site_visit_date),
    date:  (l, q, r, mo, od) => l?.site_visit_date || null,
  },
  {
    key: 'quote_created',
    label: 'Quote Created',
    check: (l, q, r, mo, od) => !!q,
    date:  (l, q, r, mo, od) => q?.quote_date || null,
  },
  {
    key: 'rep_signed',
    label: 'Rep Signature',
    check: (l, q, r, mo, od) => !!q?.rep_signature,
    date:  (l, q, r, mo, od) => q?.rep_signature_date || null,
  },
  {
    key: 'contract_signed',
    label: 'Contract Signed',
    check: (l, q, r, mo, od) => !!(q?.customer_signature_date || q?.customer_signature),
    date:  (l, q, r, mo, od) => q?.customer_signature_date || null,
  },
  {
    key: 'p1_verified',
    label: 'Payment 1 Verified',
    check: (l, q, r, mo, od) => !!r?.payment_1_verified,
    date:  (l, q, r, mo, od) => r?.payment_1_date || null,
  },
  {
    key: 'rough_materials_generated',
    label: 'Rough Materials Generated',
    check: (l, q, r, mo, od) => !!r?.payment_1_verified,
    date:  (l, q, r, mo, od) => null,
  },
  {
    key: 'rough_materials_sent',
    label: 'Sent to PM for Approval',
    check: (l, q, r, mo, od) => !!r?.payment_1_verified && !!q?.project_manager_email,
    date:  (l, q, r, mo, od) => null,
  },
  {
    key: 'tentative_called',
    label: 'Tentative Start Called',
    check: (l, q, r, mo, od) => !!q?.called_tentative_start,
    date:  (l, q, r, mo, od) => null,
  },
  {
    key: 'trade_scheduled',
    label: 'Tentative Dates Scheduled',
    check: (l, q, r, mo, od) => !!(q?.trade_start_dates && Object.values(q.trade_start_dates).some(v => v)),
    date:  (l, q, r, mo, od) => {
      if (!q?.trade_start_dates) return null;
      const dates = Object.values(q.trade_start_dates).filter(Boolean).sort();
      return dates[0] || null;
    },
  },
  {
    key: 'subcontractor_approved',
    label: 'Job Approved by Subcontractor',
    check: (l, q, r, mo, od) => !!q?.job_accepted_by_contractor,
    date:  (l, q, r, mo, od) => q?.job_accepted_at || null,
  },
  {
    key: 'online_materials_ordered',
    label: 'Online Materials Ordered',
    check: (l, q, r, mo, od) => !!(od && od[q?.id]),
    date:  (l, q, r, mo, od) => (od && od[q?.id]) || null,
  },
  {
    key: 'confirmed_called',
    label: 'Start Date Confirmed',
    check: (l, q, r, mo, od) => !!q?.called_confirmed_start,
    date:  (l, q, r, mo, od) => null,
  },
  {
    key: 'materials_onsite',
    label: 'Materials On-Site',
    check: (l, q, r, mo, od) => !!q?.materials_completion_notified || !!mo?.materials_arrived_date,
    date:  (l, q, r, mo, od) => mo?.materials_arrived_date || null,
  },
  {
    key: 'p2_verified',
    label: 'Payment 2 Verified',
    check: (l, q, r, mo, od) => !!r?.payment_2_verified,
    date:  (l, q, r, mo, od) => r?.payment_2_date || null,
  },
  {
    key: 'p3_paid_in_full',
    label: 'Payment 3 / Paid in Full',
    check: (l, q, r, mo, od) => !!r?.payment_3_verified || q?.status === 'Sold Paid in Full',
    date:  (l, q, r, mo, od) => r?.payment_3_date || null,
  },
  {
    key: 'completed',
    label: 'Completed',
    check: (l, q, r, mo, od) => q?.status === 'Sold Paid in Full' && q?.documentation_status === 'complete',
    date:  (l, q, r, mo, od) => null,
  },
  {
    key: 'voc',
    label: 'VOC',
    check: (l, q, r, mo, od) => q?.voc_review_status === 'approved' || q?.voc_review_status === 'declined',
    date:  (l, q, r, mo, od) => q?.voc_review_responded_at || null,
  },
];

const LOST_STATUSES = ['Lost', 'No Opportunity', 'Cancelled'];

function getProgress(lead, quote, report, materialOrder) {
  if (LOST_STATUSES.includes(lead?.status)) {
    return { percent: 0, stage: 'Lost', color: 'bg-slate-400' };
  }

  // Walk through steps in order and find the furthest completed one
  const steps = [
    { percent: 8,   stage: 'In Progress',              color: 'bg-blue-400',    check: () => true },
    { percent: 16,  stage: 'Site Visit Date',           color: 'bg-blue-500',    check: () => !!lead?.site_visit_date },
    { percent: 24,  stage: 'Quote Created',             color: 'bg-purple-400',  check: () => !!quote },
    { percent: 32,  stage: 'Contract Signed',           color: 'bg-cyan-500',    check: () => !!(quote?.customer_signature_date || quote?.customer_signature) },
    { percent: 40,  stage: 'Payment 1 Verified',        color: 'bg-teal-500',    check: () => !!report?.payment_1_verified },
    { percent: 48,  stage: 'Materials Ordered',          color: 'bg-cyan-500',    check: () => !!materialOrder?.order_date || !!materialOrder?.finished_vendor_order_date || !!materialOrder?.rough_vendor_order_date },
    { percent: 55,  stage: 'Tentative Start Called',    color: 'bg-indigo-400',  check: () => !!quote?.called_tentative_start },
    { percent: 62,  stage: 'Tentative Dates Scheduled', color: 'bg-indigo-500',  check: () => !!(quote?.trade_start_dates && Object.values(quote.trade_start_dates).some(v => v)) },
    { percent: 68,  stage: 'Start Date Confirmed',      color: 'bg-indigo-600',  check: () => !!quote?.called_confirmed_start },
    { percent: 75,  stage: 'Materials On-Site',         color: 'bg-blue-600',    check: () => !!quote?.materials_completion_notified || !!materialOrder?.materials_arrived_date },
    { percent: 80,  stage: 'Actioned / In Progress',    color: 'bg-violet-400',  check: () => !!quote?.scheduling_notified },
    { percent: 88,  stage: 'Payment 2 Verified',        color: 'bg-purple-500',  check: () => !!report?.payment_2_verified },
    { percent: 92,  stage: 'Payment 3 Verified',        color: 'bg-emerald-500', check: () => !!report?.payment_3_verified },
    { percent: 96,  stage: 'Paid in Full',              color: 'bg-emerald-600', check: () => quote?.status === 'Sold Paid in Full' },
    { percent: 100, stage: 'VOC',                       color: 'bg-teal-600',    check: () => quote?.voc_review_status === 'approved' || quote?.voc_review_status === 'declined' },
  ];

  let result = steps[0];
  for (const step of steps) {
    if (step.check()) result = step;
    else break;
  }
  return result;
}

function fmt(dateStr) {
  if (!dateStr) return null;
  try { return new Date(dateStr).toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' }); }
  catch { return null; }
}

function StepsTooltip({ lead, quote, report, materialOrder, onlineOrderDateByQuote, anchorRect }) {
  if (!anchorRect) return null;

  const tooltipWidth = 240;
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
          const done = step.check(lead, quote, report, materialOrder, onlineOrderDateByQuote);
          const isCurrentStage = !done && TIMELINE_STEPS.slice(0, idx).every(s => s.check(lead, quote, report, materialOrder, onlineOrderDateByQuote));
          const dateStr = done ? fmt(step.date(lead, quote, report, materialOrder, onlineOrderDateByQuote)) : null;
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
              <span className="flex-1">
                <span className={
                  done ? 'text-muted-foreground line-through'
                  : isCurrentStage ? 'text-amber-700 font-semibold'
                  : 'text-muted-foreground/50'
                }>
                  {step.label}
                </span>
                {dateStr && (
                  <span className="block text-[10px] text-emerald-600 font-medium mt-0.5">{dateStr}</span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function LeadProgressBar({ lead, quote, report, materialOrder, onlineOrderDateByQuote = {}, schedulingData }) {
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
          onlineOrderDateByQuote={onlineOrderDateByQuote}
          anchorRect={anchorRect}
        />
      )}
    </>
  );
}