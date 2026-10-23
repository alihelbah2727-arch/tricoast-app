import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { formatCurrency, tubToShowerFlatAmount } from '@/lib/quoteUtils';
import { AlertTriangle, CheckCircle2, ExternalLink } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

function calcExpectedCommission(total, slabs) {
  const slab = slabs.find(s => total >= s.min_total && total <= s.max_total);
  return slab ? parseFloat(((total * slab.rate) / 100).toFixed(2)) : null;
}

// Tub to Shower below $9,000 pre-tax is expected to be the flat $250, so those
// jobs are audited against the floor rather than a slab percentage. A MERGED
// Tub-to-Shower quote's commission is scoped to the eligible line items (flat
// on the T2S portion, percentage on the rest), which can't be slab-audited from
// quote totals alone — so it is excluded from the discrepancy check (returns
// null) rather than flagged as a false mismatch.
function expectedForQuote(quote, slabs) {
  const isMerged = (quote.merged_from_quote_ids || []).length > 0;
  if (quote.renovation_type === 'Tub to Shower Conversion' && isMerged) return null;
  const flat = tubToShowerFlatAmount(quote.total || 0, quote.subtotal, quote.renovation_type);
  if (flat !== null) return flat;
  return calcExpectedCommission(quote.total || 0, slabs);
}

