import React from 'react';
import { AlertTriangle } from 'lucide-react';

/**
 * Surfaces the NET material-cost ratio (raw material cost as a % of the job
 * subtotal, before the 55% retail markup) to the sales rep right next to the
 * materials section in the Quote Builder. Mirrors the 30% threshold the finance
 * "High Material Cost" alert uses (which flags on net cost, not retail), so the
 * rep gets the same early warning while building — before finance is auto-flagged
 * on save.
 */
export default function HighMaterialCostBanner({ totals }) {
  if (!totals) return null;
  const netMaterialCost = totals.rawMaterialTotal || 0;
  const subtotal = totals.subtotal || 0;
  if (subtotal <= 0 || netMaterialCost <= 0) return null;

  const pct = (netMaterialCost / subtotal) * 100;
  const over = pct > 30;
  if (!over) return null;

  return (
    <div className="flex items-start gap-2 mb-3 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-red-800 text-sm">
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
      <div>
        <strong>Net material cost is {pct.toFixed(1)}% of this job's subtotal</strong> (${netMaterialCost.toFixed(2)} / ${subtotal.toFixed(2)}).
        <span className="block text-red-700/90 text-xs mt-0.5">
          Pricing leans too material-heavy — finance will be auto-flagged when this quote is saved as Sold. Consider adjusting material units/prices or the service scope.
        </span>
      </div>
    </div>
  );
}