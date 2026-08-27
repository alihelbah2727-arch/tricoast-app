import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useNavigate } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { DollarSign, CheckCircle2, Clock, ExternalLink, ChevronDown, ChevronRight } from 'lucide-react';
import { Card } from '@/components/ui/card';
import AddonContractDialog from '@/components/finance/AddonContractDialog';

export default function PaymentMilestonesSection() {
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(false);

  const { data: quotes = [] } = useQuery({
    queryKey: ['ops-quotes-sold'],
    queryFn: () => base44.entities.Quote.filter({ status: 'Sold' }, '-updated_date', 300),
  });

  const { data: quoteReports = [] } = useQuery({
    queryKey: ['ops-quote-reports'],
    queryFn: () => base44.entities.QuoteReport.list(null, 500),
  });

  const quoteMap = useMemo(() => {
    const m = {};
    quotes.forEach(q => { m[q.id] = q; });
    return m;
  }, [quotes]);

  const rows = useMemo(() => {
    return quoteReports
      .filter(r => r.quote_id && quoteMap[r.quote_id] && (r.payment_1_date || r.payment_2_date))
      .map(r => ({
        report: r,
        quote: quoteMap[r.quote_id],
      }))
      .sort((a, b) => {
        // Sort by most recent payment date
        const aDate = a.report.payment_2_date || a.report.payment_1_date || '';
        const bDate = b.report.payment_2_date || b.report.payment_1_date || '';
        return bDate.localeCompare(aDate);
      });
  }, [quoteReports, quoteMap]);

  const pmt1Count = rows.filter(r => r.report.payment_1_date).length;
  const pmt2Count = rows.filter(r => r.report.payment_2_date && r.report.payment_2_verified).length;
  const pendingPmt2 = rows.filter(r => r.report.payment_1_date && (!r.report.payment_2_date || !r.report.payment_2_verified)).length;

  const formatDate = (d) => {
    if (!d) return null;
    try { return format(parseISO(d), 'MMM d, yyyy'); } catch { return d; }
  };

  return (
    <section className="space-y-4">
      {/* Header toggle */}
      <button
        onClick={() => setExpanded(e => !e)}
        className="flex items-center gap-2 w-full text-left group"
      >
        <DollarSign className="w-5 h-5 text-green-600" />
        <h2 className="text-lg font-semibold">Payment Milestones</h2>
        {expanded ? <ChevronDown className="w-4 h-4 text-muted-foreground ml-1" /> : <ChevronRight className="w-4 h-4 text-muted-foreground ml-1" />}
      </button>

      {expanded && (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="p-4 flex items-center gap-4">
              <div className="w-10 h-10 rounded-xl bg-green-100 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5 text-green-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{pmt1Count}</p>
                <p className="text-sm text-muted-foreground">Payment 1 Collected</p>
              </div>
            </Card>
            <Card className="p-4 flex items-center gap-4">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5 text-emerald-700" />
              </div>
              <div>
                <p className="text-2xl font-bold">{pmt2Count}</p>
                <p className="text-sm text-muted-foreground">Payment 2 Verified</p>
              </div>
            </Card>
            <Card className="p-4 flex items-center gap-4">
              <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5 text-amber-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{pendingPmt2}</p>
                <p className="text-sm text-muted-foreground">Awaiting Payment 2</p>
              </div>
            </Card>
          </div>

          {/* Table */}
          {rows.length === 0 ? (
            <Card className="p-8 text-center text-muted-foreground text-sm">No payment milestones recorded yet.</Card>
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted/50 border-b">
                      <th className="text-left px-4 py-3 font-semibold text-xs text-muted-foreground uppercase tracking-wider">Customer</th>
                      <th className="text-left px-4 py-3 font-semibold text-xs text-muted-foreground uppercase tracking-wider">Quote #</th>
                      <th className="text-left px-4 py-3 font-semibold text-xs text-muted-foreground uppercase tracking-wider">Payment 1</th>
                      <th className="text-left px-4 py-3 font-semibold text-xs text-muted-foreground uppercase tracking-wider">Payment 2</th>
                      <th className="text-left px-4 py-3 font-semibold text-xs text-muted-foreground uppercase tracking-wider">Add-on</th>
                      <th className="text-left px-4 py-3 font-semibold text-xs text-muted-foreground uppercase tracking-wider">Status</th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {rows.map(({ report, quote }) => {
                      const pmt2Verified = report.payment_2_date && report.payment_2_verified;
                      const awaitingPmt2 = report.payment_1_date && !pmt2Verified;
                      return (
                        <tr key={report.id} className="hover:bg-muted/20 transition-colors">
                          <td className="px-4 py-3 font-medium">{quote.customer_name}</td>
                          <td className="px-4 py-3 font-mono text-xs text-primary">{quote.quote_number || '—'}</td>
                          <td className="px-4 py-3">
                            {report.payment_1_date ? (
                              <span className="flex items-center gap-1.5 text-green-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {formatDate(report.payment_1_date)}
                              </span>
                            ) : <span className="text-muted-foreground">—</span>}
                          </td>
                          <td className="px-4 py-3">
                            {pmt2Verified ? (
                              <span className="flex items-center gap-1.5 text-emerald-700">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {formatDate(report.payment_2_date)}
                              </span>
                            ) : report.payment_2_date ? (
                              <span className="flex items-center gap-1.5 text-amber-600">
                                <Clock className="w-3.5 h-3.5" />
                                {formatDate(report.payment_2_date)} (pending)
                              </span>
                            ) : <span className="text-muted-foreground">—</span>}
                          </td>
                          <td className="px-4 py-3">
                            <AddonContractDialog report={report} quote={quote} triggerStyle="badge" />
                          </td>
                          <td className="px-4 py-3">
                            {pmt2Verified ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-700">Complete</span>
                            ) : awaitingPmt2 ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-amber-700">Awaiting Pmt 2</span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">In Progress</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              onClick={() => navigate(`/quote/${quote.id}`)}
                              className="text-muted-foreground hover:text-primary transition-colors"
                              title="Open quote"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}
    </section>
  );
}