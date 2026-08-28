import React, { useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { formatCurrency } from '@/lib/quoteUtils';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

const GENERAL_PERMIT_ITEM = {
  _key: 'general-permit-bc',
  category: 'Permits',
  service_type: 'Permits',
  line_item_name: 'General Permit',
  description: 'General Permit',
  quantity: 1,
  unit_price: 400,
  total_price: 400,
  is_custom: false,
  is_optional: false,
  approval_status: 'N/A',
  sort_order: 0,
  quote_id: '',
  scope_labour_prices: { Labour: 250, Plumbing: 0, Electrical: 0, HVAC: 0 },
  _is_strata_permit: true,
};

export default function SalesRepQuoteSummary({ totals, commission, quote, setQuote, setServiceItems, readOnly = false, hidePrices = false }) {
  const [showStrataDialog, setShowStrataDialog] = useState(false);
  return (
    <>
    <div className="space-y-4">
      {!hidePrices && (
      <div className="flex items-center justify-between pb-3 border-b">
        <div className="flex items-center gap-2">
          <Switch
            checked={quote?.condo_charge_enabled || false}
            onCheckedChange={v => {
              if (readOnly || !setQuote) return;
              setQuote(p => ({
                ...p,
                condo_charge_enabled: v,
                ...(v === false ? { permit_enabled: false, permit_amount: 0 } : {}),
              }));
              if (!v) {
                if (setServiceItems) setServiceItems(prev => prev.filter(s => !s._is_strata_permit));
              } else if (v && quote?.region === 'British Columbia') {
                setShowStrataDialog(true);
              }
            }}
            disabled={readOnly}
          />
          <Label className="text-sm">10% Condo Charge</Label>
        </div>
      </div>
      )}

      {/* Permit — BC only, when condo charge is on — toggle only for sales reps */}
      {!hidePrices && quote?.region === 'British Columbia' && quote?.condo_charge_enabled && (
        <div className="flex items-center justify-between pb-3 border-b pl-4 border-l-2 border-blue-200">
          <div className="flex items-center gap-2">
            <Switch
              checked={quote?.permit_enabled || false}
              onCheckedChange={v => !readOnly && setQuote && setQuote(p => ({
                ...p,
                permit_enabled: v,
                ...(v === false ? { permit_amount: 0 } : {}),
              }))}
              disabled={readOnly}
            />
            <Label className="text-sm">Building Permit Required?</Label>
          </div>
          <span className="text-sm text-muted-foreground">{quote?.permit_enabled ? 'Yes' : 'No'}</span>
        </div>
      )}

      {/* Contingency toggle */}
      {!hidePrices && (
      <div className="flex items-center justify-between pb-3 border-b">
        <div className="flex items-center gap-2 shrink-0">
          <Switch
            checked={quote?.contingency_enabled || false}
            onCheckedChange={v => !readOnly && setQuote && setQuote(p => ({ ...p, contingency_enabled: v }))}
            disabled={readOnly}
          />
          <Label className="text-sm">Contingency</Label>
        </div>
        {quote?.contingency_enabled && (
          <div className="flex items-center gap-1.5">
            <span className="text-sm text-muted-foreground">$</span>
            <Input
              type="number"
              min="0"
              step="1"
              className="h-8 text-sm w-28 text-right"
              value={quote?.contingency_amount || 0}
              onChange={e => !readOnly && setQuote && setQuote(p => ({ ...p, contingency_amount: parseFloat(e.target.value) || 0 }))}
              disabled={readOnly}
            />
          </div>
        )}
      </div>
      )}
      {(totals.netCostVariance || 0) !== 0 && (
        <div className="flex justify-between items-center pb-3 border-b">
          <span className="text-sm text-muted-foreground flex items-center gap-2" title="Difference between estimated raw material cost and final customer material pricing (markup less credits)">
            Net Cost Variance
            {quote?.net_cost_variance_voided && (
              <span className="text-[10px] uppercase tracking-wide bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded">Voided</span>
            )}
          </span>
          <span className={`text-sm font-medium ${quote?.net_cost_variance_voided ? 'text-muted-foreground line-through' : 'text-emerald-600'}`}>
            {quote?.net_cost_variance_voided ? formatCurrency(0) : formatCurrency(totals.netCostVariance)}
          </span>
        </div>
      )}
      <div className="flex justify-between items-center pb-4 border-b">
        <span className="text-sm text-muted-foreground">Subtotal (+{['Alberta','Calgary','Edmonton'].includes(quote?.region) ? 'GST' : quote?.region === 'British Columbia' ? 'PST+GST' : 'HST'})</span>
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

      <AlertDialog open={showStrataDialog} onOpenChange={setShowStrataDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Strata Permit Required?</AlertDialogTitle>
            <AlertDialogDescription>
              Does the strata require permits for this renovation?
              <br /><br />
              If yes, a <strong>General Permit</strong> service item ($400) will be added automatically.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setShowStrataDialog(false)}>No — Skip</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (setServiceItems) {
                  setServiceItems(prev => {
                    const alreadyExists = prev.some(s => s._is_strata_permit);
                    if (alreadyExists) return prev;
                    return [...prev, { ...GENERAL_PERMIT_ITEM, _key: `general-permit-${Date.now()}` }];
                  });
                }
                if (setQuote) {
                  setQuote(p => ({ ...p, permit_enabled: true }));
                }
                setShowStrataDialog(false);
              }}
            >
              Yes — Add General Permit
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}