import React, { useState, useEffect } from 'react';
import { formatCurrency } from '@/lib/quoteUtils';
import { Button } from '@/components/ui/button';
import { Wallet, CheckCircle2, XCircle, BadgeCheck, Ban } from 'lucide-react';

/**
 * Finance-only right action column for a Payment Summary row.
 * - Mark Paid in Full + Cancel Job (existing behaviour).
 * - Inline commission % input (commission_percent on Quote) that recomputes
 *   commission_amount = round(subtotal * percent / 100) on save (pre-tax).
 * - Running subtotal of per-installment consultant payouts vs commission amount.
 * - Keeps the existing whole-job Mark Consultant Paid toggle intact.
 */
export default function ConsultantCommissionPanel({
  row,
  savingPercent,
  savingPayout,
  markingPaidId,
  markingConsultantPaidId,
  cancelling,
  onMarkPaidInFull,
  onOpenCancel,
  onPercentChange,
  onToggleConsultantPaid,
}) {
  const [percent, setPercent] = useState(String(row.commissionPercent || ''));

  useEffect(() => {
    setPercent(row.commissionPercent ? String(row.commissionPercent) : '');
  }, [row.commissionPercent]);

  const committedTotal = row.commissionPaid1 + row.commissionPaid2 + row.commissionPaid3;

  const commitPercent = () => {
    const n = parseFloat(percent);
    const cleaned = isNaN(n) ? 0 : Math.max(0, Math.round(n * 100) / 100);
    if (cleaned !== (row.commissionPercent || 0)) onPercentChange(cleaned);
  };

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
        onClick={onOpenCancel}
      >
        <Ban className="w-3.5 h-3.5" />
        Cancel Job
      </Button>

      {/* Commission % + amount row */}
      <div className="flex items-center gap-1.5 justify-end mt-1">
        <span className="text-[10px] text-muted-foreground">Commission</span>
        <div className="relative">
          <input
            type="number"
            min="0"
            step="0.01"
            value={percent}
            onChange={(e) => setPercent(e.target.value)}
            onBlur={commitPercent}
            onKeyDown={(e) => { if (e.key === 'Enter') e.target.blur(); }}
            disabled={savingPercent}
            placeholder="0"
            className="h-7 w-16 pl-2 pr-4 text-xs rounded border border-input bg-background focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-50 text-right"
          />
          <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground pointer-events-none">%</span>
        </div>
        <span className="text-xs font-semibold text-foreground w-16 text-right">
          {formatCurrency(row.commissionAmount)}
        </span>
      </div>

      {/* Running subtotal */}
      <div className="text-[10px] text-muted-foreground text-right">
        Consultant paid <span className="font-semibold text-foreground">{formatCurrency(committedTotal)}</span> of {formatCurrency(row.commissionAmount)}
        {(savingPercent || savingPayout) && <span className="ml-1 text-primary">saving…</span>}
      </div>

      {/* Existing whole-job consultant paid toggle */}
      {row.consultantPaid ? (
        <div className="flex items-center gap-1.5 flex-wrap justify-end">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="w-3 h-3" /> Consultant Paid
          </span>
          {row.consultantPaidDate && <span className="text-[10px] text-muted-foreground">{row.consultantPaidDate}</span>}
          <button
            title="Undo consultant paid"
            onClick={onToggleConsultantPaid}
            disabled={markingConsultantPaidId === row.id}
            className="text-muted-foreground hover:text-destructive transition-colors"
          >
            <XCircle className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2 justify-end">
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs gap-1 text-purple-700 border-purple-300 hover:bg-purple-50"
            disabled={markingConsultantPaidId === row.id}
            onClick={onToggleConsultantPaid}
          >
            <Wallet className="w-3.5 h-3.5" />
            Mark Consultant Paid
          </Button>
        </div>
      )}
    </div>
  );
}