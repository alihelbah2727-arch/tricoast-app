import React from 'react';
import { formatCurrency } from '@/lib/quoteUtils';

export default function SalesRepQuoteSummary({ totals, commission }) {
  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center pb-4 border-b">
        <span className="text-sm text-muted-foreground">Subtotal</span>
        <span className="text-lg font-semibold">{formatCurrency(totals.subtotal)}</span>
      </div>
      <div className="flex justify-between items-center pb-4 border-b">
        <span className="text-sm text-muted-foreground">Tax</span>
        <span className="text-lg font-semibold">{formatCurrency(totals.taxAmount)}</span>
      </div>
      <div className="flex justify-between items-center pb-4 border-b border-primary/30">
        <span className="text-sm font-semibold">Total Cost (After Tax)</span>
        <span className="text-xl font-bold text-primary">{formatCurrency(totals.total)}</span>
      </div>
      <div className="flex justify-between items-center pt-2">
        <span className="text-sm text-muted-foreground">Home Depot Project Loan (Monthly)</span>
        <span className="text-lg font-semibold">{formatCurrency(totals.monthlyLoan)}</span>
      </div>
      <div className="flex justify-between items-center pt-2 border-t mt-4">
        <span className="text-sm text-muted-foreground">Sales Rep Commission</span>
        <span className="text-lg font-semibold text-primary">{formatCurrency(commission?.amount || 0)}</span>
      </div>
    </div>
  );
}