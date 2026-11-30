import React, { useEffect, useMemo, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ChevronDown, ChevronRight, Loader2, Search, SearchX } from 'lucide-react';
import { formatCurrency } from '@/lib/reportingCurrency';
import { formatPersonName } from '@/lib/displayName';

const PAGE_SIZE = 50;

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const CORE_FIELDS = [
  ['Lead number', 'lead_number'],
  ['Customer', 'customer_name'],
  ['Email', 'email'],
  ['Phone', 'phone'],
  ['Address', 'address'],
  ['City', 'city'],
  ['Postal code', 'postal_code'],
  ['Region', 'region'],
  ['District', 'district'],
  ['Store #', 'store_number'],
  ['Store name', 'store_name'],
  ['Lead type', 'lead_type'],
  ['Renovation', 'renovation_type'],
  ['Project type', 'project_type'],
  ['Source', 'source'],
  ['Rep', 'assigned_to_name'],
  ['Status (workbook)', 'status_raw'],
  ['Closing reason', 'closing_reason_category'],
  ['Closing notes', 'closing_reason_notes'],
  ['Lead date', 'lead_date'],
  ['Site visit', 'site_visit_date'],
  ['Workbook row', 'source_row'],
];

// Every value of one stored row, including the workbook columns that were kept
// as-is under their own header names.
function detailPairs(row) {
  const pairs = [];
  CORE_FIELDS.forEach(([label, key]) => {
    const value = row[key];
    if (value !== '' && value !== null && value !== undefined && value !== 0) pairs.push([label, String(value)]);
  });
  Object.entries(row.extra || {}).forEach(([label, value]) => {
    if (value !== '' && value !== null && value !== undefined) pairs.push([label, String(value)]);
  });
  return pairs;
}

// Every stored row of one historical import, read from the server a page at a
// time so a 20,000-row workbook never has to be pulled into the browser.
export default function HistoricalRecordsTable({ importId, region = 'all', regions = null }) {
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [expandedId, setExpandedId] = useState('');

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
              <th className="py-2 px-2 text-left font-medium w-8" />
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
                <td colSpan={9} className="py-10 text-center text-muted-foreground">
                  <Loader2 className="w-4 h-4 animate-spin inline mr-2" /> Loading records…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-10 text-center text-muted-foreground">
                  <SearchX className="w-4 h-4 inline mr-2" />
                  {term ? 'No records match this search.' : 'This import has no stored rows.'}
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const open = expandedId === row.id;
                const pairs = open ? detailPairs(row) : [];
                return (
                  <React.Fragment key={row.id}>
                    <tr className="border-t align-top">
                      <td className="py-2 px-2">
                        <button
                          type="button"
                          onClick={() => setExpandedId(open ? '' : row.id)}
                          className="text-muted-foreground hover:text-foreground"
                          aria-label={open ? 'Hide row details' : 'Show row details'}
                        >
                          {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </button>
                      </td>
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
                      <td className="py-2 px-3 whitespace-nowrap">{formatPersonName(row.assigned_to_name) || '—'}</td>
                      <td className="py-2 px-3 whitespace-nowrap text-muted-foreground">{row.source || '—'}</td>
                      <td className="py-2 px-3 whitespace-nowrap text-muted-foreground">{row.lead_date || '—'}</td>
                      <td className="py-2 px-3 text-right tabular-nums">
                        {row.revenue ? formatCurrency(row.revenue) : '—'}
                      </td>
                    </tr>
                    {open ? (
                      <tr className="border-t bg-muted/30">
                        <td />
                        <td colSpan={8} className="py-3 pr-3">
                          <p className="text-[11px] uppercase tracking-wide text-muted-foreground mb-2">
                            Workbook row {row.source_row || '—'} · every stored value
                          </p>
                          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1.5">
                            {pairs.map(([label, value]) => (
                              <div key={label}>
                                <dt className="text-[11px] text-muted-foreground">{label}</dt>
                                <dd className="text-xs whitespace-pre-wrap break-words">{value}</dd>
                              </div>
                            ))}
                          </dl>
                        </td>
                      </tr>
                    ) : null}
                  </React.Fragment>
                );
              })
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