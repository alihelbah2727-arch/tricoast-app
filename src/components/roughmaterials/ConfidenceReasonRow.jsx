import React from 'react';

// Confidence styling + derivation, mirroring the ConfidenceBadge pattern in
// RoughMaterialDetail.jsx so the PM's editable modal and the detail view show
// the same grade for the same item.

const CONF_STYLES = {
  high: { cls: 'bg-emerald-100 text-emerald-700', dot: 'bg-emerald-500', label: 'High' },
  medium: { cls: 'bg-amber-100 text-amber-700', dot: 'bg-amber-500', label: 'Med' },
  low: { cls: 'bg-red-100 text-red-700', dot: 'bg-red-500', label: 'Low' },
};

const DEFAULT_REASON = {
  high: 'Workbook-validated SKU + scope-calculated quantity',
  medium: 'SKU present but price web-looked-up or quantity approximate',
  low: 'SKU missing / price not found or dimension inferred — flagged for review',
};

function deriveConfidence(item) {
  const price = Number(item.unit_price) || 0;
  const sku = String(item.sku || '').trim();
  const qty = (Number(item.store_qty) || 0) + (Number(item.shop_qty) || 0);
  const notes = String(item.notes || '').toUpperCase();
  const guessed = /GUESS|INFERRED|PHOTO|ASSUMED|ESTIMAT|UNVERIFIED|SKU REQUIRED|PRICE NOT FOUND/.test(notes);
  if (guessed || !sku) return 'low';
  if (price <= 0 || qty <= 0) return 'medium';
  return 'high';
}

// A full-width row that sits directly beneath a rough material line and shows
// the advisor's confidence grade + the reasoning behind it. Renders as a <tr>.
export default function ConfidenceReasonRow({ item, colSpan = 8 }) {
  const conf = item.confidence && CONF_STYLES[item.confidence] ? item.confidence : deriveConfidence(item);
  const s = CONF_STYLES[conf];
  const reason = (item.confidence_reason && item.confidence_reason.trim()) || DEFAULT_REASON[conf];
  return (
    <tr className="border-b border-border/30 bg-muted/5">
      <td colSpan={colSpan} className="py-1 px-2">
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold ${s.cls}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
            {s.label}
          </span>
          <span className="truncate">{reason}</span>
        </div>
      </td>
    </tr>
  );
}