import React from 'react';
import { formatCurrency, getCommissionForQuote } from '@/lib/quoteUtils';

/**
 * Sales rep commission for the quote being built. The Tub-to-Shower flat $250
 * floor is scoped to the eligible T2S line items; unrelated line items stay on
 * the ordinary percentage. Pass the quote and its live service/material line
 * items so the split is computed from the actual quote contents.
 */
export default function CommissionPanel({ quote, serviceItems = [], materialItems = [], slabs = [], salesRepRate = null }) {
  const { amount } = getCommissionForQuote(quote, serviceItems, materialItems, slabs, salesRepRate);
  return (
    <div className="bg-secondary/5 rounded-lg p-4 border border-secondary/10">
      <h4 className="text-sm font-semibold text-secondary mb-2">Sales Rep Commission</h4>
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">Commission Amount</span>
        <span className="font-semibold text-primary">{formatCurrency(amount)}</span>
      </div>
    </div>
  );
}