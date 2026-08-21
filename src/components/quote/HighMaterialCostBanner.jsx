import React from 'react';
import { AlertTriangle } from 'lucide-react';

/**
 * Surfaces the material-cost ratio (materials as a % of the job subtotal) to the
 * sales rep right next to the materials section in the Quote Builder. Mirrors the
 * 30% threshold the finance "High Material Cost" alert uses, so the rep gets the
 * same early warning while building — before finance is auto-flagged on save.
 */
export default function HighMaterialCostBanner({ totals }) {
  if (!totals) return null;
  const materialTotal = totals.materialTotal || 0;
  const subtotal = totals.subtotal || 0;
  if (subtotal <= 0 || materialTotal <= 0) return null;

  const pct = (materialTotal / subtotal) * 100;
  const over = pct > 30;
  if (!over) return null;

  return (
    <div className="flex items-start gap-2 mb-3 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-red-800 text-sm">
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
      <div>
        <strong>Materials are {pct.toFixed(1)}% of this job's subtotal</strong> (${materialTotal.toFixed(2)} / ${subtotal.toFixed(2)}).
        <span className="block text-red-700/90 text-xs mt-0.5">
          Pricing leans too material-heavy — finance will be auto-flagged when this quote is saved as Sold. Consider adjusting material units/prices or the service scope.
        </span>
      </div>
    </div>
  );
}