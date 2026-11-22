import React from 'react';
import { renovationTotals } from '@/lib/quoteSectionTotals';
import { formatCurrency } from '@/lib/quoteUtils';

/**
 * The per-renovation price rows for a signed contract, shown on the Signed
 * Contracts screen. A contract covering one renovation has nothing to split, so
 * it says so instead of printing a single row that repeats its total.
 */
export default function RenovationTotalsBreakdown({ quote, services = [], materials = [], sourceQuotes = [], loading = false }) {
  if (loading) {
    return <p className="text-xs text-muted-foreground py-1">Loading renovation totals…</p>;
  }
  const rows = renovationTotals({ services, materials, sourceQuotes, quote });
  if (!rows.length) {
    return <p className="text-xs text-muted-foreground">Single-renovation contract — the total covers one renovation.</p>;
  }
  return (
    <div className="space-y-1 max-w-sm">
      {rows.map(r => (
        <div key={r.key} className="flex items-center justify-between gap-6 text-xs">
          <span className="text-muted-foreground">{r.label}</span>
          <span className="font-semibold">{formatCurrency(r.total)}</span>
        </div>
      ))}
    </div>
  );
}