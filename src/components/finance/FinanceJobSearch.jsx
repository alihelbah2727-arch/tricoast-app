import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, Filter, ChevronRight, FileText, CheckCircle2, Clock, DollarSign } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/lib/quoteUtils';
import { computeArchivedSet } from '@/lib/jobArchived';

const STATUS_FILTERS = ['All', 'Sold', 'Sold Paid in Full', 'Unsigned', 'Overdue', 'Archived'];

export default function FinanceJobSearch() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [showFilters, setShowFilters] = useState(false);

  const { data: quotes = [], isLoading } = useQuery({
    queryKey: ['finance-job-search-quotes'],
    queryFn: async () => {
      const [sold, soldPif, approved] = await Promise.all([
        base44.entities.Quote.filter({ status: 'Sold' }, '-created_date', 1000),
        base44.entities.Quote.filter({ status: 'Sold Paid in Full' }, '-created_date', 500),
        base44.entities.Quote.filter({ status: 'Approved' }, '-created_date', 500),
      ]);
      return [...sold, ...soldPif, ...approved];
    },
    staleTime: 60000,
  });

  const { data: reports = [] } = useQuery({
    queryKey: ['finance-job-search-reports'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 2000),
    staleTime: 60000,
  });

  const archivedSet = useMemo(() => computeArchivedSet(quotes, reports), [quotes, reports]);
  const reportMap = useMemo(() => {
    const m = {};
    reports.forEach(r => { if (r.quote_id) m[r.quote_id] = r; });
    return m;
  }, [reports]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = quotes;
    if (q) {
      list = list.filter(item =>
        (item.customer_name || '').toLowerCase().includes(q) ||
        (item.quote_number || '').toLowerCase().includes(q) ||
        (item.renovation_type || '').toLowerCase().includes(q)
      );
    }
    if (statusFilter === 'Sold') list = list.filter(i => i.status === 'Sold' && !archivedSet.has(i.id));
    else if (statusFilter === 'Sold Paid in Full') list = list.filter(i => i.status === 'Sold Paid in Full' && !archivedSet.has(i.id));
    else if (statusFilter === 'Unsigned') list = list.filter(i => !i.customer_signature && !i.signed_contract_url && !archivedSet.has(i.id));
    else if (statusFilter === 'Overdue') {
      list = list.filter(i => {
        if (!i.quote_date) return false;
        return Math.floor((Date.now() - new Date(i.quote_date).getTime()) / 86400000) > 30;
      });
    } else if (statusFilter === 'Archived') list = list.filter(i => archivedSet.has(i.id));
    else list = list.filter(i => !archivedSet.has(i.id));
    return list.slice(0, 100);
  }, [quotes, query, statusFilter, archivedSet]);

  const totalPipeline = useMemo(() => results.reduce((sum, q) => sum + (q.total || 0), 0), [results]);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Job Search</h2>
        <p className="text-sm text-muted-foreground">Find jobs by customer, quote number, or renovation type</p>
      </div>

      <Card className="p-4">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search customer, quote #, or renovation type..."
              className="pl-9 pr-9"
            />
            {query && (
              <button
                onClick={() => setQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <Button
            variant={showFilters ? 'default' : 'outline'}
            size="default"
            onClick={() => setShowFilters(s => !s)}
            className="gap-1.5"
          >
            <Filter className="w-4 h-4" />
            Filters
          </Button>
        </div>

        {showFilters && (
          <div className="flex flex-wrap gap-1.5 mt-3 pt-3 border-t">
            {STATUS_FILTERS.map(f => (
              <button
                key={f}
                onClick={() => setStatusFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  statusFilter === f ? 'bg-primary text-primary-foreground shadow-sm' : 'bg-muted text-muted-foreground hover:bg-muted/80'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between mt-3 pt-3 border-t text-xs text-muted-foreground">
          <span>{results.length} job{results.length !== 1 ? 's' : ''} found</span>
          <span className="flex items-center gap-1">
            <DollarSign className="w-3 h-3" />
            Pipeline: <span className="font-semibold text-foreground">{formatCurrency(totalPipeline)}</span>
          </span>
        </div>
      </Card>

      <Card className="p-0 overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-sm text-muted-foreground">Loading jobs...</div>
        ) : results.length === 0 ? (
          <div className="p-8 text-center">
            <FileText className="w-8 h-8 text-muted-foreground mx-auto mb-2 opacity-50" />
            <p className="text-sm text-muted-foreground">No jobs match your search.</p>
          </div>
        ) : (
          <div className="divide-y max-h-[32rem] overflow-y-auto">
            {results.map(q => {
              const r = reportMap[q.id];
              const signed = q.customer_signature || q.signed_contract_url;
              const isOverdue = q.quote_date && Math.floor((Date.now() - new Date(q.quote_date).getTime()) / 86400000) > 30;
              const isArchived = archivedSet.has(q.id);
              return (
                <button
                  key={q.id}
                  onClick={() => navigate(`/quote/${q.id}`)}
                  className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted/40 transition-colors text-left"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-medium truncate">{q.customer_name || 'Unnamed'}</p>
                      {q.parent_quote_id && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-semibold">Add-On</span>
                      )}
                      {isArchived && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-200 text-slate-700 font-semibold">Archived</span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      {q.quote_number} · {q.renovation_type || '—'} · {q.status}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isOverdue && !isArchived && (
                      <span className="flex items-center gap-1 text-[11px] text-amber-600 font-medium">
                        <Clock className="w-3 h-3" />Overdue
                      </span>
                    )}
                    {!signed && !isArchived && (
                      <span className="text-[11px] text-rose-600 font-medium">Unsigned</span>
                    )}
                    {signed && !isArchived && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    )}
                    <span className="text-sm font-semibold text-right w-24">{formatCurrency(q.total || 0)}</span>
                    <ChevronRight className="w-4 h-4 text-muted-foreground" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}