import React from 'react';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { formatCurrency } from '@/lib/quoteUtils';

export default function SalesRepQuoteSummary({ totals, commission, quote, setQuote, readOnly = false }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between pb-3 border-b">
        <div className="flex items-center gap-2">
          <Switch
            checked={quote?.condo_charge_enabled || false}
            onCheckedChange={v => !readOnly && setQuote && setQuote(p => ({ ...p, condo_charge_enabled: v }))}
            disabled={readOnly}
          />
          <Label className="text-sm">10% Condo Charge</Label>
        </div>
        <span className="text-sm font-medium">{formatCurrency(totals.condoCharge)}</span>
      </div>
      <div className="flex justify-between items-center pb-4 border-b">
        <span className="text-sm text-muted-foreground">Subtotal (+HST)</span>
        <span className="text-lg font-semibold">{formatCurrency(totals.subtotal)}</span>
      </div>
      <div className="flex justify-between items-center pb-4 border-b border-primary/30">
        <span className="text-sm font-semibold">Total Cost (After Tax)</span>
        <span className="text-xl font-bold text-primary">{formatCurrency(totals.total)}</span>
      </div>
      <div className="flex justify-between items-center pt-2">
        <span className="text-sm text-muted-foreground">Home Depot Project Loan (Monthly)</span>
        <span className="text-lg font-semibold">{formatCurrency(totals.monthlyLoan)}</span>
      </div>

    </div>
  );
}