import React from 'react';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { formatCurrency } from '@/lib/quoteUtils';

export default function CalculationsPanel({ totals, quote, setQuote, report = {}, serviceItems = [], readOnly = false }) {
  const taxLabel = quote.region === 'British Columbia' ? 'GST' : 'HST';
  return (
    <div className="space-y-3">
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">Services Total</span>
        <span className="font-medium">{formatCurrency(totals.serviceTotal)}</span>
      </div>
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">Materials (×1.55 markup)</span>
        <span className="font-medium">{formatCurrency(totals.materialTotal)}</span>
      </div>
      {totals.afsDifference > 0 && (
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">AFS Difference</span>
          <span className="font-medium">{formatCurrency(totals.afsDifference)}</span>
        </div>
      )}

      <div className="border-t pt-3">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <Switch
              checked={quote.management_fee_enabled || false}
              onCheckedChange={v => !readOnly && setQuote(p => ({ ...p, management_fee_enabled: v }))}
              disabled={readOnly}
            />
            <Label className="text-sm">25% Management Fee</Label>
          </div>
          <span className="text-sm font-medium">{formatCurrency(totals.managementFee)}</span>
        </div>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Switch
              checked={quote.condo_charge_enabled || false}
              onCheckedChange={v => !readOnly && setQuote(p => ({ ...p, condo_charge_enabled: v }))}
              disabled={readOnly}
            />
            <Label className="text-sm">10% Condo Charge (on scope labour)</Label>
          </div>
          {totals.condoCharge > 0 && (
            <span className="text-sm font-medium">{formatCurrency(totals.condoCharge)}</span>
          )}
        </div>
      </div>

      <div className="border-t pt-3 flex justify-between text-sm">
        <span className="text-muted-foreground">Subtotal (+{taxLabel})</span>
        <span className="font-semibold">{formatCurrency(totals.subtotal)}</span>
      </div>

      <div className="border-t pt-3 flex justify-between">
        <span className="text-lg font-bold">Total</span>
        <span className="text-lg font-bold text-primary">{formatCurrency(totals.total)}</span>
      </div>

      <div className="bg-muted/50 rounded-lg p-3 space-y-2">
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">Monthly Loan (2.33%)</span>
          <span className="font-medium">{formatCurrency(totals.monthlyLoan)}</span>
        </div>
      </div>

      {/* Overall Profit Margin */}
      {(() => {
        const totalScopeCosts = serviceItems.reduce((sum, item) => {
          return sum + Object.values(item.scope_labour_prices || {}).reduce((s, v) => s + (v || 0), 0) * (item.quantity || 1);
        }, 0);
        const profit = totals.subtotal - totalScopeCosts;
        const margin = totals.subtotal > 0 ? (profit / totals.subtotal) * 100 : null;
        const marginColor = margin === null ? 'text-muted-foreground' : margin >= 30 ? 'text-emerald-600' : margin >= 15 ? 'text-amber-600' : 'text-red-500';
        return (
          <div className="border-t pt-3 space-y-1">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Est. Profit</span>
              <span className="font-medium">{formatCurrency(profit)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="font-semibold">Overall Margin</span>
              <span className={`font-bold text-base ${marginColor}`}>{margin !== null ? `${margin.toFixed(1)}%` : '—'}</span>
            </div>
          </div>
        );
      })()}
    </div>
  );
}