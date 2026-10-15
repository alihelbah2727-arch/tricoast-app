import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Search, BadgeCheck, FileText } from 'lucide-react';
import { format } from 'date-fns';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { formatCurrency, getAddOnType } from '@/lib/quoteUtils';
import AddOnTypeBadge from '@/components/quote/AddOnTypeBadge';
import PurchasingActionMenu from '@/components/purchasing/PurchasingActionMenu';
import { computeP1VerifiedMap } from '@/lib/p1Verified';

export default function P1VerifiedTab() {
  const [search, setSearch] = useState('');
  const { user } = useAuth();
  const navigate = useNavigate();

  const { data: quotes = [], isLoading: quotesLoading } = useQuery({
    queryKey: ['purchasing-sold-quotes'],
    queryFn: () => base44.entities.Quote.filter(
      { status: { $in: ['Sold', 'Sold Paid in Full'] } },
      '-quote_date',
      2000
    ),
    enabled: !!user,
  });

  const { data: reports = [], isLoading: reportsLoading } = useQuery({
    queryKey: ['purchasing-quote-reports'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 2000),
    enabled: !!user,
    staleTime: 30000,
  });

  const { data: materialOrders = [] } = useQuery({
    queryKey: ['purchasing-material-orders'],
    queryFn: () => base44.entities.MaterialOrder.list('-created_date', 2000),
    enabled: !!user,
    staleTime: 30000,
  });

  const materialOrderMap = useMemo(() => {
    const map = {};
    materialOrders.forEach(o => { if (o.quote_id) map[o.quote_id] = o; });
    return map;
  }, [materialOrders]);

  const reportMap = useMemo(() => {
    const map = {};
    reports.forEach(r => { map[r.quote_id] = r; });
    return map;
  }, [reports]);

  // P1-verified quotes (add-on children inherit from parent's payment_1_verified / addon_payment_verified)
  const p1VerifiedQuotes = useMemo(() => {
    if (reportsLoading) return [];
    const map = computeP1VerifiedMap(quotes, reports);
    return quotes.filter(q => map[q.id] === true);
  }, [quotes, reports, reportsLoading]);

  const filtered = useMemo(() => {
    let result = p1VerifiedQuotes;
    if (search) {
      const s = search.toLowerCase();
      result = result.filter(q =>
        q.customer_name?.toLowerCase().includes(s) ||
        q.quote_number?.toLowerCase().includes(s) ||
        q.sales_rep_name?.toLowerCase().includes(s) ||
        q.customer_address?.toLowerCase().includes(s)
      );
    }
    return result;
  }, [p1VerifiedQuotes, search]);

  const isLoading = quotesLoading || reportsLoading;

  return (
    <div className="space-y-4">
      {/* Header + Summary */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <BadgeCheck className="w-5 h-5 text-emerald-600" />
            P1 Verified
          </h2>
          <p className="text-xs text-muted-foreground">Sold quotes with Payment 1 verified and ready to purchase</p>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2 text-sm">
          <span className="font-semibold text-emerald-800">{isLoading ? '…' : p1VerifiedQuotes.length}</span>
          <span className="text-emerald-600 ml-1">Verified</span>
        </div>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          placeholder="Search customer, quote #, rep, address..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <BadgeCheck className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">
            {search ? 'No P1-verified quotes match your search.' : 'No sold quotes have Payment 1 verified yet.'}
          </p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Quote #</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Customer</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Sales Rep</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Type</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">P1</th>
                  <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Total</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Date</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(q => {
                  const report = reportMap[q.id];
                  const isAddon = !!getAddOnType(q);
                  const inherited = report?.payment_1_verified !== true && (report?.addon_payment_verified === true);
                  return (
                    <tr
                      key={q.id}
                      className="border-b last:border-0 hover:bg-muted/30 transition-colors cursor-pointer"
                      onClick={() => navigate(`/quote/${q.id}`)}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-medium text-primary">{q.quote_number}</span>
                          <AddOnTypeBadge quote={q} />
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{q.customer_name}</div>
                        {q.customer_address && (
                          <div className="text-xs text-muted-foreground truncate max-w-[200px]">{q.customer_address}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{q.sales_rep_name || '—'}</td>
                      <td className="px-4 py-3 text-muted-foreground">{q.renovation_type || '—'}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <BadgeCheck className="w-3 h-3" />{inherited ? 'Verified (add-on)' : 'Verified'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold">{formatCurrency(q.total)}</td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {q.quote_date ? format(new Date(q.quote_date), 'MMM d, yyyy') : '—'}
                      </td>
                      <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                        <PurchasingActionMenu quote={q} materialOrder={materialOrderMap[q.id]} compact />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {!isLoading && <p className="text-xs text-muted-foreground">Showing {filtered.length} of {p1VerifiedQuotes.length} P1-verified quotes</p>}
    </div>
  );
}