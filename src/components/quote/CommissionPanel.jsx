import React from 'react';
import { formatCurrency, getCommission } from '@/lib/quoteUtils';

export default function CommissionPanel({ total, subtotal, renovationType }) {
  const { amount } = getCommission(total, [], null, subtotal, 0, renovationType);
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