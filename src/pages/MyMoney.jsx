import React from 'react';
import CommissionTracker from '@/components/sales/CommissionTracker';

// New UI: the consultant's money in one place — what they sold, the commission on it,
// what they can bill now, and the per-job billing list.
export default function MyMoney() {
  return (
    <div className="w-full space-y-4" data-testid="my-money">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Commission</h1>
      </div>
      <CommissionTracker mode="money" />
    </div>
  );
}
