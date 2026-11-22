import React, { useMemo } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Scale, FilePlus2, CheckCircle2, Clock, AlertTriangle } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';

const TRADE_DOT = {
  Labour: 'bg-slate-400',
  Plumbing: 'bg-blue-500',
  Electrical: 'bg-yellow-500',
  HVAC: 'bg-emerald-500',
};

function rowStatus(row) {
  const eps = 0.01;
  if (row.position > 0 && Math.abs(row.invoiced - row.position) <= eps && row.balance <= eps) {
    return { label: 'Reconciled', className: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: CheckCircle2 };
  }
  if (row.variance > eps) return { label: 'Over-invoiced', className: 'bg-red-50 text-red-700 border-red-200', icon: AlertTriangle };
  if (row.invoiced <= eps && row.position > eps) return { label: 'Not invoiced', className: 'bg-slate-50 text-slate-600 border-slate-200', icon: Clock };
  return { label: 'Needs invoicing', className: 'bg-amber-50 text-amber-700 border-amber-200', icon: Clock };
}

const cell = 'px-3 py-2 text-right text-sm tabular-nums';

export default function CostReconciliationTable({ rows, onInvoiceTrade }) {
  const groups = useMemo(() => {
    const map = new Map();
    rows.forEach((row) => {
      if (!map.has(row.jobId)) {
        map.set(row.jobId, { jobId: row.jobId, quoteNumber: row.quoteNumber, customerName: row.customerName, rows: [] });
      }
      map.get(row.jobId).rows.push(row);
    });
    return [...map.values()];
  }, [rows]);

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-2 px-5 py-3 border-b">
        <Scale className="w-4 h-4 text-slate-500" />
        <span className="text-sm font-semibold text-slate-700">Job Cost Reconciliation</span>
        <span className="text-xs text-muted-foreground">Trade value vs invoiced vs paid</span>
      </div>

      {rows.length === 0 ? (
        <div className="px-5 py-10 text-center">
          <Scale className="w-8 h-8 text-muted-foreground/40 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-600">No priced trade work on your jobs yet</p>
          <p className="text-xs text-muted-foreground mt-1">
            Job values appear here once your trade scope is priced and assigned to you.
          </p>
        </div>
      ) : (
        <div className="divide-y">
          {groups.map((group) => (
            <div key={group.jobId}>
              <div className="flex items-center gap-2 px-5 py-2 bg-slate-50/80 border-b border-slate-100">
                <span className="font-mono text-xs font-bold text-primary">{group.quoteNumber}</span>
                <span className="text-xs font-semibold text-slate-700 truncate">{group.customerName || '—'}</span>
              </div>
              <table className="w-full">
                <thead>
                  <tr className="text-[11px] uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-1.5 text-left font-medium">Trade</th>
                    <th className="px-3 py-1.5 text-right font-medium">Job Value</th>
                    <th className="px-3 py-1.5 text-right font-medium">Invoiced</th>
                    <th className="px-3 py-1.5 text-right font-medium">Paid</th>
                    <th className="px-3 py-1.5 text-right font-medium">Balance</th>
                    <th className="px-3 py-1.5 text-left font-medium">Status</th>
                    <th className="px-3 py-1.5" />
                  </tr>
                </thead>
                <tbody>
                  {group.rows.map((row) => {
                    const status = rowStatus(row);
                    const StatusIcon = status.icon;
                    return (
                      <tr key={`${row.jobId}-${row.trade}`} className="border-t border-slate-100">
                        <td className="px-4 py-2">
                          <span className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
                            <span className={`w-1.5 h-1.5 rounded-full ${TRADE_DOT[row.trade] || 'bg-slate-300'}`} />
                            {row.trade || 'Unallocated'}
                          </span>
                        </td>
                        <td className={cell}>{row.position > 0 ? formatCurrency(row.position) : '—'}</td>
                        <td className={cell}>{row.invoiced > 0 ? formatCurrency(row.invoiced) : '—'}</td>
                        <td className={`${cell} text-emerald-600`}>{row.paid > 0 ? formatCurrency(row.paid) : '—'}</td>
                        <td className={`${cell} font-semibold ${row.balance > 0 ? 'text-amber-600' : 'text-slate-500'}`}>
                          {formatCurrency(row.balance)}
                        </td>
                        <td className="px-3 py-2">
                          <span className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full border ${status.className}`}>
                            <StatusIcon className="w-3 h-3" />{status.label}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs gap-1"
                            onClick={() => onInvoiceTrade(row)}
                          >
                            <FilePlus2 className="w-3 h-3" /> Invoice
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}