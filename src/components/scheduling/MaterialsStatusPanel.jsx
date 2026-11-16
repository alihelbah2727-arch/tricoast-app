import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertCircle, CheckCircle2, Search, Package, ExternalLink, ChevronDown, BellRing } from 'lucide-react';
import StatusPill from '@/components/StatusPill';
import { format } from 'date-fns';
import { formatLocalDate } from '@/lib/dateUtils';

const isMaterialComplete = (m) =>
  m.material && m.material.trim() !== '' &&
  m.sku && m.sku.trim() !== '' &&
  ((m.unit_price || 0) > 0 || (m.material_allowance || 0) > 0);

export default function MaterialsStatusPanel() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'admin' || user?.role === 'scheduling';

  const [search, setSearch] = useState('');
  const [repFilter, setRepFilter] = useState('all');
  const [expandedRows, setExpandedRows] = useState({});

  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['quotes-materials-status-panel'],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full'] } }, '-created_date', 2000),
    enabled: !!user,
    staleTime: 0,
  });

  const { data: allMaterials = [], isLoading: loadingMaterials } = useQuery({
    queryKey: ['all-materials-for-status-panel'],
    queryFn: async () => {
      // Online lines (and their ETAs) are a small set; always include them so they
      // are never cut off by the page limit on the large material table.
      const [recent, online] = await Promise.all([
        base44.entities.MaterialLineItem.list('-created_date', 2000),
        base44.entities.MaterialLineItem.filter({ source: 'Online' }, '-updated_date', 1000),
      ]);
      const byId = new Map(recent.map(m => [m.id, m]));
      online.forEach(m => byId.set(m.id, m));
      return Array.from(byId.values());
    },
    enabled: !!user,
  });

  const materialsByQuote = useMemo(() => {
    const map = {};
    allMaterials.forEach(m => {
      if (!map[m.quote_id]) map[m.quote_id] = [];
      map[m.quote_id].push(m);
    });
    return map;
  }, [allMaterials]);

  const rows = useMemo(() => {
    return quotes.map(q => {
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
  }, [quotes, materialsByQuote]);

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
  const blockedCount = filtered.filter(r => !r.allDone && r.total > 0).length;
  const noMaterialsCount = filtered.filter(r => r.total === 0).length;
  const notifiedCount = filtered.filter(r => r.materials_completion_notified).length;
  const isLoading = loadingQuotes || loadingMaterials;

  const toggleRow = (id) => setExpandedRows(prev => ({ ...prev, [id]: !prev[id] }));

  return (
    <div className="space-y-5">
      {/* Summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="p-4 flex items-center gap-3">
          <div className="p-2 rounded-lg bg-amber-100">
            <AlertCircle className="w-4 h-4 text-amber-600" />
          </div>
          <div>
            <p className="text-xl font-bold">{blockedCount}</p>
            <p className="text-xs text-muted-foreground">Incomplete</p>
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <div className="p-2 rounded-lg bg-emerald-100">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div>
            <p className="text-xl font-bold">{readyCount}</p>
            <p className="text-xs text-muted-foreground">Complete</p>
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <div className="p-2 rounded-lg bg-slate-100">
            <Package className="w-4 h-4 text-slate-500" />
          </div>
          <div>
            <p className="text-xl font-bold">{noMaterialsCount}</p>
            <p className="text-xs text-muted-foreground">None added</p>
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <div className="p-2 rounded-lg bg-blue-100">
            <BellRing className="w-4 h-4 text-blue-600" />
          </div>
          <div>
            <p className="text-xl font-bold">{notifiedCount}</p>
            <p className="text-xs text-muted-foreground">PO Notified</p>
          </div>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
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
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="flex justify-center py-16">
          <div className="w-7 h-7 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-10 text-center">
          <Package className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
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
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Sales Rep</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Status</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Materials</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Missing Info</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">PO Notified</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Date</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {filtered.map(row => (
                  <React.Fragment key={row.id}>
                    <tr className={`border-b transition-colors ${!row.allDone && row.total > 0 ? 'bg-amber-50/40' : ''}`}>
                      <td className="px-4 py-3 text-sm font-mono font-medium text-primary">{row.quote_number}</td>
                      <td className="px-4 py-3 text-sm font-medium">{row.customer_name}</td>
                      <td className="px-4 py-3 text-sm text-muted-foreground">{row.sales_rep_name || '—'}</td>
                      <td className="px-4 py-3"><StatusPill status={row.status} /></td>
                      <td className="px-4 py-3">
                        {row.total === 0 ? (
                          <span className="text-xs text-muted-foreground italic">None added</span>
                        ) : row.allDone ? (
                          <div className="flex items-center gap-1.5 text-emerald-600 text-xs font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />All {row.total} complete
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 text-amber-600 text-xs font-medium">
                            <AlertCircle className="w-3.5 h-3.5" />{row.incomplete}/{row.total} incomplete
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {row.missingFields.length === 0 ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Complete
                          </span>
                        ) : (
                          <button
                            onClick={() => toggleRow(row.id)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-amber-600 hover:text-amber-800 transition-colors"
                          >
                            <AlertCircle className="w-3.5 h-3.5" />
                            Incomplete
                            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${expandedRows[row.id] ? 'rotate-180' : ''}`} />
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {row.materials_completion_notified ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600">
                            <BellRing className="w-3.5 h-3.5" /> Notified
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-muted-foreground whitespace-nowrap">
                        {row.quote_date ? formatLocalDate(row.quote_date) : '—'}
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
                    {expandedRows[row.id] && row.missingFields.length > 0 && (
                      <tr className="bg-amber-50/60 border-b">
                        <td colSpan={9} className="px-6 py-3">
                          <p className="text-xs font-semibold text-amber-700 mb-2">Materials with missing info:</p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                            {row.missingFields.map((mf, i) => (
                              <div key={i} className="text-xs text-amber-700 bg-amber-100/60 rounded px-2 py-1">
                                <span className="font-medium">{mf.name}</span>
                                <span className="text-amber-600"> — missing {mf.missing.join(', ')}</span>
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}