import React from 'react';
import { formatCurrency } from '@/lib/reportingCurrency';
import { formatPersonName } from '@/lib/displayName';

const STATUS_STYLE = {
  Collected: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Received: 'bg-blue-50 text-blue-700 border-blue-200',
  Scheduled: 'bg-amber-50 text-amber-700 border-amber-200',
  Declined: 'bg-red-50 text-red-700 border-red-200',
};

/** POS sales transaction list — one row per payment stage on a sold job. */
export default function ErpPosTransactionsTable({ transactions }) {
  if (transactions.length === 0) {
    return (
      <div className="py-14 text-center text-sm text-muted-foreground">
        No POS transactions match the current filters.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-[11px] uppercase tracking-wide text-muted-foreground">
            <th className="text-left font-semibold py-2 px-2">Posted</th>
            <th className="text-left font-semibold py-2 px-2">Quote #</th>
            <th className="text-left font-semibold py-2 px-2">Customer</th>
            <th className="text-left font-semibold py-2 px-2">Store</th>
            <th className="text-left font-semibold py-2 px-2">Stage</th>
            <th className="text-right font-semibold py-2 px-2">Amount</th>
            <th className="text-left font-semibold py-2 px-2">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {transactions.map(t => (
            <tr key={t.id} className="hover:bg-muted/40 transition-colors">
              <td className="py-2 px-2 whitespace-nowrap text-muted-foreground">{t.date || '—'}</td>
              <td className="py-2 px-2 whitespace-nowrap font-medium">{t.quote_number || '—'}</td>
              <td className="py-2 px-2 min-w-40">
                <span className="block truncate">{t.customer_name || '—'}</span>
                <span className="block text-[11px] text-muted-foreground truncate">
                  {t.renovation_type || ''}{t.sales_rep_name ? ` · ${formatPersonName(t.sales_rep_name)}` : ''}
                </span>
              </td>
              <td className="py-2 px-2 whitespace-nowrap text-muted-foreground">{t.store_number || '—'}</td>
              <td className="py-2 px-2 whitespace-nowrap">{t.stage}</td>
              <td className="py-2 px-2 text-right tabular-nums font-semibold">{formatCurrency(t.amount)}</td>
              <td className="py-2 px-2">
                <span className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLE[t.status] || 'bg-muted text-muted-foreground border-border'}`}>
                  {t.status}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}