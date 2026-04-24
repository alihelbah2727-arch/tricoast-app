import React from 'react';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatCurrency } from '@/lib/quoteUtils';

export default function CalculationsPanel({ totals, quote, setQuote }) {
  return (
    <div className="space-y-3">
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">Services Total</span>
        <span className="font-medium">{formatCurrency(totals.serviceTotal)}</span>
      </div>
      <div className="flex justify-between text-sm">
        <span className="text-muted-foreground">Materials Total</span>
        <span className="font-medium">{formatCurrency(totals.materialTotal)}</span>
      </div>

      <div className="border-t pt-3">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <Switch
              checked={quote.management_fee_enabled || false}
              onCheckedChange={v => setQuote(p => ({ ...p, management_fee_enabled: v }))}
            />
            <Label className="text-sm">10% Management Fee</Label>
          </div>
          <span className="text-sm font-medium">{formatCurrency(totals.managementFee)}</span>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Label className="text-sm">Materials Markup %</Label>
          <Input
            type="number"
            min="0"
            max="100"
            className="w-20 h-8 text-sm"
            value={quote.materials_markup_pct || 0}
            onChange={e => setQuote(p => ({ ...p, materials_markup_pct: parseFloat(e.target.value) || 0 }))}
          />
        </div>
        <span className="text-sm font-medium">{formatCurrency(totals.materialsMarkup)}</span>
      </div>

      <div className="border-t pt-3 flex justify-between text-sm">
        <span className="text-muted-foreground">Subtotal</span>
        <span className="font-semibold">{formatCurrency(totals.subtotal)}</span>
      </div>

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Label className="text-sm text-muted-foreground">HST</Label>
          <Input
            type="number"
            min="0"
            max="100"
            className="w-16 h-8 text-sm"
            value={quote.tax_rate || 13}
            onChange={e => setQuote(p => ({ ...p, tax_rate: parseFloat(e.target.value) || 13 }))}
          />
          <span className="text-xs text-muted-foreground">%</span>
        </div>
        <span className="text-sm font-medium">{formatCurrency(totals.taxAmount)}</span>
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
    </div>
  );
}