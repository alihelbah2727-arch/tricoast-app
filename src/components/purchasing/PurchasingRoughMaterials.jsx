import React, { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Search, FileText, Hammer, CheckCircle2, Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { formatCurrency } from '@/lib/quoteUtils';
import RoughMaterialsEditModal from '@/components/scheduling/RoughMaterialsEditModal';

const FILTERS = ['All', 'Needs Generation', 'Generated', 'Approved'];

export default function PurchasingRoughMaterials() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [activeQuote, setActiveQuote] = useState(null);

  const { data: quotes = [], isLoading: quotesLoading } = useQuery({
    queryKey: ['purchasing-rough-quotes'],
    queryFn: () => base44.entities.Quote.filter(
      { status: { $in: ['Sold', 'Sold Paid in Full'] }, is_active: { $ne: false } },
      '-quote_date',
      2000
    ),
  });

  const { data: roughLists = [], isLoading: listsLoading } = useQuery({
    queryKey: ['purchasing-rough-lists'],
    queryFn: () => base44.entities.RoughMaterialList.list('-created_date', 3000),
    staleTime: 30000,
  });

  const latestListByQuote = useMemo(() => {
    const map = {};
    for (const r of roughLists) {
      const key = r.quote_number;
      if (!key) continue;
      if (!map[key] || new Date(r.created_date) > new Date(map[key].created_date)) {
        map[key] = r;
      }
    }
    return map;
  }, [roughLists]);

  const statusOf = (q) => {
    const list = latestListByQuote[q.quote_number];
    if (!list) return 'none';
    return list.status === 'approved' ? 'approved' : 'generated';
  };

  const filtered = useMemo(() => {
    let result = quotes;
    if (filter === 'Needs Generation') result = result.filter(q => statusOf(q) === 'none');
    else if (filter === 'Generated') result = result.filter(q => statusOf(q) === 'generated');
    else if (filter === 'Approved') result = result.filter(q => statusOf(q) === 'approved');
    if (search) {
      const s = search.toLowerCase();
      result = result.filter(q =>
        q.customer_name?.toLowerCase().includes(s) ||
        q.quote_number?.toLowerCase().includes(s) ||
        q.sales_rep_name?.toLowerCase().includes(s) ||
        q.renovation_type?.toLowerCase().includes(s)
      );
    }
    return result;
  }, [quotes, filter, search, latestListByQuote]);

  const counts = useMemo(() => ({
    none: quotes.filter(q => statusOf(q) === 'none').length,
    generated: quotes.filter(q => statusOf(q) === 'generated').length,
    approved: quotes.filter(q => statusOf(q) === 'approved').length,
  }), [quotes, latestListByQuote]);

  const isLoading = quotesLoading || listsLoading;

  return (
    <div className="space-y-4">
      {/* Summary */}
      <div className="flex flex-wrap gap-3">
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-2 text-sm">
          <span className="font-semibold text-amber-800">{counts.none}</span>
          <span className="text-amber-600 ml-1">Needs Generation</span>
        </div>
        <div className="bg-blue-50 border border-blue-200 rounded-lg px-4 py-2 text-sm">
          <span className="font-semibold text-blue-800">{counts.generated}</span>
          <span className="text-blue-600 ml-1">Generated</span>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2 text-sm">
          <span className="font-semibold text-emerald-800">{counts.approved}</span>
          <span className="text-emerald-600 ml-1">Approved</span>
        </div>
      </div>

      {/* Filters + Search */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search customer, quote #, rep, type..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex gap-1.5">
          {FILTERS.map(f => (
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
          <Hammer className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">No quotes match this filter</p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Quote #</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Customer</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Rep</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Type</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Rough Materials</th>
                  <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Total</th>
                  <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(q => {
                  const list = latestListByQuote[q.quote_number];
                  const status = statusOf(q);
                  return (
                    <tr key={q.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3 font-mono font-medium text-primary">{q.quote_number}</td>
                      <td className="px-4 py-3 font-medium">{q.customer_name}</td>
                      <td className="px-4 py-3 text-muted-foreground">{q.sales_rep_name || '—'}</td>
                      <td className="px-4 py-3 text-muted-foreground">{q.renovation_type || '—'}</td>
                      <td className="px-4 py-3">
                        {status === 'none' && (
                          <Badge variant="outline" className="text-xs bg-amber-50 text-amber-700 border-amber-200">
                            Not generated
                          </Badge>
                        )}
                        {status === 'generated' && (
                          <Badge variant="outline" className="text-xs bg-blue-50 text-blue-700 border-blue-200">
                            Generated
                          </Badge>
                        )}
                        {status === 'approved' && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approved
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold">{formatCurrency(q.total)}</td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs gap-1 text-amber-700 border-amber-200 hover:bg-amber-50"
                          onClick={() => setActiveQuote(q)}
                        >
                          <Hammer className="w-3 h-3" /> Rough Materials
                        </Button>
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

      {activeQuote && (
        <RoughMaterialsEditModal
          quote={activeQuote}
          open={!!activeQuote}
          onClose={() => {
            setActiveQuote(null);
            queryClient.invalidateQueries({ queryKey: ['purchasing-rough-lists'] });
          }}
        />
      )}
    </div>
  );
}