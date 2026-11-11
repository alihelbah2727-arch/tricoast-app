import React, { useMemo } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatCurrency } from '@/lib/reportingCurrency';

const MODES = {
  contracted: {
    title: 'Subcontractor Costs — Detail',
    subtitle: 'Every job behind the contracted cost',
    amountKey: 'contracted',
    totalKey: 'contracted',
    totalLabel: 'Total contracted',
    color: 'text-foreground',
  },
  paid: {
    title: 'Paid to Subcontractors — Detail',
    subtitle: 'Every job Finance has released money against',
    amountKey: 'paid',
    totalKey: 'paid',
    totalLabel: 'Total paid',
    color: 'text-emerald-600',
  },
  balance: {
    title: 'Owed to Subcontractors — Detail',
    subtitle: 'Every job with a balance still owing',
    amountKey: 'balance',
    totalKey: 'balance',
    totalLabel: 'Total owing',
    color: 'text-amber-600',
  },
};

export default function SubcontractorKpiDialog({ open, onOpenChange, mode, rows, totals }) {
  const config = MODES[mode] || MODES.contracted;

  // Only subcontractors with something behind this particular figure.
  const grouped = useMemo(() => {
    return rows
      .map(r => ({
        ...r,
        jobRows: r.jobRows.filter(j => j[config.amountKey] > 0),
      }))
      .filter(r => r.jobRows.length > 0)
      .sort((a, b) => b[config.amountKey] - a[config.amountKey]);
  }, [rows, config.amountKey]);

  const shownTotal = Math.max(0, totals?.[config.totalKey] || 0);
  const jobCount = grouped.reduce((sum, r) => sum + r.jobRows.length, 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[85vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>{config.title}</DialogTitle>
          <p className="text-xs text-muted-foreground">
            {config.subtitle} · {grouped.length} subcontractor{grouped.length !== 1 ? 's' : ''} · {jobCount} job{jobCount !== 1 ? 's' : ''}
          </p>
        </DialogHeader>

        <div className="overflow-y-auto flex-1 mt-3 -mx-6 px-6">
          {grouped.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-10">
              No subcontractor {config.amountKey === 'contracted' ? 'costs' : config.amountKey === 'paid' ? 'payouts' : 'balances'} in this view.
            </p>
          ) : (
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-background z-10">
                <tr className="border-b text-muted-foreground">
                  <th className="text-left py-2 px-2 font-medium">Quote #</th>
                  <th className="text-left py-2 px-2 font-medium">Customer</th>
                  <th className="text-left py-2 px-2 font-medium">Trade</th>
                  <th className="text-right py-2 px-2 font-medium">Contracted</th>
                  <th className="text-right py-2 px-2 font-medium">Paid</th>
                  <th className="text-right py-2 px-2 font-medium">Balance</th>
                </tr>
              </thead>
              {grouped.map(sub => (
                <tbody key={sub.name} className="border-b last:border-0">
                  <tr className="bg-muted/40">
                    <td colSpan={3} className="py-2 px-2 font-semibold">
                      {sub.name}
                      {sub.trade && <span className="ml-2 text-[11px] text-muted-foreground font-normal">{sub.trade}</span>}
                    </td>
                    <td className="py-2 px-2 text-right font-semibold">{formatCurrency(sub.contracted)}</td>
                    <td className="py-2 px-2 text-right font-semibold text-emerald-600">{formatCurrency(sub.paid)}</td>
                    <td className={`py-2 px-2 text-right font-semibold ${sub.balance > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                      {sub.balance > 0 ? formatCurrency(sub.balance) : '—'}
                    </td>
                  </tr>
                  {sub.jobRows
                    .slice()
                    .sort((a, b) => b[config.amountKey] - a[config.amountKey])
                    .map(j => (
                      <tr key={`${sub.name}-${j.quoteId}-${j.trade}`} className="border-t hover:bg-muted/20 transition-colors">
                        <td className="py-1.5 px-2 font-mono">{j.quoteNumber || '—'}</td>
                        <td className="py-1.5 px-2">{j.customerName || '—'}</td>
                        <td className="py-1.5 px-2 text-muted-foreground">{j.trade || '—'}</td>
                        <td className="py-1.5 px-2 text-right">{formatCurrency(j.contracted)}</td>
                        <td className="py-1.5 px-2 text-right text-emerald-600">{j.paid > 0 ? formatCurrency(j.paid) : '—'}</td>
                        <td className={`py-1.5 px-2 text-right ${j.balance > 0 ? 'text-amber-600' : 'text-muted-foreground'}`}>
                          {j.balance > 0 ? formatCurrency(j.balance) : '—'}
                        </td>
                      </tr>
                    ))}
                </tbody>
              ))}
            </table>
          )}
        </div>

        <div className="mt-3 pt-3 border-t flex items-center justify-between">
          <p className="text-sm text-muted-foreground">{config.totalLabel}</p>
          <p className={`text-lg font-bold ${config.color}`}>{formatCurrency(shownTotal)}</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}