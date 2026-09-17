import React from 'react';
import { Button } from '@/components/ui/button';
import { BadgeCheck, Ban } from 'lucide-react';

/**
 * Finance-only right action column for a Payment Summary row.
 * Commission payout actions (commission %, per-installment payouts, consultant
 * paid toggle) now live in Reporting → Commissions → Detailed Breakdown, so
 * only the job-status actions remain here.
 */
export default function ConsultantCommissionPanel({
  row,
  markingPaidId,
  cancelling,
  onMarkPaidInFull,
  onOpenCancel,
}) {
  return (
    <div className="flex flex-col gap-1.5 items-end justify-end self-end shrink-0 border-l pl-3 ml-1">
      {row.status === 'Sold' && (
        <Button
          size="sm"
          variant="outline"
          className="h-7 text-xs gap-1 text-emerald-700 border-emerald-300 hover:bg-emerald-50"
          disabled={markingPaidId === row.id}
          onClick={onMarkPaidInFull}
        >
          <BadgeCheck className="w-3.5 h-3.5" />
          Paid in Full
        </Button>
      )}
      <Button
        size="sm"
        variant="outline"
        className="h-7 text-xs gap-1 text-red-600 border-red-300 hover:bg-red-50"
        disabled={cancelling}
        onClick={onOpenCancel}
      >
        <Ban className="w-3.5 h-3.5" />
        Cancel Job
      </Button>
    </div>
  );
}