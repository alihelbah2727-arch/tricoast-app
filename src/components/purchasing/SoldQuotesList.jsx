import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Search, FileText } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { formatCurrency, getAddOnType } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import AddOnTypeBadge from '@/components/quote/AddOnTypeBadge';
import PurchasingActionMenu from '@/components/purchasing/PurchasingActionMenu';

export default function SoldQuotesList() {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All'); // All | Sold | P1 Verified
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

  const filtered = useMemo(() => {
    let result = quotes;

    // Don't apply P1 filter until reports are loaded to avoid false negatives
    if (!reportsLoading) {
      if (filter === 'P1 Verified') {
        result = result.filter(q => reportMap[q.id]?.payment_1_verified === true);
      } else if (filter === 'Sold') {
        result = result.filter(q => !reportMap[q.id]?.payment_1_verified);
      }
    }

    if (filter === 'Add-on') {
      result = result.filter(q => !!getAddOnType(q));
    }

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
  }, [quotes, reports, reportMap, filter, search]);

  const isLoading = quotesLoading || reportsLoading;

  const p1VerifiedCount = useMemo(() => reportsLoading ? null : quotes.filter(q => reportMap[q.id]?.payment_1_verified).length, [quotes, reportMap, reportsLoading]);
  const soldCount = useMemo(() => reportsLoading ? null : quotes.filter(q => !reportMap[q.id]?.payment_1_verified).length, [quotes, reportMap, reportsLoading]);
  const addOnCount = useMemo(() => quotes.filter(q => !!getAddOnType(q)).length, [quotes]);

  return (
    <div className="space-y-4">
      {/* Summary Badges */}
      <div className="flex flex-wrap gap-3">
        <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-2 text-sm">
          <span className="font-semibold text-blue-800">{quotes.length}</span>
          <span className="text-blue-600 ml-1">Total Sold</span>
        </div>
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-2 text-sm">
          <span className="font-semibold text-amber-800">{soldCount ?? '…'}</span>
          <span className="text-amber-600 ml-1">Awaiting P1</span>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2 text-sm">
          <span className="font-semibold text-emerald-800">{p1VerifiedCount ?? '…'}</span>
          <span className="text-emerald-600 ml-1">P1 Verified</span>
        </div>
        <div className="bg-purple-50 border border-purple-200 rounded-lg px-4 py-2 text-sm">
          <span className="font-semibold text-purple-800">{addOnCount}</span>
          <span className="text-purple-600 ml-1">Add-ons</span>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search customer, quote #, rep, address..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex gap-1.5">
          {['All', 'Sold', 'P1 Verified', 'Add-on'].map(f => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                filter === f
                  ? 'bg-secondary text-secondary-foreground shadow-sm'
                  : 'bg-muted text-muted-foreground hover:bg-muted/80'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <FileText className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">No quotes found</p>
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
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Status</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">P1</th>
                  <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Total</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Date</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Actions</th>
                  </tr>
              </thead>
              <tbody>
                {filtered.map(q => {
                  const report = reportMap[q.id];
                  const p1Verified = report?.payment_1_verified === true;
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
                        <Badge variant="outline" className="text-xs">
                          {q.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        {p1Verified ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                            ✓ Verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200">
                            Pending
                          </span>
                        )}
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
      <p className="text-xs text-muted-foreground">Showing {filtered.length} of {quotes.length} sold quotes</p>
    </div>
  );
}