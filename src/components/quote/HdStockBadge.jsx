import React from 'react';

// Stock state returned by searchHomeDepotProduct for a homedepot.ca product.
const STYLES = {
  in_stock: { label: 'In stock', className: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  out_of_stock: { label: 'Out of stock', className: 'bg-red-100 text-red-700 border-red-200' },
  unknown: { label: 'Stock unknown', className: 'bg-muted text-muted-foreground border-border' },
};

/** Compact in-stock / out-of-stock pill shown on each Home Depot search result. */
export default function HdStockBadge({ availability }) {
  const style = STYLES[availability] || STYLES.unknown;
  return (
    <span className={`inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 rounded border ${style.className}`}>
      {style.label}
    </span>
  );
}