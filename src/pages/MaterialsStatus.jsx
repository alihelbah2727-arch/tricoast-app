import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { AlertCircle, CheckCircle2, Search, Package, ExternalLink, ChevronDown, BellRing, Clock } from 'lucide-react';
import StatusPill from '@/components/StatusPill';
import { format } from 'date-fns';

const isMaterialComplete = (m) =>
  m.material && m.material.trim() !== '' &&
  m.sku && m.sku.trim() !== '' &&
  ((m.unit_price || 0) > 0 || (m.material_allowance || 0) > 0);

const formatDate = (d) => {
  if (!d) return '—';
  try { return format(new Date(d + 'T12:00:00'), 'MMM d, yyyy'); } catch { return d; }
};

export default function MaterialsStatus() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = user?.role === 'admin';
  const isPOOrderer = user?.role === 'po_orderer';

  const [search, setSearch] = useState('');
  const [repFilter, setRepFilter] = useState('all');
  const [expandedRows, setExpandedRows] = useState({});

  const { data: quotes = [], isLoading: loadingQuotes } = useQuery({
    queryKey: ['quotes-materials-status', user?.email],
    queryFn: () => {
      if (isAdmin || isPOOrderer) return base44.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full'] } }, '-created_date', 2000);
      return base44.entities.Quote.filter({ sales_rep_email: user.email, status: { $in: ['Sold', 'Sold Paid in Full'] } }, '-created_date', 2000);
    },
    enabled: !!user,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  const { data: allMaterials = [], isLoading: loadingMaterials } = useQuery({
    queryKey: ['all-materials-for-status'],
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

  const relevantQuotes = useMemo(() =>
    quotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full'),
    [quotes]
  );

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
  const blockedCount = filtered.filter(r => !r.allDone && r.total > 0).length;
  const noMaterialsCount = filtered.filter(r => r.total === 0).length;
  const notifiedCount = filtered.filter(r => r.materials_completion_notified).length;

  // ETA changes: materials with a recorded eta_change_reason, sorted newest first
  const etaChangedMaterials = useMemo(() =>
    allMaterials
      .filter(m => m.eta_change_reason && m.eta)
      .sort((a, b) => new Date(b.updated_date) - new Date(a.updated_date)),
    [allMaterials]
  );

  const quotesById = useMemo(() => {
    const map = {};
    quotes.forEach(q => { map[q.id] = q; });
    return map;
  }, [quotes]);

  const isLoading = loadingQuotes || loadingMaterials;

  const toggleRow = (id) => setExpandedRows(prev => ({ ...prev, [id]: !prev[id] }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Materials Status</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Sold quotes and their material completion status for scheduling
        </p>
      </div>

      <Tabs defaultValue="status">
        <TabsList>
          <TabsTrigger value="status">Materials Status</TabsTrigger>
          <TabsTrigger value="eta-changes">
            <Clock className="w-3.5 h-3.5 mr-1.5" />
            ETA Changes
            {etaChangedMaterials.length > 0 && (
              <span className="ml-1.5 bg-amber-500 text-white text-xs rounded-full px-1.5 py-0.5 leading-none">
                {etaChangedMaterials.length}
              </span>
            )}
          </TabsTrigger>
        </TabsList>

        {/* ── ETA CHANGES TAB ── */}
        <TabsContent value="eta-changes" className="mt-4">
          {isLoading ? (
            <div className="flex justify-center py-20">
              <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
            </div>
          ) : etaChangedMaterials.length === 0 ? (
            <Card className="p-12 text-center">
              <Clock className="w-12 h-12 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-muted-foreground text-sm">No ETA changes recorded yet</p>
            </Card>
          ) : (
            <Card className="overflow-hidden">
              <div className="px-4 py-3 border-b bg-amber-50">
                <p className="text-xs text-amber-700 font-medium">
                  All online-order materials where the ETA was changed. Scheduling users are notified by email when changes occur.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Material</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Quote / Customer</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Current ETA</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Reason for Change</th>
                      <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Changed On</th>
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody>
                    {etaChangedMaterials.map(m => {
                      const q = quotesById[m.quote_id];
                      return (
                        <tr key={m.id} className="border-b hover:bg-muted/20 transition-colors">
                          <td className="px-4 py-3 text-sm font-medium max-w-[200px] truncate">{m.material}</td>
                          <td className="px-4 py-3 text-sm">
                            {q ? (
                              <>
                                <span className="font-mono text-primary text-xs">{q.quote_number}</span>
                                <span className="block text-xs text-muted-foreground truncate max-w-[160px]">{q.customer_name}</span>
                              </>
                            ) : <span className="text-muted-foreground">—</span>}
                          </td>
                          <td className="px-4 py-3">
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-0.5">
                              <Clock className="w-3 h-3" />
                              {formatDate(m.eta)}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground max-w-[220px]">
                            <span className="italic">{m.eta_change_reason}</span>
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                            {m.updated_date ? format(new Date(m.updated_date), 'MMM d, yyyy') : '—'}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {q && (
                              <Button variant="ghost" size="sm" className="gap-1 h-7 text-xs" onClick={() => navigate(`/quote/${m.quote_id}`)}>
                                <ExternalLink className="w-3 h-3" /> Open
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </TabsContent>

        {/* ── STATUS TAB ── */}
        <TabsContent value="status" className="space-y-6 mt-4">
          {/* Summary cards */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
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
            <Card className="p-4 flex items-center gap-4">
              <div className="p-2 rounded-lg bg-blue-100">
                <BellRing className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <p className="text-2xl font-bold">{notifiedCount}</p>
                <p className="text-xs text-muted-foreground">PO orderers notified</p>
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
                        {expandedRows[row.id] && row.missingFields.length > 0 && (
                          <tr className="bg-amber-50/60 border-b">
                            <td colSpan={isAdmin ? 9 : 8} className="px-6 py-3">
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
        </TabsContent>
      </Tabs>
    </div>
  );
}