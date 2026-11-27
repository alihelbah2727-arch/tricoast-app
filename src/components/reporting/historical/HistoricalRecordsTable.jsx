import React, { useEffect, useMemo, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Loader2, Search, SearchX } from 'lucide-react';
import { formatCurrency } from '@/lib/reportingCurrency';

const PAGE_SIZE = 50;

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Every stored row of one historical import, read from the server a page at a
// time so a 40,000-row workbook never has to be pulled into the browser.
export default function HistoricalRecordsTable({ importId, region = 'all', regions = null }) {
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const query = useMemo(() => {
    const q = { import_id: importId };
    if (region && region !== 'all') q.region = region;
    else if (regions?.length) q.region = { $in: regions };
    if (term) {
      const rx = { $regex: escapeRegex(term), $options: 'i' };
      q.$or = [{ customer_name: rx }, { lead_number: rx }, { email: rx }, { city: rx }];
    }
    return q;
  }, [importId, region, regions, term]);

  const {
    data,
    isLoading,
    isFetching,
    fetchNextPage,
    hasNextPage,
  } = useInfiniteQuery({
    queryKey: ['historical-lead-records', importId, region, regions?.join('|') || 'all', term],
    enabled: Boolean(importId),
    initialPageParam: null,
    queryFn: ({ pageParam }) =>
      base44.entities.HistoricalLead.filter(query, {
        sort: '-lead_date',
        limit: PAGE_SIZE,
        ...(pageParam ? { cursor: pageParam } : {}),
      }),
    getNextPageParam: (lastPage) => (lastPage?.has_more ? lastPage.next_cursor : undefined),
  });

  const rows = useMemo(
    () => (data?.pages || []).flatMap((page) => (Array.isArray(page) ? page : page?.items || [])),
    [data],
  );

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search customer, lead number, email or city…"
          className="pl-9 h-9 text-sm"
        />
      </div>

      <div className="max-h-[55vh] overflow-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-muted/90 backdrop-blur">
            <tr className="text-xs uppercase tracking-wide text-muted-foreground">
              <th className="py-2 px-3 text-left font-medium">Lead #</th>
              <th className="py-2 px-3 text-left font-medium">Customer</th>
              <th className="py-2 px-3 text-left font-medium">Status</th>
              <th className="py-2 px-3 text-left font-medium">Region</th>
              <th className="py-2 px-3 text-left font-medium">Rep</th>
              <th className="py-2 px-3 text-left font-medium">Source</th>
              <th className="py-2 px-3 text-left font-medium whitespace-nowrap">Lead date</th>
              <th className="py-2 px-3 text-right font-medium">Revenue</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-muted-foreground">
                  <Loader2 className="w-4 h-4 animate-spin inline mr-2" /> Loading records…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-muted-foreground">
                  <SearchX className="w-4 h-4 inline mr-2" />
                  {term ? 'No records match this search.' : 'This import has no stored rows.'}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id} className="border-t align-top">
                  <td className="py-2 px-3 whitespace-nowrap font-medium">{row.lead_number || '—'}</td>
                  <td className="py-2 px-3">
                    <span className="font-medium">{row.customer_name || '—'}</span>
                    {row.matched ? (
                      <Badge variant="outline" className="ml-1.5 text-[10px] text-emerald-700 border-emerald-300">
                        In system
                      </Badge>
                    ) : null}
                    {row.email ? <span className="block text-xs text-muted-foreground">{row.email}</span> : null}
                  </td>
                  <td className="py-2 px-3 whitespace-nowrap">{row.status || row.status_raw || '—'}</td>
                  <td className="py-2 px-3 whitespace-nowrap">{row.region || '—'}</td>
                  <td className="py-2 px-3 whitespace-nowrap">{row.assigned_to_name || '—'}</td>
                  <td className="py-2 px-3 whitespace-nowrap text-muted-foreground">{row.source || '—'}</td>
                  <td className="py-2 px-3 whitespace-nowrap text-muted-foreground">{row.lead_date || '—'}</td>
                  <td className="py-2 px-3 text-right tabular-nums">
                    {row.revenue ? formatCurrency(row.revenue) : '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          Showing {rows.length.toLocaleString()} record{rows.length === 1 ? '' : 's'}
          {term ? ' matching the search' : ''}.
        </p>
        {hasNextPage ? (
          <Button variant="outline" size="sm" onClick={() => fetchNextPage()} disabled={isFetching}>
            {isFetching ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : null}
            Load more
          </Button>
        ) : null}
      </div>
    </div>
  );
}