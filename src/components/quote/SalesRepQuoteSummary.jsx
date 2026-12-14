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
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2" data-testid="quote-summary-compact">
      {!hidePrices && (
      <div className="flex items-center">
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
        <div className="flex items-center gap-2 border-l-2 border-blue-200 pl-3">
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
      <div className="flex items-center gap-3">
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
              className="h-7 text-sm w-24 text-right"
              value={quote?.contingency_amount || 0}
              onChange={e => !readOnly && setQuote && setQuote(p => ({ ...p, contingency_amount: parseFloat(e.target.value) || 0 }))}
              disabled={readOnly}
            />
          </div>
        )}
      </div>
      )}
      <div className="ml-auto flex items-baseline gap-2">
        <span className="text-xs text-muted-foreground">Subtotal (+{['Alberta','Calgary','Edmonton'].includes(quote?.region) ? 'GST' : quote?.region === 'British Columbia' ? 'PST+GST' : 'HST'})</span>
        <span className="text-sm font-semibold tabular-nums">{formatCurrency(totals.subtotal)}</span>
      </div>
      <div className="flex items-baseline gap-2 border-l pl-6">
        <span className="text-xs font-semibold">Total Cost (After Tax)</span>
        <span className="text-base font-bold tabular-nums text-primary">{formatCurrency(totals.total)}</span>
      </div>
      {/* New UI: the "Home Depot Project Loan (Monthly)" line was removed from this summary. It showed
          total x 0.00899 with no term or rate (docs/new-ui/open-questions.md, L3). */}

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