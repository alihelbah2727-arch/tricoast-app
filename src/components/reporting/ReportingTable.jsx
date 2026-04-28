import React, { useState } from 'react';
import { formatCurrency } from '@/lib/quoteUtils';
import { ChevronDown, ChevronRight } from 'lucide-react';

export default function ReportingTable({ rows }) {
  const [expandedId, setExpandedId] = useState(null);

  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground text-center py-6">No quotes match the current filters.</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-xs text-muted-foreground">
            <th className="w-6 py-2 pr-2" />
            <th className="text-left py-2 pr-4 font-medium">Customer</th>
            <th className="text-left py-2 pr-4 font-medium">Sales Rep</th>
            <th className="text-left py-2 pr-4 font-medium">Type</th>
            <th className="text-left py-2 pr-4 font-medium">Status</th>
            <th className="text-right py-2 pr-4 font-medium">Revenue</th>
            <th className="text-right py-2 pr-4 font-medium">Total Costs</th>
            <th className="text-right py-2 pr-4 font-medium">Profit</th>
            <th className="text-right py-2 font-medium">Margin</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => {
            const isExpanded = expandedId === row.id;
            const totalCostsWithHD = row.totalCosts + row.hdFee;
            return (
              <React.Fragment key={row.id}>
                <tr
                  className="border-b hover:bg-muted/30 transition-colors cursor-pointer"
                  onClick={() => setExpandedId(isExpanded ? null : row.id)}
                >
                  <td className="py-2 pr-2 text-muted-foreground">
                    {isExpanded
                      ? <ChevronDown className="w-4 h-4" />
                      : <ChevronRight className="w-4 h-4" />}
                  </td>
                  <td className="py-2 pr-4 font-medium">{row.customer_name}</td>
                  <td className="py-2 pr-4 text-muted-foreground">{row.sales_rep_name || '—'}</td>
                  <td className="py-2 pr-4 text-muted-foreground text-xs">{row.renovation_type || '—'}</td>
                  <td className="py-2 pr-4">
                    <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">{row.status}</span>
                  </td>
                  <td className="py-2 pr-4 text-right font-medium">{formatCurrency(row.total)}</td>
                  <td className="py-2 pr-4 text-right text-muted-foreground">{formatCurrency(totalCostsWithHD)}</td>
                  <td className={`py-2 pr-4 text-right font-semibold ${row.profit >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                    {formatCurrency(row.profit)}
                  </td>
                  <td className={`py-2 text-right font-medium text-xs ${parseFloat(row.profitPct) >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                    {row.profitPct}%
                  </td>
                </tr>

                {isExpanded && (
                  <tr className="border-b bg-muted/20">
                    <td colSpan={9} className="px-6 py-4">
                      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-4">
                        <div className="bg-card rounded-lg p-3 border">
                          <p className="text-xs text-muted-foreground mb-1">Labour</p>
                          <p className="font-semibold text-sm">{formatCurrency(row.labour)}</p>
                        </div>
                        <div className="bg-card rounded-lg p-3 border">
                          <p className="text-xs text-muted-foreground mb-1">Plumbing</p>
                          <p className="font-semibold text-sm">{formatCurrency(row.plumbing)}</p>
                        </div>
                        <div className="bg-card rounded-lg p-3 border">
                          <p className="text-xs text-muted-foreground mb-1">Electrical</p>
                          <p className="font-semibold text-sm">{formatCurrency(row.electrical)}</p>
                        </div>
                        <div className="bg-card rounded-lg p-3 border">
                          <p className="text-xs text-muted-foreground mb-1">HVAC</p>
                          <p className="font-semibold text-sm">{formatCurrency(row.hvac)}</p>
                        </div>
                        <div className="bg-card rounded-lg p-3 border">
                          <p className="text-xs text-muted-foreground mb-1">Materials</p>
                          <p className="font-semibold text-sm">{formatCurrency(row.material)}</p>
                        </div>
                        <div className="bg-card rounded-lg p-3 border">
                          <p className="text-xs text-muted-foreground mb-1">HD Fee (12.5%)</p>
                          <p className="font-semibold text-sm">{formatCurrency(row.hdFee)}</p>
                        </div>
                        <div className="bg-card rounded-lg p-3 border">
                          <p className="text-xs text-muted-foreground mb-1">Commission</p>
                          <p className="font-semibold text-sm">{formatCurrency(row.commission_amount || 0)}</p>
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
                        <span>Quote #: <span className="font-medium text-foreground">{row.quote_number}</span></span>
                        <span>Date: <span className="font-medium text-foreground">{row.quote_date || '—'}</span></span>
                        <span>Region: <span className="font-medium text-foreground">{row.region || '—'}</span></span>
                        <span>Store: <span className="font-medium text-foreground">{row.store_name || row.store_number || '—'}</span></span>
                        <span>Subtotal (pre-tax): <span className="font-medium text-foreground">{formatCurrency(row.subtotal)}</span></span>
                      </div>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}