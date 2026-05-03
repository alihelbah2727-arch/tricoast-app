import React, { useState } from 'react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { formatCurrency } from '@/lib/quoteUtils';
import { Search, ChevronDown, ChevronUp } from 'lucide-react';

export default function ContractorPayoutSummary({ contractors, reports, quotes }) {
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState('name');
  const [sortDir, setSortDir] = useState('asc');

  // Build a map of quoteId -> total verified payments
  const paymentMap = {};
  reports.forEach(r => {
    const paid =
      (r.payment_1_verified ? r.payment_1_amount || 0 : 0) +
      (r.payment_2_verified ? r.payment_2_amount || 0 : 0) +
      (r.payment_3_verified ? r.payment_3_amount || 0 : 0);
    const total =
      (r.payment_1_amount || 0) +
      (r.payment_2_amount || 0) +
      (r.payment_3_amount || 0);
    paymentMap[r.quote_id] = { paid, total };
  });

  const quoteMap = {};
  quotes.forEach(q => { quoteMap[q.id] = q; });

  // Build per-contractor rows
  const rows = contractors
    .filter(c => c.jobs?.length > 0)
    .map(c => {
      const totalEstimate = c.jobs.reduce((s, j) => s + (j.tradeCost || 0), 0);
      const totalPaid = c.jobs.reduce((s, j) => {
        const p = paymentMap[j.quoteId];
        if (!p) return s;
        // Pro-rate: paid * (tradeCost / quoteTotal) to estimate contractor's share
        const quoteTotal = quoteMap[j.quoteId]?.total || 0;
        if (quoteTotal <= 0 || j.tradeCost <= 0) return s;
        const share = j.tradeCost / quoteTotal;
        return s + p.paid * share;
      }, 0);
      const outstanding = Math.max(0, totalEstimate - totalPaid);
      const pct = totalEstimate > 0 ? Math.round((totalPaid / totalEstimate) * 100) : 0;

      return {
        name: c.name,
        trade: c.trade,
        jobCount: c.jobs.length,
        totalEstimate,
        totalPaid,
        outstanding,
        pct,
      };
    })
    .filter(r => !search || r.name?.toLowerCase().includes(search.toLowerCase()));

  const toggleSort = (key) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };

  const sorted = [...rows].sort((a, b) => {
    const av = a[sortKey] ?? '';
    const bv = b[sortKey] ?? '';
    if (typeof av === 'number') return sortDir === 'asc' ? av - bv : bv - av;
    return sortDir === 'asc' ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
  });

  const SortIcon = ({ col }) => {
    if (sortKey !== col) return null;
    return sortDir === 'asc' ? <ChevronUp className="w-3 h-3 inline ml-0.5" /> : <ChevronDown className="w-3 h-3 inline ml-0.5" />;
  };

  const totals = sorted.reduce((acc, r) => ({
    estimate: acc.estimate + r.totalEstimate,
    paid: acc.paid + r.totalPaid,
    outstanding: acc.outstanding + r.outstanding,
  }), { estimate: 0, paid: 0, outstanding: 0 });

  if (rows.length === 0) return null;

  const th = (label, col) => (
    <th
      className="text-left text-xs font-semibold text-muted-foreground px-4 py-2.5 cursor-pointer select-none hover:text-foreground whitespace-nowrap"
      onClick={() => toggleSort(col)}
    >
      {label}<SortIcon col={col} />
    </th>
  );

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b gap-3 flex-wrap">
        <div>
          <h3 className="text-sm font-semibold">Payout Summary</h3>
          <p className="text-xs text-muted-foreground mt-0.5">Estimated trade cost vs. verified payments received per contractor</p>
        </div>
        <div className="relative w-56">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <Input
            placeholder="Search contractor..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-8 h-8 text-xs"
          />
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="bg-muted/40">
              {th('Contractor', 'name')}
              {th('Trade', 'trade')}
              {th('Jobs', 'jobCount')}
              {th('Estimated Cost', 'totalEstimate')}
              {th('Verified Paid', 'totalPaid')}
              {th('Outstanding', 'outstanding')}
              <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-2.5">Progress</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r, i) => (
              <tr key={r.name} className={`border-t hover:bg-muted/20 transition-colors ${i % 2 === 0 ? '' : 'bg-muted/10'}`}>
                <td className="px-4 py-2.5 text-xs font-semibold">{r.name}</td>
                <td className="px-4 py-2.5 text-xs text-muted-foreground">{r.trade}</td>
                <td className="px-4 py-2.5 text-xs text-center">{r.jobCount}</td>
                <td className="px-4 py-2.5 text-xs font-medium">{formatCurrency(r.totalEstimate)}</td>
                <td className="px-4 py-2.5 text-xs font-semibold text-emerald-600">{formatCurrency(r.totalPaid)}</td>
                <td className={`px-4 py-2.5 text-xs font-semibold ${r.outstanding > 0 ? 'text-orange-600' : 'text-emerald-600'}`}>
                  {r.outstanding > 0 ? formatCurrency(r.outstanding) : '✓ Paid'}
                </td>
                <td className="px-4 py-2.5 min-w-[100px]">
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${r.pct >= 100 ? 'bg-emerald-500' : r.pct >= 50 ? 'bg-amber-400' : 'bg-orange-400'}`}
                        style={{ width: `${Math.min(r.pct, 100)}%` }}
                      />
                    </div>
                    <span className="text-xs text-muted-foreground w-8 text-right">{r.pct}%</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-border bg-muted/30">
              <td colSpan={3} className="px-4 py-2.5 text-xs font-bold">Total</td>
              <td className="px-4 py-2.5 text-xs font-bold">{formatCurrency(totals.estimate)}</td>
              <td className="px-4 py-2.5 text-xs font-bold text-emerald-600">{formatCurrency(totals.paid)}</td>
              <td className="px-4 py-2.5 text-xs font-bold text-orange-600">{formatCurrency(totals.outstanding)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </Card>
  );
}