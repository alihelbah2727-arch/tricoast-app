import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Users } from 'lucide-react';
import { formatCurrency } from '@/lib/quoteUtils';

export default function ConsultantCommissionsTable() {
  const { data: quotes = [], isLoading } = useQuery({
    queryKey: ['consultant-commissions-quotes'],
    queryFn: () => base44.entities.Quote.filter({ status: 'Sold' }, '-created_date', 500),
  });

  const { data: soldPaidQuotes = [] } = useQuery({
    queryKey: ['consultant-commissions-paid-quotes'],
    queryFn: () => base44.entities.Quote.filter({ status: 'Sold Paid in Full' }, '-created_date', 500),
  });

  const rows = useMemo(() => {
    const allSold = [...quotes, ...soldPaidQuotes];
    const byRep = {};

    allSold.forEach(q => {
      const name = q.sales_rep_name || 'Unknown';
      const email = q.sales_rep_email || name;
      if (!byRep[email]) {
        byRep[email] = { name, email, earned: 0, paid: 0, outstanding: 0, jobCount: 0 };
      }
      const amount = q.commission_amount || 0;
      byRep[email].earned += amount;
      byRep[email].jobCount += 1;
      if (q.consultant_paid) {
        byRep[email].paid += amount;
      } else {
        byRep[email].outstanding += amount;
      }
    });

    return Object.values(byRep).sort((a, b) => b.earned - a.earned);
  }, [quotes, soldPaidQuotes]);

  const totals = useMemo(() => ({
    earned: rows.reduce((s, r) => s + r.earned, 0),
    paid: rows.reduce((s, r) => s + r.paid, 0),
    outstanding: rows.reduce((s, r) => s + r.outstanding, 0),
    jobCount: rows.reduce((s, r) => s + r.jobCount, 0),
  }), [rows]);

  return (
    <Card className="overflow-hidden">
      <div className="p-5 border-b flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-indigo-50 flex items-center justify-center">
          <Users className="w-5 h-5 text-indigo-600" />
        </div>
        <div>
          <h3 className="font-semibold text-foreground">Consultant Commissions</h3>
          <p className="text-xs text-muted-foreground">Earned, paid, and outstanding per sales consultant</p>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="w-6 h-6 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : rows.length === 0 ? (
        <div className="py-12 text-center text-sm text-muted-foreground">No sold quotes with commission data found.</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted/50 border-b">
                <th className="text-left text-xs font-semibold text-muted-foreground px-5 py-3">Consultant</th>
                <th className="text-right text-xs font-semibold text-muted-foreground px-5 py-3">Jobs</th>
                <th className="text-right text-xs font-semibold text-muted-foreground px-5 py-3">Total Earned</th>
                <th className="text-right text-xs font-semibold text-muted-foreground px-5 py-3">Paid Out</th>
                <th className="text-right text-xs font-semibold text-muted-foreground px-5 py-3">Outstanding</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={row.email} className="border-b last:border-0 hover:bg-muted/20 transition-colors">
                  <td className="px-5 py-3">
                    <div className="font-medium text-foreground">{row.name}</div>
                    <div className="text-xs text-muted-foreground">{row.email}</div>
                  </td>
                  <td className="px-5 py-3 text-right text-muted-foreground">{row.jobCount}</td>
                  <td className="px-5 py-3 text-right font-semibold">{formatCurrency(row.earned)}</td>
                  <td className="px-5 py-3 text-right">
                    <span className="text-emerald-700 font-medium">{formatCurrency(row.paid)}</span>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <span className={row.outstanding > 0 ? 'text-amber-700 font-semibold' : 'text-muted-foreground'}>
                      {formatCurrency(row.outstanding)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-muted/40 border-t-2 border-border">
                <td className="px-5 py-3 text-xs font-bold text-foreground uppercase tracking-wide">Totals</td>
                <td className="px-5 py-3 text-right text-xs font-bold">{totals.jobCount}</td>
                <td className="px-5 py-3 text-right text-sm font-bold">{formatCurrency(totals.earned)}</td>
                <td className="px-5 py-3 text-right text-sm font-bold text-emerald-700">{formatCurrency(totals.paid)}</td>
                <td className="px-5 py-3 text-right text-sm font-bold text-amber-700">{formatCurrency(totals.outstanding)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </Card>
  );
}