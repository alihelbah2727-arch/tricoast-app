import React, { useState } from 'react';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { formatCurrency } from '@/lib/quoteUtils';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';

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

export default function CalculationsPanel({ totals, quote, setQuote, report = {}, serviceItems = [], setServiceItems, readOnly = false }) {
  const [showStrataDialog, setShowStrataDialog] = useState(false);
  const [permitNotified, setPermitNotified] = useState(false);
  const taxLabel = quote.region === 'British Columbia' ? 'GST' : 'HST';

  const handlePermitToggle = async (v) => {
    if (readOnly) return;
    
    setQuote(p => ({
      ...p,
      permit_enabled: v,
      ...(v === false ? { permit_amount: 0 } : {}),
    }));

    // Notify admins when permit is enabled for BC
    if (v && quote.region === 'British Columbia' && !permitNotified) {
      try {
        await base44.functions.invoke('notifyPermitRequired', {
          quote_id: quote.id,
          quote_number: quote.quote_number,
          customer_name: quote.customer_name,
          sales_rep_name: quote.sales_rep_name,
          region: quote.region,
        });
        setPermitNotified(true);
        toast.success('Admins notified about permit requirement');
      } catch (error) {
        console.error('Failed to notify admins:', error);
        toast.error('Failed to notify admins about permit');
      }
    }
  };
  return (
    <>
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
              onCheckedChange={v => {
                if (readOnly) return;
                setQuote(p => ({
                  ...p,
                  condo_charge_enabled: v,
                  ...(v === false ? { permit_enabled: false, permit_amount: 0 } : {}),
                }));
                if (!v) {
                  // Remove general permit item if condo is turned off
                  if (setServiceItems) {
                    setServiceItems(prev => prev.filter(s => !s._is_strata_permit));
                  }
                } else if (v && quote.region === 'British Columbia') {
                  // Prompt for strata permit
                  setShowStrataDialog(true);
                }
              }}
              disabled={readOnly}
            />
            <Label className="text-sm">10% Condo Charge (on scope labour)</Label>
          </div>
          {totals.condoCharge > 0 && (
            <span className="text-sm font-medium">{formatCurrency(totals.condoCharge)}</span>
          )}
        </div>

        {/* Permit — only shown for BC when condo charge is enabled */}
        {quote.region === 'British Columbia' && quote.condo_charge_enabled && (
          <div className="flex items-center justify-between gap-3 mt-2 pl-6 border-l-2 border-blue-200">
            <div className="flex items-center gap-2 shrink-0">
              <Switch
                checked={quote.permit_enabled || false}
                onCheckedChange={handlePermitToggle}
                disabled={readOnly}
              />
              <Label className="text-sm">Building Permit Required?</Label>
            </div>
            {quote.permit_enabled ? (
              <div className="flex items-center gap-1.5">
                <span className="text-sm text-muted-foreground">$</span>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  className="h-8 text-sm w-28 text-right"
                  value={quote.permit_amount || 0}
                  onChange={e => !readOnly && setQuote(p => ({ ...p, permit_amount: parseFloat(e.target.value) || 0 }))}
                  disabled={readOnly}
                />
              </div>
            ) : (
              <span className="text-sm text-muted-foreground">No</span>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-3 mt-2">
          <div className="flex items-center gap-2 shrink-0">
            <Switch
              checked={quote.contingency_enabled || false}
              onCheckedChange={v => !readOnly && setQuote(p => ({ ...p, contingency_enabled: v }))}
              disabled={readOnly}
            />
            <Label className="text-sm">Contingency</Label>
          </div>
          {quote.contingency_enabled && (
            <div className="flex items-center gap-1.5">
              <span className="text-sm text-muted-foreground">$</span>
              <Input
                type="number"
                min="0"
                step="1"
                className="h-8 text-sm w-28 text-right"
                value={quote.contingency_amount || 0}
                onChange={e => !readOnly && setQuote(p => ({ ...p, contingency_amount: parseFloat(e.target.value) || 0 }))}
                disabled={readOnly}
              />
            </div>
          )}
          {!quote.contingency_enabled && <span className="text-sm text-muted-foreground">—</span>}
        </div>
      </div>

      {totals.contingency > 0 && (
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">Contingency</span>
          <span className="font-medium">{formatCurrency(totals.contingency)}</span>
        </div>
      )}
      {(() => {
        const strataItem = serviceItems.find(s => s._is_strata_permit);
        const permitDisplay = totals.permit > 0 ? totals.permit : (strataItem ? (strataItem.unit_price || strataItem.total_price || 400) : 0);
        return permitDisplay > 0 ? (
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">General Permit (Strata)</span>
            <span className="font-medium">{formatCurrency(permitDisplay)}</span>
          </div>
        ) : null;
      })()}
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

      {/* Overall Profit Margin — matches Reporting Dashboard logic */}
      {(() => {
        const TRADE_SCOPES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];
        const TRADE_MINIMUM = 750;

        // Calculate per-trade costs matching scopeCostMap in Reporting
        let totalScopeCosts = 0;
        TRADE_SCOPES.forEach(trade => {
          const tradeItems = serviceItems.filter(s => {
            if (s.assigned_scopes?.length > 0) return s.assigned_scopes.includes(trade);
            if ((s.scope_labour_prices?.[trade] || 0) > 0) return true;
            const cat = s.service_type || s.category || '';
            if (cat === trade) return true;
            if (trade === 'Labour') {
              const hasAnyPrice = TRADE_SCOPES.some(t => (s.scope_labour_prices?.[t] || 0) > 0);
              const isOtherTrade = ['Plumbing', 'Electrical', 'HVAC'].includes(cat);
              return !hasAnyPrice && !isOtherTrade;
            }
            return false;
          });

          if (tradeItems.length === 0) return;

          let subtotal = tradeItems.reduce((sum, s) => {
            const base = (s.scope_labour_prices?.[trade] || 0) * (s.quantity || 1);
            return sum + base + (s.include_management_fee ? base * 0.25 : 0);
          }, 0);

          // Apply $750 minimum to Plumbing, Electrical, HVAC
          if (['Plumbing', 'Electrical', 'HVAC'].includes(trade) && subtotal > 0 && subtotal < TRADE_MINIMUM) {
            subtotal = TRADE_MINIMUM;
          }

          // Apply 10% condo surcharge if enabled
          if (quote.condo_charge_enabled) subtotal *= 1.10;

          totalScopeCosts += subtotal;
        });

        const material = totals.materialTotal || 0;
        const hdFee = (totals.subtotal || 0) * 0.12;
        const additionalHdFee = (totals.subtotal || 0) * 0.0125;
        const profit = (totals.subtotal || 0) - totalScopeCosts - material - hdFee - additionalHdFee;
        const margin = totals.subtotal > 0 ? (profit / totals.subtotal) * 100 : null;
        const marginColor = margin === null ? 'text-muted-foreground' : margin >= 30 ? 'text-emerald-600' : margin >= 15 ? 'text-amber-600' : 'text-red-500';
        return (
          <div className="border-t pt-3 space-y-1">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">HD Fees (13.25%)</span>
              <span className="font-medium text-muted-foreground">−{formatCurrency(hdFee + additionalHdFee)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Trade Costs</span>
              <span className="font-medium text-muted-foreground">−{formatCurrency(totalScopeCosts)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Est. Net Profit</span>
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

      <AlertDialog open={showStrataDialog} onOpenChange={setShowStrataDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Strata Permit Required?</AlertDialogTitle>
            <AlertDialogDescription>
              Does the strata require permits for this renovation?
              <br /><br />
              If yes, a <strong>General Permit</strong> service item will be added automatically:
              Unit Price <strong>$400</strong> · Labour Cost <strong>$250</strong>.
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
                setQuote(p => ({ ...p, permit_enabled: true }));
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