export default function CommissionAccuracyDashboard() {
  const navigate = useNavigate();
  const [filter, setFilter] = useState('all'); // all | discrepancy | override

  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['sold-quotes-commission-audit'],
    queryFn: () => base44.entities.Quote.filter(
      { status: { $in: ['Sold', 'Sold Paid in Full'] } },
      '-quote_date', 500
    ),
  });

  const { data: slabs = [], isLoading: loadingSlabs } = useQuery({
    queryKey: ['commission-slabs-audit'],
    queryFn: () => base44.entities.CommissionSlab.list('sort_order', 100),
  });

  const auditRows = useMemo(() => {
    if (!slabs.length) return [];
    return quotes.map(q => {
      const stored = q.commission_amount || 0;
      const expected = expectedForQuote(q, slabs);
      const variance = expected !== null ? parseFloat((stored - expected).toFixed(2)) : null;
      const hasDiscrepancy = variance !== null && Math.abs(variance) > 0.5;
      const isOverride = !!q.commission_override_by_finance;
      return { ...q, expected, variance, hasDiscrepancy, isOverride };
    });
  }, [quotes, slabs]);

  const filtered = useMemo(() => {
    if (filter === 'discrepancy') return auditRows.filter(r => r.hasDiscrepancy && !r.isOverride);
    if (filter === 'override') return auditRows.filter(r => r.isOverride);
    return auditRows;
  }, [auditRows, filter]);

  const totalDiscrepancies = auditRows.filter(r => r.hasDiscrepancy && !r.isOverride).length;
  const totalOverrides = auditRows.filter(r => r.isOverride).length;
  const totalVariance = auditRows.reduce((s, r) => s + (r.variance ?? 0), 0);

  const loading = loadingQuotes || loadingSlabs;

  return (
    <div className="space-y-6">
      {/* Metric cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground mb-1">Quotes Audited</p>
          <p className="text-2xl font-bold">{auditRows.length}</p>
          <p className="text-xs text-muted-foreground mt-1">Sold & Sold Paid in Full</p>
        </Card>
        <Card className={`p-4 ${totalDiscrepancies > 0 ? 'border-amber-300 bg-amber-50' : ''}`}>
          <p className="text-xs text-muted-foreground mb-1">Commission Discrepancies</p>
          <p className={`text-2xl font-bold ${totalDiscrepancies > 0 ? 'text-amber-700' : 'text-emerald-600'}`}>{totalDiscrepancies}</p>
          <p className="text-xs text-muted-foreground mt-1">Stored ≠ slab calculation (excl. overrides)</p>
        </Card>
        <Card className={`p-4 ${Math.abs(totalVariance) > 100 ? 'border-red-300 bg-red-50' : ''}`}>
          <p className="text-xs text-muted-foreground mb-1">Total Payout Variance</p>
          <p className={`text-2xl font-bold ${totalVariance < 0 ? 'text-red-600' : totalVariance > 0 ? 'text-emerald-600' : ''}`}>
            {totalVariance >= 0 ? '+' : ''}{formatCurrency(totalVariance)}
          </p>
          <p className="text-xs text-muted-foreground mt-1">Stored minus expected across all quotes</p>
        </Card>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-1 bg-muted rounded-lg p-1 w-fit">
        {[
          { id: 'all', label: `All (${auditRows.length})` },
          { id: 'discrepancy', label: `Discrepancies (${totalDiscrepancies})` },
          { id: 'override', label: `Overrides (${totalOverrides})` },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id)}
            className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${filter === tab.id ? 'bg-white shadow text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Table */}
      <Card className="overflow-hidden">
        {loading ? (
          <div className="flex justify-center py-16">
            <div className="w-7 h-7 border-4 border-muted border-t-primary rounded-full animate-spin" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-3" />
            <p className="text-muted-foreground text-sm">No issues found.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Status</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Quote #</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Customer</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Sales Rep</th>
                  <th className="text-left px-4 py-3 text-xs font-semibold text-muted-foreground">Date</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Quote Total</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Stored Commission</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Expected (Slab)</th>
                  <th className="text-right px-4 py-3 text-xs font-semibold text-muted-foreground">Variance</th>
                  <th className="text-center px-4 py-3 text-xs font-semibold text-muted-foreground"></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row, i) => (
                  <tr
                    key={row.id}
                    className={`border-b last:border-0 transition-colors ${
                      row.hasDiscrepancy && !row.isOverride
                        ? 'bg-amber-50 hover:bg-amber-100'
                        : row.isOverride
                        ? 'bg-blue-50 hover:bg-blue-100'
                        : i % 2 === 0 ? 'hover:bg-muted/30' : 'bg-muted/10 hover:bg-muted/30'
                    }`}
                  >
                    <td className="px-4 py-3">
                      {row.isOverride ? (
                        <Badge variant="outline" className="text-blue-700 border-blue-300 bg-blue-50 text-xs">Override</Badge>
                      ) : row.hasDiscrepancy ? (
                        <Badge variant="outline" className="text-amber-700 border-amber-300 bg-amber-50 text-xs flex items-center gap-1 w-fit">
                          <AlertTriangle className="w-3 h-3" /> Mismatch
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-emerald-700 border-emerald-300 bg-emerald-50 text-xs flex items-center gap-1 w-fit">
                          <CheckCircle2 className="w-3 h-3" /> OK
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono font-medium text-primary">{row.quote_number}</td>
                    <td className="px-4 py-3 font-medium">{row.customer_name}</td>
                    <td className="px-4 py-3 text-muted-foreground">{row.sales_rep_name || '—'}</td>
                    <td className="px-4 py-3 text-muted-foreground">{row.quote_date || '—'}</td>
                    <td className="px-4 py-3 text-right font-semibold">{formatCurrency(row.total)}</td>
                    <td className="px-4 py-3 text-right font-semibold">{formatCurrency(row.commission_amount)}</td>
                    <td className="px-4 py-3 text-right text-muted-foreground">
                      {row.expected !== null ? formatCurrency(row.expected) : '—'}
                    </td>
                    <td className={`px-4 py-3 text-right font-semibold ${
                      row.variance === null ? '' : row.variance > 0.5 ? 'text-emerald-600' : row.variance < -0.5 ? 'text-red-600' : 'text-muted-foreground'
                    }`}>
                      {row.variance !== null
                        ? `${row.variance >= 0 ? '+' : ''}${formatCurrency(row.variance)}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        onClick={() => navigate(`/quote/${row.id}`)}
                        className="text-muted-foreground hover:text-primary transition-colors"
                        title="Open quote"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}