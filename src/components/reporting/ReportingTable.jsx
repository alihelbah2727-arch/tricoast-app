import React from 'react';
import { formatCurrency } from '@/lib/quoteUtils';

export default function ReportingTable({ rows }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground text-center py-6">No sold quotes yet.</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-xs text-muted-foreground">
            <th className="text-left py-2 pr-4 font-medium">Customer</th>
            <th className="text-left py-2 pr-4 font-medium">Sales Rep</th>
            <th className="text-left py-2 pr-4 font-medium">Type</th>
            <th className="text-right py-2 pr-4 font-medium">Revenue</th>
            <th className="text-right py-2 pr-4 font-medium">Labour</th>
            <th className="text-right py-2 pr-4 font-medium">Plumbing</th>
            <th className="text-right py-2 pr-4 font-medium">Electrical</th>
            <th className="text-right py-2 pr-4 font-medium">Materials</th>
            <th className="text-right py-2 pr-4 font-medium">HD Fee</th>
            <th className="text-right py-2 pr-4 font-medium">Profit</th>
            <th className="text-right py-2 font-medium">Margin</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.id} className="border-b hover:bg-muted/30 transition-colors">
              <td className="py-2 pr-4 font-medium">{row.customer_name}</td>
              <td className="py-2 pr-4 text-muted-foreground">{row.sales_rep_name || '—'}</td>
              <td className="py-2 pr-4 text-muted-foreground text-xs">{row.renovation_type}</td>
              <td className="py-2 pr-4 text-right font-medium">{formatCurrency(row.total)}</td>
              <td className="py-2 pr-4 text-right text-muted-foreground">{formatCurrency(row.labour)}</td>
              <td className="py-2 pr-4 text-right text-muted-foreground">{formatCurrency(row.plumbing)}</td>
              <td className="py-2 pr-4 text-right text-muted-foreground">{formatCurrency(row.electrical)}</td>
              <td className="py-2 pr-4 text-right text-muted-foreground">{formatCurrency(row.material)}</td>
              <td className="py-2 pr-4 text-right text-muted-foreground">{formatCurrency(row.hdFee)}</td>
              <td className={`py-2 pr-4 text-right font-semibold ${row.profit >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                {formatCurrency(row.profit)}
              </td>
              <td className={`py-2 text-right font-medium text-xs ${parseFloat(row.profitPct) >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                {row.profitPct}%
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}