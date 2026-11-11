import React, { useMemo, useState } from 'react';
import { format, parseISO, startOfMonth, endOfMonth } from 'date-fns';
import { Card } from '@/components/ui/card';
import { formatCurrency } from '@/lib/reportingCurrency';
import { Trash2 } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { exportToExcel } from '@/lib/exportExcel';
import ExcelExportButton from './ExcelExportButton';

export default function DisposalFeeReport({ soldQuotes = [], reportMap = {} }) {
  // Build per-quote rows joined with disposal_fee from QuoteReport
  const rows = useMemo(() => {
    return soldQuotes
      .map(q => {
        const report = reportMap[q.id];
        const fee = report?.disposal_fee != null ? report.disposal_fee : 350;
        return {
          id: q.id,
          quote_number: q.quote_number,
          customer_name: q.customer_name,
          renovation_type: q.renovation_type,
          quote_date: q.quote_date,
          disposal_fee: fee,
        };
      })
      .filter(r => r.disposal_fee > 0);
  }, [soldQuotes, reportMap]);

  // Monthly totals
  const monthlyData = useMemo(() => {
    const map = {};
    rows.forEach(r => {
      if (!r.quote_date) return;
      const month = format(parseISO(r.quote_date), 'MMM yyyy');
      map[month] = (map[month] || 0) + r.disposal_fee;
    });
    return Object.entries(map)
      .sort(([a], [b]) => new Date(a) - new Date(b))
      .map(([month, total]) => ({ month, total }));
  }, [rows]);

  const totalFees = rows.reduce((sum, r) => sum + r.disposal_fee, 0);
  const avgFee = rows.length > 0 ? totalFees / rows.length : 0;

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-3 gap-4">
        <Card className="p-5 flex items-center gap-4">
          <div className="p-2.5 rounded-lg bg-green-100">
            <Trash2 className="w-5 h-5 text-green-600" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Total Disposal Fees</p>
            <p className="text-xl font-bold">{formatCurrency(totalFees)}</p>
          </div>
        </Card>
        <Card className="p-5 flex items-center gap-4">
          <div className="p-2.5 rounded-lg bg-blue-100">
            <Trash2 className="w-5 h-5 text-blue-600" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Jobs with Disposal Fee</p>
            <p className="text-xl font-bold">{rows.length}</p>
          </div>
        </Card>
        <Card className="p-5 flex items-center gap-4">
          <div className="p-2.5 rounded-lg bg-amber-100">
            <Trash2 className="w-5 h-5 text-amber-600" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Avg Fee per Job</p>
            <p className="text-xl font-bold">{formatCurrency(avgFee)}</p>
          </div>
        </Card>
      </div>

      {/* Monthly bar chart */}
      <Card className="p-6">
        <h3 className="text-sm font-semibold mb-4">Monthly Disposal Fee Spend</h3>
        {monthlyData.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">No data in selected range.</p>
        ) : (
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={monthlyData} margin={{ left: 8, right: 8 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} tick={{ fontSize: 11 }} />
              <Tooltip formatter={v => formatCurrency(v)} />
              <Bar dataKey="total" fill="#22c55e" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </Card>

      {/* Per-job table */}
      <Card className="p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold">Per-Job Disposal Fees</h3>
          <ExcelExportButton
            onClick={() => exportToExcel('disposal-fees', [{
              name: 'Disposal Fees',
              headers: ['Quote #', 'Customer', 'Renovation', 'Date', 'Disposal Fee'],
              rows: rows.map(r => [r.quote_number || '', r.customer_name, r.renovation_type || '', r.quote_date || '', r.disposal_fee]),
            }])}
            count={rows.length}
            className="h-7 text-xs"
          />
        </div>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">No disposal fees recorded in this date range.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th className="pb-2 font-semibold text-muted-foreground">Quote #</th>
                  <th className="pb-2 font-semibold text-muted-foreground">Customer</th>
                  <th className="pb-2 font-semibold text-muted-foreground">Renovation</th>
                  <th className="pb-2 font-semibold text-muted-foreground">Date</th>
                  <th className="pb-2 font-semibold text-muted-foreground text-right">Disposal Fee</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                    <td className="py-2 font-medium">{r.quote_number || '—'}</td>
                    <td className="py-2">{r.customer_name}</td>
                    <td className="py-2 text-muted-foreground">{r.renovation_type || '—'}</td>
                    <td className="py-2 text-muted-foreground">{r.quote_date || '—'}</td>
                    <td className="py-2 text-right font-medium">{formatCurrency(r.disposal_fee)}</td>
                  </tr>
                ))}
                <tr className="border-t-2 font-semibold">
                  <td colSpan={4} className="pt-2">Total</td>
                  <td className="pt-2 text-right text-emerald-600">{formatCurrency(totalFees)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}