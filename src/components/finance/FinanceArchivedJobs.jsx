import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, Archive, ChevronRight } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatCurrency } from '@/lib/quoteUtils';
import { QUOTE_SORT_OPTIONS, sortQuotesByMode } from '@/lib/quoteSortOptions';
import { computeArchivedSet } from '@/lib/jobArchived';

/**
 * Archived jobs for the Finance Job Search tab — all "Sold Paid in Full"
 * (or P3-verified) jobs, grouped separately from the active pipeline.
 * Mirrors the dashboard rule in jobArchived.js.
 */
export default function FinanceArchivedJobs({ soldQuotes = [], quoteReports = [] }) {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [repFilter, setRepFilter] = useState('all');
  const [regionFilter, setRegionFilter] = useState('all');
  const [sortMode, setSortMode] = useState('sold_desc');

  // Reporting grouping: completed jobs (paid in full / P3 verified) are listed
  // here alongside manually archived ones. This never archives the job itself.
  const archivedSet = useMemo(
    () => computeArchivedSet(soldQuotes, quoteReports, { paidInFull: true, paymentThree: true }),
    [soldQuotes, quoteReports]
  );
  const archived = useMemo(() => soldQuotes.filter(q => archivedSet.has(q.id)), [soldQuotes, archivedSet]);

  const repOptions = useMemo(
    () => [...new Set(archived.map(q => q.sales_rep_name).filter(Boolean))].sort(),
    [archived]
  );
  const regionOptions = useMemo(
    () => [...new Set(archived.map(q => q.region).filter(Boolean))].sort(),
    [archived]
  );

  const filtered = useMemo(() => {
    let result = archived;
    if (search.trim()) {
      const s = search.trim().toLowerCase();
      result = result.filter(q =>
        (q.customer_name || '').toLowerCase().includes(s) ||
        (q.quote_number || '').toLowerCase().includes(s) ||
        (q.sales_rep_name || '').toLowerCase().includes(s) ||
        (q.renovation_type || '').toLowerCase().includes(s)
      );
    }
    if (repFilter !== 'all') result = result.filter(q => q.sales_rep_name === repFilter);
    if (regionFilter !== 'all') result = result.filter(q => q.region === regionFilter);
    return sortQuotesByMode(result, sortMode);
  }, [archived, search, repFilter, regionFilter, sortMode]);

  const totalArchived = useMemo(
    () => filtered.reduce((sum, q) => sum + (q.total || 0), 0),
    [filtered]
  );

  return (
    <section>
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
          <Archive className="w-4 h-4" /> Archived Jobs ({archived.length})
        </h2>
        <span className="text-xs text-muted-foreground">
          Total: <span className="font-semibold text-foreground">{formatCurrency(totalArchived)}</span>
        </span>
      </div>

      {archived.length === 0 ? (
        <Card className="p-6 text-center text-sm text-muted-foreground">No archived jobs.</Card>
      ) : (
        <>
          <div className="flex flex-col sm:flex-row gap-2 mb-3">
            <div className="relative flex-1">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
              <Input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search archived jobs..."
                className="pl-8 pr-8 h-9 text-sm"
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            {repOptions.length > 0 && (
              <Select value={repFilter} onValueChange={setRepFilter}>
                <SelectTrigger className="h-9 text-sm w-full sm:w-44"><SelectValue placeholder="All Reps" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Reps</SelectItem>
                  {repOptions.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            {regionOptions.length > 0 && (
              <Select value={regionFilter} onValueChange={setRegionFilter}>
                <SelectTrigger className="h-9 text-sm w-full sm:w-40"><SelectValue placeholder="All Regions" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Regions</SelectItem>
                  {regionOptions.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            <Select value={sortMode} onValueChange={setSortMode}>
              <SelectTrigger className="h-9 text-sm w-full sm:w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                {QUOTE_SORT_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <Card className="divide-y overflow-hidden">
            {filtered.length === 0 ? (
              <div className="p-6 text-center text-sm text-muted-foreground">No archived jobs match your filters.</div>
            ) : (
              filtered.map(q => (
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
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      {q.quote_number} · {q.renovation_type || '—'}{q.sales_rep_name ? ` · ${q.sales_rep_name}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-semibold">Paid in Full</span>
                    <span className="text-sm font-semibold w-24 text-right">{formatCurrency(q.total || 0)}</span>
                    <ChevronRight className="w-4 h-4 text-muted-foreground" />
                  </div>
                </button>
              ))
            )}
          </Card>
        </>
      )}
    </section>
  );
}