import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';

/**
 * Subcontractor finance figures for the sold jobs currently on screen.
 *
 * The numbers come from the same payables engine the Finance Hub uses
 * (getSubcontractorPayables): trade cost read from the job's saved scope
 * pricing, what Finance has released against it, and the balance still owing.
 * Reusing it means Reporting and the Finance Hub can never disagree.
 */
export default function useSubcontractorFinance(soldQuoteIds) {
  const { data } = useQuery({
    queryKey: ['subcontractor-finance-payables'],
    queryFn: async () => (await base44.functions.invoke('getSubcontractorPayables', {})).data,
    staleTime: 60000,
  });

  const rows = useMemo(() => {
    const list = Array.isArray(data?.rows) ? data.rows : [];
    return list.map((r) => {
      // Keep only the jobs inside the page's region / date / rep filter.
      const jobs = (r.jobs || []).filter(j => !soldQuoteIds || soldQuoteIds.has(j.quoteId));
      const trades = {};
      jobs.forEach((j) => {
        (j.tradeBreakdown || []).forEach((t) => {
          if (!t || !t.trade) return;
          trades[t.trade] = (trades[t.trade] || 0) + (Number(t.amount) || 0);
        });
      });
      const contracted = jobs.reduce((sum, j) => sum + (Number(j.amount) || 0), 0);
      const paid = jobs.reduce((sum, j) => sum + (Number(j.paid) || 0), 0);
      // Job-level lines behind the figures, kept for the drill-down.
      const jobRows = jobs.map(j => {
        const amount = Number(j.amount) || 0;
        const jobPaid = Number(j.paid) || 0;
        return {
          quoteId: j.quoteId,
          quoteNumber: j.quoteNumber,
          customerName: j.customerName,
          quoteDate: j.quoteDate,
          trade: j.trade || (j.tradeBreakdown || []).map(t => t.trade).join(', '),
          contracted: amount,
          paid: jobPaid,
          balance: Math.max(0, amount - jobPaid),
        };
      });
      return {
        name: r.name,
        isActive: r.isActive !== false,
        trade: r.trade,
        trades,
        jobRows,
        jobCount: jobs.length,
        contracted,
        paid,
        balance: Math.max(0, contracted - paid),
      };
    })
      .filter(r => r.jobCount > 0 || r.contracted > 0 || r.paid > 0)
      .sort((a, b) => b.balance - a.balance || b.contracted - a.contracted);
  }, [data, soldQuoteIds]);

  const totals = useMemo(() => ({
    contracted: rows.reduce((sum, r) => sum + r.contracted, 0),
    paid: rows.reduce((sum, r) => sum + r.paid, 0),
    balance: rows.reduce((sum, r) => sum + r.balance, 0),
    count: rows.length,
    owingCount: rows.filter(r => r.balance > 0).length,
  }), [rows]);

  return { rows, totals };
}