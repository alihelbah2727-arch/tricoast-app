import React from 'react';
import { Badge } from '@/components/ui/badge';
import { formatCurrency } from '@/lib/quoteUtils';
import { TRADE_COLORS } from '@/lib/subcontractorPayables';

const num = (v) => Number(v) || 0;

/**
 * Trade cost breakdown for the whole job, shown inside an expanded payable row:
 * one line per trade with its contract cost, amount paid, extras charged and the
 * balance still owing, plus job totals. The row's own trade is highlighted.
 */
export default function FinanceTradeBreakdown({ job }) {
  const rows = job?.tradeBreakdown || [];
  if (rows.length === 0) return null;

  const totals = rows.reduce((acc, row) => ({
    amount: acc.amount + num(row.amount),
    paid: acc.paid + num(row.paid),
    extras: acc.extras + num(row.extras),
    balance: acc.balance + num(row.balance),
  }), { amount: 0, paid: 0, extras: 0, balance: 0 });

  return (
    <div className="border-t bg-muted/20 px-4 py-3">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        Trade cost breakdown
      </p>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-[10px] uppercase tracking-wide text-muted-foreground">
            <th className="pb-1 text-left font-medium">Trade</th>
            <th className="pb-1 text-left font-medium">Subcontractor</th>
            <th className="pb-1 text-right font-medium">Contract</th>
            <th className="pb-1 text-right font-medium">Paid</th>
            <th className="pb-1 text-right font-medium">Extras</th>
            <th className="pb-1 text-right font-medium">Balance</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const isCurrent = row.trade === job.trade;
            return (
              <tr key={row.trade} className={isCurrent ? 'bg-primary/5' : ''}>
                <td className="py-1">
                  <Badge className={`text-[10px] ${TRADE_COLORS[row.trade] || 'bg-slate-50 text-slate-700'}`}>
                    {row.trade}
                  </Badge>
                </td>
                <td className="py-1 text-muted-foreground">{row.subcontractorName || '—'}</td>
                <td className={`py-1 text-right ${isCurrent ? 'font-semibold' : ''}`}>{formatCurrency(num(row.amount))}</td>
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
            <td className="pt-1.5 text-right font-semibold">{formatCurrency(totals.amount)}</td>
            <td className="pt-1.5 text-right font-semibold text-emerald-600">{formatCurrency(totals.paid)}</td>
            <td className="pt-1.5 text-right font-semibold text-purple-600">{formatCurrency(totals.extras)}</td>
            <td className="pt-1.5 text-right font-semibold">{formatCurrency(totals.balance)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}