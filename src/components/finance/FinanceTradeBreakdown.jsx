import React from 'react';
import { Badge } from '@/components/ui/badge';
import { formatCurrency } from '@/lib/quoteUtils';
import { TRADE_COLORS } from '@/lib/subcontractorPayables';

const num = (v) => Number(v) || 0;

/**
 * Trade cost breakdown for the whole job, shown inside an expanded payable row:
 * one line per trade with its pre-tax cost, the tax-inclusive total, the 25%
 * management fee and whether that fee has been paid, plus payouts, extras and
 * the balance still owing. The row's own trade is highlighted.
 */
export default function FinanceTradeBreakdown({ job }) {
  const rows = job?.tradeBreakdown || [];
  if (rows.length === 0) return null;

  const totals = rows.reduce((acc, row) => ({
    preTax: acc.preTax + num(row.preTax),
    taxAmount: acc.taxAmount + num(row.taxAmount),
    withTax: acc.withTax + num(row.withTax),
    mgmtFee: acc.mgmtFee + num(row.mgmtFee),
    paid: acc.paid + num(row.paid),
    extras: acc.extras + num(row.extras),
    balance: acc.balance + num(row.balance),
  }), { preTax: 0, taxAmount: 0, withTax: 0, mgmtFee: 0, paid: 0, extras: 0, balance: 0 });

  const feesTotal = rows.filter((row) => num(row.mgmtFee) > 0);
  const feesPaid = feesTotal.filter((row) => row.mgmtFeePaid).length;
  const taxLabel = rows[0]?.taxLabel || 'HST';
  const taxRate = num(rows[0]?.taxRate) || 13;

  return (
    <div className="border-t bg-muted/20 px-4 py-3">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Trade cost breakdown
        </p>
        <p className="text-[10px] text-muted-foreground">Pre-tax vs {taxLabel} {taxRate}%</p>
      </div>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-[10px] uppercase tracking-wide text-muted-foreground">
            <th className="pb-1 text-left font-medium">Trade</th>
            <th className="pb-1 text-left font-medium">Subcontractor</th>
            <th className="pb-1 text-right font-medium">Pre-tax</th>
            <th className="pb-1 text-right font-medium">With {taxLabel}</th>
            <th className="pb-1 text-right font-medium">Mgmt fee</th>
            <th className="pb-1 text-right font-medium">Paid</th>
            <th className="pb-1 text-right font-medium">Extras</th>
            <th className="pb-1 text-right font-medium">Balance</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const isCurrent = row.trade === job.trade;
            const fee = num(row.mgmtFee);
            return (
              <tr key={row.trade} className={isCurrent ? 'bg-primary/5' : ''}>
                <td className="py-1">
                  <Badge className={`text-[10px] ${TRADE_COLORS[row.trade] || 'bg-slate-50 text-slate-700'}`}>
                    {row.trade}
                  </Badge>
                </td>
                <td className="py-1 text-muted-foreground">{row.subcontractorName || '—'}</td>
                <td className={`py-1 text-right ${isCurrent ? 'font-semibold' : ''}`}>{formatCurrency(num(row.preTax))}</td>
                <td className="py-1 text-right">
                  {formatCurrency(num(row.withTax))}
                  <span className="block text-[10px] text-muted-foreground">{formatCurrency(num(row.taxAmount))} tax</span>
                </td>
                <td className="py-1 text-right">
                  {fee > 0 ? (
                    <span className="inline-flex items-center justify-end gap-1">
                      <span>{formatCurrency(fee)}</span>
                      <Badge
                        variant="outline"
                        className={`text-[10px] ${row.mgmtFeePaid
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                          : 'border-amber-200 bg-amber-50 text-amber-700'}`}
                      >
                        {row.mgmtFeePaid ? 'Paid' : 'Unpaid'}
                      </Badge>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
                <td className="py-1 text-right text-emerald-600">{formatCurrency(num(row.paid))}</td>
                <td className="py-1 text-right text-purple-600">{formatCurrency(num(row.extras))}</td>
                <td className="py-1 text-right font-semibold">{formatCurrency(num(row.balance))}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="border-t">
            <td colSpan={2} className="pt-1.5 text-[11px] font-semibold text-muted-foreground">Job total</td>
            <td className="pt-1.5 text-right font-semibold">{formatCurrency(totals.preTax)}</td>
            <td className="pt-1.5 text-right font-semibold">
              {formatCurrency(totals.withTax)}
              <span className="block text-[10px] font-normal text-muted-foreground">{formatCurrency(totals.taxAmount)} tax</span>
            </td>
            <td className="pt-1.5 text-right font-semibold">
              {totals.mgmtFee > 0 ? formatCurrency(totals.mgmtFee) : '—'}
              {feesTotal.length > 0 && (
                <span className="block text-[10px] font-normal text-muted-foreground">{feesPaid} of {feesTotal.length} paid</span>
              )}
            </td>
            <td className="pt-1.5 text-right font-semibold text-emerald-600">{formatCurrency(totals.paid)}</td>
            <td className="pt-1.5 text-right font-semibold text-purple-600">{formatCurrency(totals.extras)}</td>
            <td className="pt-1.5 text-right font-semibold">{formatCurrency(totals.balance)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}