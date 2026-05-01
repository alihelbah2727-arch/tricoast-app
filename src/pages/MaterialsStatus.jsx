import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertCircle, CheckCircle2, Search, Package, ExternalLink } from 'lucide-react';
import StatusPill from '@/components/StatusPill';
import { format } from 'date-fns';

const isMaterialComplete = (m) =>
  m.material && m.material.trim() !== '' &&
  m.sku && m.sku.trim() !== '' &&
  m.unit_price > 0;

export default function MaterialsStatus() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'admin';
  const isSalesRep = user?.role === 'user';

  const [search, setSearch] = useState('');
  const [repFilter, setRepFilter] = useState('all');

  // Fetch sold/in-progress quotes that are NOT yet "Ready for Scheduling"
  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['quotes-materials-status', user?.email],
    queryFn: () => {
      if (isAdmin) return base44.entities.Quote.list('-created_date', 300);
      return base44.entities.Quote.filter({ sales_rep_email: user.email }, '-created_date', 300);
    },
    enabled: !!user,
  });

  const { data: allMaterials = [], isLoading: loadingMaterials } = useQuery({
    queryKey: ['all-materials-for-status'],
    queryFn: () => base44.entities.MaterialLineItem.list('-created_date', 2000),
    enabled: !!user,
  });

  // Group materials by quote_id
  const materialsByQuote = useMemo(() => {
    const map = {};
    allMaterials.forEach(m => {
      if (!map[m.quote_id]) map[m.quote_id] = [];
      map[m.quote_id].push(m);
    });
    return map;
  }, [allMaterials]);

  // Admins see all statuses; others only see their sold quotes
  const relevantQuotes = useMemo(() => {
    if (isAdmin) return quotes;
    return quotes.filter(q =>
      q.status === 'Sold' || q.status === 'Sold Paid in Full'
    );
  }, [quotes, isAdmin]);

  const rows = useMemo(() => {
    return relevantQuotes.map(q => {
      const mats = materialsByQuote[q.id] || [];
      const total = mats.length;
      const complete = mats.filter(isMaterialComplete).length;
      const incomplete = total - complete;
      const allDone = total > 0 && incomplete === 0;
      const missingFields = mats
        .filter(m => !isMaterialComplete(m))
        .map(m => {
          const missing = [];
          if (!m.material || m.material.trim() === '') missing.push('name');
          if (!m.sku || m.sku.trim() === '') missing.push('SKU');
          if (!(m.unit_price > 0)) missing.push('unit price');
          return { name: m.material || '(unnamed)', missing };
        });
      return { ...q, mats, total, complete, incomplete, allDone, missingFields };
    });
  }, [relevantQuotes, materialsByQuote]);

  const allReps = useMemo(() =>
    [...new Set(rows.map(r => r.sales_rep_name).filter(Boolean))].sort(),
    [rows]
  );

  const filtered = rows.filter(r => {
    const matchSearch = !search ||
      r.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
      r.quote_number?.toLowerCase().includes(search.toLowerCase());
    const matchRep = repFilter === 'all' || r.sales_rep_name === repFilter;
    return matchSearch && matchRep;
  });

  const readyCount = filtered.filter(r => r.allDone).length;
  const blockedCount = filtered.filter(r => !r.allDone).length;
  const noMaterialsCount = filtered.filter(r => r.total === 0).length;

  const isLoading = loadingQuotes || loadingMaterials;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Materials Status</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Sold quotes and their material completion status for scheduling
        </p>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4 flex items-center gap-4">
          <div className="p-2 rounded-lg bg-amber-100">
            <AlertCircle className="w-5 h-5 text-amber-600" />
          </div>
          <div>
            <p className="text-2xl font-bold">{blockedCount}</p>
            <p className="text-xs text-muted-foreground">Incomplete materials</p>
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-4">
          <div className="p-2 rounded-lg bg-emerald-100">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
          </div>
          <div>
            <p className="text-2xl font-bold">{readyCount}</p>
            <p className="text-xs text-muted-foreground">Materials complete</p>
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-4">
          <div className="p-2 rounded-lg bg-slate-100">
            <Package className="w-5 h-5 text-slate-500" />
          </div>
          <div>
            <p className="text-2xl font-bold">{noMaterialsCount}</p>
            <p className="text-xs text-muted-foreground">No materials added yet</p>
          </div>
        </Card>
      </div>

      {/* Filters */}
      <Card className="p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search by customer or quote #..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        {isAdmin && allReps.length > 0 && (
          <Select value={repFilter} onValueChange={setRepFilter}>
            <SelectTrigger className="w-full sm:w-48">
              <SelectValue placeholder="All Reps" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Reps</SelectItem>
              {allReps.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </Card>

      {/* Table */}
      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <Package className="w-12 h-12 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-muted-foreground text-sm">No sold quotes found</p>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Quote #</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Customer</th>
                  {isAdmin && <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Sales Rep</th>}
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Status</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Materials</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Missing Info</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Date</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {filtered.map(row => (
                  <tr
                    key={row.id}
                    className={`border-b last:border-0 transition-colors ${!row.allDone && row.total > 0 ? 'bg-amber-50/40' : ''}`}
                  >
                    <td className="px-4 py-3 text-sm font-mono font-medium text-primary">{row.quote_number}</td>
                    <td className="px-4 py-3 text-sm font-medium">{row.customer_name}</td>
                    {isAdmin && <td className="px-4 py-3 text-sm text-muted-foreground">{row.sales_rep_name || '—'}</td>}
                    <td className="px-4 py-3"><StatusPill status={row.status} /></td>
                    <td className="px-4 py-3">
                      {row.total === 0 ? (
                        <span className="text-xs text-muted-foreground italic">None added</span>
                      ) : row.allDone ? (
                        <div className="flex items-center gap-1.5 text-emerald-600 text-xs font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          All {row.total} complete
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 text-amber-600 text-xs font-medium">
                          <AlertCircle className="w-3.5 h-3.5" />
                          {row.incomplete}/{row.total} incomplete
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {row.missingFields.length === 0 ? (
                        <span className="text-xs text-muted-foreground">—</span>
                      ) : (
                        <div className="space-y-1">
                          {row.missingFields.slice(0, 3).map((mf, i) => (
                            <div key={i} className="text-xs text-amber-700">
                              <span className="font-medium">{mf.name}:</span>{' '}
                              missing {mf.missing.join(', ')}
                            </div>
                          ))}
                          {row.missingFields.length > 3 && (
                            <div className="text-xs text-muted-foreground">+{row.missingFields.length - 3} more</div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm text-muted-foreground whitespace-nowrap">
                      {row.quote_date ? format(new Date(row.quote_date), 'MMM d, yyyy') : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="gap-1.5 h-8 text-xs"
                        onClick={() => navigate(`/quote/${row.id}`)}
                      >
                        <ExternalLink className="w-3.5 h-3.5" /> Open
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}