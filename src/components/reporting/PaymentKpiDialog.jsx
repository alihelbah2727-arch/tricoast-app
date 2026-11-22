import React, { useMemo } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatCurrency } from '@/lib/reportingCurrency';

const MODES = {
  received: {
    title: 'Payments Received — Detail',
    subtitle: 'Every job with money collected',
    filter: r => r.received > 0,
    sort: (a, b) => b.received - a.received,
    columns: true,
    totalLabel: 'Total received',
    color: 'text-emerald-600',
  },
  outstanding: {
    title: 'Outstanding Balance — Detail',
    subtitle: 'Every job with a balance still owed',
    filter: r => r.outstanding > 0,
    sort: (a, b) => b.outstanding - a.outstanding,
    columns: false,
    totalLabel: 'Total outstanding',
    color: 'text-amber-600',
  },
};

export default function PaymentKpiDialog({ open, onOpenChange, mode, rows }) {
  const config = MODES[mode] || MODES.received;

  const filtered = useMemo(
    () => rows.filter(config.filter).sort(config.sort),
    [rows, mode]
  );

  const total = mode === 'outstanding'
    ? filtered.reduce((s, r) => s + r.outstanding, 0)
    : filtered.reduce((s, r) => s + r.received, 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl max-h-[85vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>{config.title}</DialogTitle>
          <p className="text-xs text-muted-foreground">
            {config.subtitle} · {filtered.length} job{filtered.length !== 1 ? 's' : ''}
          </p>
        </DialogHeader>

        <div className="overflow-y-auto flex-1 mt-3 -mx-6 px-6">
          {filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-10">
              No jobs with {mode === 'outstanding' ? 'an outstanding balance' : 'payments received'} in this view.
            </p>
          ) : (
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-background z-10">
                <tr className="border-b text-muted-foreground">
                  <th className="text-left py-2 px-2 font-medium">Quote #</th>
                  <th className="text-left py-2 px-2 font-medium">Customer</th>
                  {config.columns ? (
                    <>
                      <th className="text-right py-2 px-2 font-medium">Payment 1</th>
                      <th className="text-left py-2 px-2 font-medium">Date</th>
                      <th className="text-right py-2 px-2 font-medium">Payment 2</th>
                      <th className="text-left py-2 px-2 font-medium">Date</th>
                      <th className="text-right py-2 px-2 font-medium">Payment 3</th>
                      <th className="text-left py-2 px-2 font-medium">Date</th>
                    </>
                  ) : (
                    <th className="text-right py-2 px-2 font-medium">Total</th>
                  )}
                  <th className="text-right py-2 px-2 font-medium">Received</th>
                  <th className="text-right py-2 px-2 font-medium">Balance</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(r => (
                  <tr key={r.id} className="border-b last:border-0 hover:bg-muted/20 transition-colors">
                    <td className="py-1.5 px-2 font-mono">{r.quote_number || '—'}</td>
                    <td className="py-1.5 px-2 font-medium">{r.customer_name || '—'}</td>
                    {config.columns ? (
                      <>
                        <td className="py-1.5 px-2 text-right">{r.p1 > 0 ? formatCurrency(r.p1) : '—'}</td>
                        <td className="py-1.5 px-2 text-muted-foreground">{r.report.payment_1_date || '—'}</td>
                        <td className="py-1.5 px-2 text-right">{r.p2 > 0 ? formatCurrency(r.p2) : '—'}</td>
                        <td className="py-1.5 px-2 text-muted-foreground">{r.report.payment_2_date || '—'}</td>
                        <td className="py-1.5 px-2 text-right">{r.p3 > 0 ? formatCurrency(r.p3) : '—'}</td>
                        <td className="py-1.5 px-2 text-muted-foreground">{r.report.payment_3_date || '—'}</td>
                      </>
                    ) : (
                      <td className="py-1.5 px-2 text-right font-semibold">{formatCurrency(r.total || 0)}</td>
                    )}
                    <td className="py-1.5 px-2 text-right text-emerald-600 font-medium">{formatCurrency(r.received)}</td>
                    <td className={`py-1.5 px-2 text-right font-semibold ${r.outstanding > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                      {r.outstanding > 0 ? formatCurrency(r.outstanding) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="mt-3 pt-3 border-t flex items-center justify-between">
          <p className="text-sm text-muted-foreground">{config.totalLabel}</p>
          <p className={`text-lg font-bold ${config.color}`}>{formatCurrency(total)}</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}