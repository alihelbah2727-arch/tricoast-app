import React from 'react';
import { Progress } from '@/components/ui/progress';

const STAGES = [
  { label: 'New', value: 'New', color: 'bg-blue-500' },
  { label: 'In Progress', value: 'In Progress', color: 'bg-amber-500' },
  { label: 'Pending', value: 'Pending', color: 'bg-purple-500' },
  { label: 'Sold', value: 'Sold', color: 'bg-emerald-500' },
  { label: 'Complete', value: 'Sold Paid in Full', color: 'bg-emerald-600' },
];

const LOST_STATUSES = ['Lost', 'No Opportunity', 'Cancelled'];

export default function LeadProgressBar({ lead, quote }) {
  const getProgress = () => {
    // Lost statuses
    if (LOST_STATUSES.includes(lead.status)) {
      return { percent: 0, stage: 'Lost', color: 'bg-slate-400' };
    }

    // No quote yet - based on lead status
    if (!quote) {
      switch (lead.status) {
        case 'New':
          return { percent: 10, stage: 'New', color: 'bg-blue-500' };
        case 'In Progress':
          return { percent: 25, stage: 'In Progress', color: 'bg-amber-500' };
        case 'Pending':
          return { percent: 40, stage: 'Pending', color: 'bg-purple-500' };
        case 'Sold':
          return { percent: 50, stage: 'Sold', color: 'bg-emerald-500' };
        default:
          return { percent: 10, stage: 'New', color: 'bg-blue-500' };
      }
    }

    // Has quote - progress based on quote status
    switch (quote.status) {
      case 'New':
      case 'Pending':
        return { percent: 30, stage: 'Quote Pending', color: 'bg-purple-500' };
      case 'Sent':
        return { percent: 45, stage: 'Quote Sent', color: 'bg-blue-500' };
      case 'Sold':
        return { percent: 70, stage: 'Sold', color: 'bg-emerald-500' };
      case 'Sold Paid in Full':
        return { percent: 100, stage: 'Complete', color: 'bg-emerald-600' };
      case 'Merged':
      case 'Cancelled':
        return { percent: 50, stage: quote.status, color: 'bg-slate-400' };
      default:
        return { percent: 30, stage: 'In Progress', color: 'bg-amber-500' };
    }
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