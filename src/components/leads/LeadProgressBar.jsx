import React from 'react';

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

const LOST_STATUSES = ['Lost', 'No Opportunity', 'Cancelled'];

export default function LeadProgressBar({ lead, quote, report, materialOrder, schedulingData }) {
  const getProgress = () => {
    // Lost statuses
    if (LOST_STATUSES.includes(lead?.status)) {
      return { percent: 0, stage: 'Lost', color: 'bg-slate-400' };
    }

    // No quote yet
    if (!quote) {
      switch (lead?.status) {
        case 'New':
          return { percent: 5, stage: 'New Lead', color: 'bg-blue-400' };
        case 'In Progress':
          return { percent: 10, stage: 'In Progress', color: 'bg-amber-400' };
        case 'Pending':
          return { percent: 12, stage: 'Pending', color: 'bg-purple-400' };
        default:
          return { percent: 5, stage: 'New Lead', color: 'bg-blue-400' };
      }
    }

    // Quote exists - track through full workflow
    const quoteStatus = quote.status;
    
    // Quote not yet sold
    if (quoteStatus === 'New' || quoteStatus === 'Pending') {
      return { percent: 12, stage: 'Quote Pending', color: 'bg-purple-400' };
    }
    if (quoteStatus === 'Sent') {
      return { percent: 15, stage: 'Quote Sent', color: 'bg-blue-500' };
    }
    if (quoteStatus === 'Sold') {
      // Sold but no payment 1 verified yet
      if (!report?.payment_1_verified) {
        return { percent: 25, stage: 'Sold', color: 'bg-emerald-500' };
      }
    }
    if (quoteStatus === 'Sold Paid in Full') {
      return { percent: 100, stage: 'Job Completed', color: 'bg-emerald-700' };
    }

    // Payment 1 verified
    if (report?.payment_1_verified) {
      // Check if materials ordered (material order exists)
      if (!materialOrder) {
        return { percent: 35, stage: 'Payment 1 Verified', color: 'bg-emerald-600' };
      }

      // Materials ordered
      if (materialOrder.status === 'Incomplete' || !materialOrder.rough_vendor_order_date) {
        return { percent: 45, stage: 'Materials Ordered', color: 'bg-blue-600' };
      }

      // Check scheduling (tentative or confirmed)
      const hasTradeSchedule = quote?.trade_start_dates && Object.keys(quote.trade_start_dates).length > 0;
      const isScheduled = hasTradeSchedule || quote?.scheduling_notified;
      
      if (!isScheduled) {
        return { percent: 55, stage: 'Scheduled', color: 'bg-purple-500' };
      }

      // Payment 2 verified
      if (report?.payment_2_verified) {
        // PM reviewed - check if rough materials reviewed
        const pmReviewed = quote?.documentation_status === 'complete' || 
                          (quote?.after_sold_notes && quote.after_sold_notes.toLowerCase().includes('reviewed'));
        
        if (!pmReviewed) {
          return { percent: 72, stage: 'PM Reviewed', color: 'bg-amber-500' };
        }

        // Materials delivered on site
        if (!materialOrder?.materials_arrived_date) {
          return { percent: 80, stage: 'Materials Delivered', color: 'bg-blue-700' };
        }

        // Job started - check if any trade start date is in the past
        const jobStarted = hasTradeSchedule && Object.values(quote.trade_start_dates).some(date => {
          return new Date(date) < new Date();
        });

        if (!jobStarted) {
          return { percent: 88, stage: 'Job Started', color: 'bg-amber-600' };
        }

        // Payment 3 verified
        if (report?.payment_3_verified) {
          return { percent: 95, stage: 'Payment 3 Verified', color: 'bg-emerald-600' };
        }

        // Job completed
        return { percent: 100, stage: 'Job Completed', color: 'bg-emerald-700' };
      }

      // Waiting for payment 2
      return { percent: 65, stage: 'Payment 2 Verified', color: 'bg-emerald-600' };
    }

    // Default to sold
    return { percent: 25, stage: 'Sold', color: 'bg-emerald-500' };
  };

  const { percent, stage, color } = getProgress();

  return (
    <div className="space-y-1.5">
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
  );
}