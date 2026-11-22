import React from 'react';
import { CheckCircle2, Undo2, Loader2 } from 'lucide-react';

/**
 * One-click "Mark as Paid" toggle for a single commission installment
 * (commission_paid_1/2/3). When the installment isn't fully paid yet, the
 * button sets commission_paid_X to the full commission share for this
 * milestone; when it's already fully paid, it clears it back to 0.
 */
export default function CommissionMarkPaidButton({
  commissionShare = 0,
  commissionPaid = 0,
  saving = false,
  disabled = false,
  onMarkPaid,
}) {
  if (commissionShare <= 0) return null;
  const fullyPaid = commissionPaid >= commissionShare - 0.005;

  return (
    <button
      type="button"
      disabled={saving || disabled}
      onClick={(e) => {
        e.stopPropagation();
        onMarkPaid(fullyPaid ? 0 : commissionShare);
      }}
      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold border transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
        fullyPaid
          ? 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
          : 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700'
      }`}
      title={fullyPaid ? 'Mark this commission installment as unpaid' : 'Mark this commission installment as paid'}
    >
      {saving ? (
        <Loader2 className="w-3 h-3 animate-spin" />
      ) : fullyPaid ? (
        <Undo2 className="w-3 h-3" />
      ) : (
        <CheckCircle2 className="w-3 h-3" />
      )}
      {fullyPaid ? 'Unmark' : 'Mark Paid'}
    </button>
  );
}