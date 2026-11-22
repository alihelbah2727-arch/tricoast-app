import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  HardHat, Search, Phone, Mail, ChevronDown, ChevronRight,
  MessageSquare, FileText, MapPin, ExternalLink, BarChart2, AlertCircle, Images, Trash2, ArrowLeft
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import PhotoLightbox from '@/components/gallery/PhotoLightbox';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { formatCurrency } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import ContractorSummaryCards from '@/components/contractor/ContractorSummaryCards';
import ContractorWorkloadChart from '@/components/contractor/ContractorWorkloadChart';
import ContractorPayoutSummary from '@/components/contractor/ContractorPayoutSummary';
import ContactContractorDialog from '@/components/contractor/ContactContractorDialog';
import ContractorInvoiceDialog from '@/components/contractor/ContractorInvoiceDialog';

const TRADE_COLORS = {
  Carpentry:    { bg: 'bg-amber-50',   text: 'text-amber-700',   dot: 'bg-amber-400',   bar: 'bg-amber-400' },
  Countertops:  { bg: 'bg-stone-50',   text: 'text-stone-700',   dot: 'bg-stone-400',   bar: 'bg-stone-400' },
  Electrical:   { bg: 'bg-yellow-50',  text: 'text-yellow-700',  dot: 'bg-yellow-400',  bar: 'bg-yellow-400' },
  Glass:        { bg: 'bg-cyan-50',    text: 'text-cyan-700',    dot: 'bg-cyan-400',    bar: 'bg-cyan-400' },
  HVAC:         { bg: 'bg-emerald-50', text: 'text-emerald-700', dot: 'bg-emerald-400', bar: 'bg-emerald-400' },
  Labour:       { bg: 'bg-slate-50',   text: 'text-slate-700',   dot: 'bg-slate-400',   bar: 'bg-slate-400' },
  Multiple:     { bg: 'bg-purple-50',  text: 'text-purple-700',  dot: 'bg-purple-400',  bar: 'bg-purple-400' },
  Painting:     { bg: 'bg-rose-50',    text: 'text-rose-700',    dot: 'bg-rose-400',    bar: 'bg-rose-400' },
  Plumbing:     { bg: 'bg-blue-50',    text: 'text-blue-700',    dot: 'bg-blue-400',    bar: 'bg-blue-400' },
  Remediation:  { bg: 'bg-orange-50',  text: 'text-orange-700',  dot: 'bg-orange-400',  bar: 'bg-orange-400' },
  Tile:         { bg: 'bg-teal-50',    text: 'text-teal-700',    dot: 'bg-teal-400',    bar: 'bg-teal-400' },
};

const STATUS_COLORS = {
  'In-progress':       'bg-amber-50 text-amber-700',
  'Sent':              'bg-blue-50 text-blue-700',
  'Sold':              'bg-emerald-50 text-emerald-700',
  'Sold Paid in Full': 'bg-purple-50 text-purple-700',
};

export default function ContractorReport() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const canViewFinancials = user?.role !== 'scheduling';
  const [search, setSearch] = useState('');
  const [tradeFilter, setTradeFilter] = useState('all');
  const [quoteSearch, setQuoteSearch] = useState('');
  const [expandedContractor, setExpandedContractor] = useState(null);
  const [showCharts, setShowCharts] = useState(true);
  const [showPending, setShowPending] = useState(true);
  const [contactDialogContractor, setContactDialogContractor] = useState(null);
  const [invoiceDialogContractor, setInvoiceDialogContractor] = useState(null);
  const [photoLightbox, setPhotoLightbox] = useState(null); // { photos, index }

  const { data: contractors = [], isLoading: loadingContractors } = useQuery({
    queryKey: ['subcontractors-db'],
    queryFn: () => base44.entities.Subcontractor.filter({ is_active: true }, null, 500),
  });

  const { data: quotes = [] } = useQuery({
    queryKey: ['quotes-all'],
    queryFn: () => base44.entities.Quote.list('-created_date', 500),
  });

  const { data: reports = [] } = useQuery({
    queryKey: ['reports-all'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 500),
  });

  const { data: serviceLines = [] } = useQuery({
    queryKey: ['service-lines-all'],
    queryFn: () => base44.entities.ServiceLineItem.list('-created_date', 2000),
  });

  const allContractors = useMemo(() => contractors, [contractors]);

  const activeQuotes = useMemo(() =>
    quotes.filter(q => ['In-progress', 'Sent', 'Sold', 'Sold Paid in Full'].includes(q.status)),
    [quotes]
  );

  const reportMap = useMemo(() => {
    const map = {};
    reports.forEach(r => { map[r.quote_id] = r; });
    return map;
  }, [reports]);

  const contractorAssignmentMap = useMemo(() => {
    const map = {};
    serviceLines.forEach(s => {
      if (s.assigned_contractor_name && s.assigned_contractor_trade) {
        if (!map[s.assigned_contractor_name]) map[s.assigned_contractor_name] = {};
        map[s.assigned_contractor_name][s.quote_id] = s.assigned_contractor_trade;
      }
    });
    return map;
  }, [serviceLines]);

  const contractorStats = useMemo(() => {
    return allContractors.map(c => {
      const assignments = contractorAssignmentMap[c.name] || {};
      const assignedQuoteIds = Object.keys(assignments);
      const assignedQuotes = activeQuotes.filter(q => assignedQuoteIds.includes(q.id));

      const jobs = assignedQuotes.map(q => {
        const report = reportMap[q.id];
        const assignedTrade = assignments[q.id] || c.trade;
        let tradeCost = 0;
        if (report) {
          if (assignedTrade === 'Plumbing') tradeCost = report.plumbing_cost || 0;
          else if (assignedTrade === 'Electrical') tradeCost = report.electrical_cost || 0;
          else if (assignedTrade === 'HVAC') tradeCost = report.hvac_cost || 0;
          else tradeCost = report.labour_cost || 0;
        }
        // Scope-level trade cost from service lines
        const scopeCost = serviceLines
          .filter(s => s.quote_id === q.id && s.assigned_contractor_name === c.name && s.assigned_contractor_trade === assignedTrade)
          .reduce((sum, s) => sum + (s.scope_labour_prices?.[assignedTrade] || 0), 0);

        return {
          quoteId: q.id,
          quoteNumber: q.quote_number,
          customerName: q.customer_name,
          customerAddress: q.customer_address,
          status: q.status,
          renovationType: q.renovation_type,
          region: q.region,
          quoteDate: q.quote_date,
          total: q.total || 0,
          subtotal: q.subtotal || q.total || 0,
          tradeCost,
          scopeCost,
          assignedTrade,
          isDirectAssignment: assignedQuotes.length > 0,
        };
      });

      return {
        ...c,
        jobs,
        activeQuoteCount: jobs.length,
        totalMgmtFee: jobs.reduce((s, j) => s + j.tradeCost, 0),
        totalScopeCost: jobs.reduce((s, j) => s + j.scopeCost, 0),
        totalNetProfit: jobs.reduce((s, j) => s + (j.subtotal - j.tradeCost), 0),
      };
    });
  }, [allContractors, activeQuotes, reportMap, contractorAssignmentMap, serviceLines]);

  const filtered = useMemo(() => {
    return contractorStats.filter(c => {
      const matchSearch = !search ||
        c.name?.toLowerCase().includes(search.toLowerCase()) ||
        c.email?.toLowerCase().includes(search.toLowerCase());
      const matchTrade = tradeFilter === 'all' || c.trade === tradeFilter;
      // Quote filter: only include if at least one job matches the quote search
      const matchQuote = !quoteSearch || c.jobs.some(j =>
        j.quoteNumber?.toLowerCase().includes(quoteSearch.toLowerCase()) ||
        j.customerName?.toLowerCase().includes(quoteSearch.toLowerCase())
      );
      return matchSearch && matchTrade && matchQuote;
    });
  }, [contractorStats, search, tradeFilter, quoteSearch]);

  const trades = useMemo(() => [...new Set(allContractors.map(c => c.trade).filter(Boolean))], [allContractors]);
  const isLoading = loadingContractors;

  // Pending assignments: scopes on sold quotes with no contractor assigned
  // A "scope" here means a service line item that has assigned_scopes but no assigned_contractor_name
  const SCOPE_TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];
  const soldQuotes = useMemo(() =>
    quotes.filter(q => ['Sold', 'Sold Paid in Full', 'Ready for Scheduling'].includes(q.status)),
    [quotes]
  );
  const pendingAssignments = useMemo(() => {
    const activeQuoteIds = new Set(soldQuotes.map(q => q.id));
    const quoteMap = Object.fromEntries(soldQuotes.map(q => [q.id, q]));

    // Build set of (quoteId, trade) pairs that DO have a contractor assigned
    const assignedPairs = new Set();
    serviceLines.forEach(s => {
      if (s.assigned_contractor_name && s.assigned_contractor_trade && activeQuoteIds.has(s.quote_id)) {
        assignedPairs.add(`${s.quote_id}::${s.assigned_contractor_trade}`);
      }
    });

    // Find service lines in active quotes that have assigned_scopes but no contractor
    const pendingMap = {}; // { quoteId: { quote, trades: Set } }
    serviceLines.forEach(s => {
      if (!activeQuoteIds.has(s.quote_id)) return;
      const scopes = s.assigned_scopes?.length > 0 ? s.assigned_scopes : [];
      scopes.forEach(trade => {
        if (!assignedPairs.has(`${s.quote_id}::${trade}`)) {
          if (!pendingMap[s.quote_id]) pendingMap[s.quote_id] = { quote: quoteMap[s.quote_id], trades: new Set() };
          pendingMap[s.quote_id].trades.add(trade);
        }
      });
      // Also check non-custom items: if service_type maps to a trade and no contractor assigned for that trade
      if (!s.is_custom && s.assigned_scopes?.length === 0) {
        const trade = SCOPE_TRADES.find(t => t === (s.service_type || s.category));
        if (trade && !assignedPairs.has(`${s.quote_id}::${trade}`)) {
          if (!pendingMap[s.quote_id]) pendingMap[s.quote_id] = { quote: quoteMap[s.quote_id], trades: new Set() };
          pendingMap[s.quote_id].trades.add(trade);
        }
      }
    });

    return Object.values(pendingMap).filter(p => p.quote);
  }, [serviceLines, activeQuotes]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-secondary/10">
            <HardHat className="w-5 h-5 text-secondary" />
          </div>
          <div>
            <h1 className="text-xl font-bold">Subcontractor Report</h1>
            <p className="text-sm text-muted-foreground">Project assignments, financials & workload</p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="gap-2"
          onClick={() => setShowCharts(v => !v)}
        >
          <BarChart2 className="w-4 h-4" />
          {showCharts ? 'Hide Charts' : 'Show Charts'}
        </Button>
      </div>

      {/* Summary Cards */}
      <ContractorSummaryCards contractors={filtered} canViewFinancials={canViewFinancials} />

      {/* Workload Charts */}
      {showCharts && <ContractorWorkloadChart contractors={filtered} serviceLines={serviceLines} />}

      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Search contractors..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
        </div>
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Filter by quote / customer..." value={quoteSearch} onChange={e => setQuoteSearch(e.target.value)} className="pl-9" />
        </div>
        <Select value={tradeFilter} onValueChange={setTradeFilter}>
          <SelectTrigger className="w-40"><SelectValue placeholder="All Trades" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Trades</SelectItem>
            {trades.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {/* Pending Assignments Panel */}
      {!isLoading && pendingAssignments.length > 0 && (
        <Card className="border-orange-200 bg-orange-50 overflow-hidden">
          <div
            className="flex items-center justify-between px-4 py-3 cursor-pointer"
            onClick={() => setShowPending(v => !v)}
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-orange-500 shrink-0" />
              <span className="text-sm font-semibold text-orange-800">
                Pending Contractor Assignments
              </span>
              <span className="bg-orange-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                {pendingAssignments.length}
              </span>
            </div>
            {showPending
              ? <ChevronDown className="w-4 h-4 text-orange-500" />
              : <ChevronRight className="w-4 h-4 text-orange-500" />
            }
          </div>
          {showPending && (
            <div className="border-t border-orange-200">
              <div className="overflow-x-auto hidden md:block">
                <table className="w-full">
                  <thead>
                    <tr className="bg-orange-100/60">
                      <th className="text-left text-xs font-semibold text-orange-700 px-4 py-2">Quote #</th>
                      <th className="text-left text-xs font-semibold text-orange-700 px-4 py-2">Customer</th>
                      <th className="text-left text-xs font-semibold text-orange-700 px-4 py-2">Renovation</th>
                      <th className="text-left text-xs font-semibold text-orange-700 px-4 py-2">Status</th>
                      <th className="text-left text-xs font-semibold text-orange-700 px-4 py-2">Unassigned Trades</th>
                      <th className="px-4 py-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {pendingAssignments.map(({ quote, trades }) => (
                      <tr key={quote.id} className="border-t border-orange-100 hover:bg-orange-50/80 transition-colors">
                        <td className="px-4 py-2.5 text-xs font-mono font-medium text-orange-700">{quote.quote_number}</td>
                        <td className="px-4 py-2.5 text-xs font-medium text-orange-900">{quote.customer_name}</td>
                        <td className="px-4 py-2.5 text-xs text-orange-700">{quote.renovation_type || '—'}</td>
                        <td className="px-4 py-2.5 text-xs">
                          <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${STATUS_COLORS[quote.status] || 'bg-slate-100 text-slate-700'}`}>
                            {quote.status}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex flex-wrap gap-1">
                            {[...trades].map(trade => (
                              <span key={trade} className={`px-1.5 py-0.5 rounded text-xs font-semibold border border-orange-300 bg-white text-orange-700`}>
                                {trade}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0"
                            onClick={() => navigate(`/quote/${quote.id}`)}
                            title="Open Quote to assign"
                          >
                            <ExternalLink className="w-3.5 h-3.5 text-orange-500" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* Mobile card list */}
              <div className="md:hidden divide-y border-t border-orange-200">
                {pendingAssignments.map(({ quote, trades }) => (
                  <div key={quote.id} className="px-4 py-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-medium text-orange-700">{quote.quote_number}</span>
                      <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${STATUS_COLORS[quote.status] || 'bg-slate-100 text-slate-700'}`}>{quote.status}</span>
                    </div>
                    <p className="text-xs font-medium text-orange-900">{quote.customer_name}</p>
                    <p className="text-xs text-orange-700">{quote.renovation_type || '—'}</p>
                    <div className="flex flex-wrap gap-1">
                      {[...trades].map(trade => (
                        <span key={trade} className="px-1.5 py-0.5 rounded text-xs font-semibold border border-orange-300 bg-white text-orange-700">{trade}</span>
                      ))}
                    </div>
                    <Button size="sm" variant="ghost" className="h-9 px-2 text-orange-600" onClick={() => navigate(`/quote/${quote.id}`)}>Open Quote</Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Payout Summary Table */}
      {!isLoading && canViewFinancials && <ContractorPayoutSummary contractors={filtered} reports={reports} quotes={quotes} />}

      {/* Contractor List */}
      {isLoading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center text-muted-foreground">
          <HardHat className="w-10 h-10 mx-auto mb-3 opacity-30" />
          <p>No contractors found</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((c, idx) => {
            const colors = TRADE_COLORS[c.trade] || TRADE_COLORS.Labour || { bg: 'bg-slate-50', text: 'text-slate-700', dot: 'bg-slate-400', bar: 'bg-slate-400' };
            const isExpanded = expandedContractor === (c.id || idx);

            // Filter jobs by quote search if active
            const visibleJobs = quoteSearch
              ? c.jobs.filter(j =>
                  j.quoteNumber?.toLowerCase().includes(quoteSearch.toLowerCase()) ||
                  j.customerName?.toLowerCase().includes(quoteSearch.toLowerCase())
                )
              : c.jobs;

            // Workload bar: percentage of max jobs across all contractors
            const maxJobs = Math.max(...filtered.map(x => x.activeQuoteCount), 1);
            const workloadPct = Math.round((c.activeQuoteCount / maxJobs) * 100);

            return (
              <Card key={c.id || idx} className="overflow-hidden">
                {/* Header row */}
                <div
                  className="p-5 flex items-start justify-between cursor-pointer hover:bg-muted/30 transition-colors gap-3"
                  onClick={() => setExpandedContractor(isExpanded ? null : (c.id || idx))}
                >
                  <div className="flex-1 min-w-0">
                    {/* Name + trade + region */}
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="font-semibold text-sm">{c.name || '—'}</span>
                      <Badge className={`text-xs ${colors.bg} ${colors.text} border-0`}>{c.trade}</Badge>
                      {c.region && (
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <MapPin className="w-3 h-3" />{c.region}
                        </span>
                      )}
                    </div>
                    {/* Contact info */}
                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      {c.email && <span className="flex items-center gap-1"><Mail className="w-3 h-3" />{c.email}</span>}
                      {c.phone && <span className="flex items-center gap-1"><Phone className="w-3 h-3" />{c.phone}</span>}
                    </div>
                    {/* Workload bar */}
                    <div className="mt-2 flex items-center gap-2">
                      <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden max-w-[160px]">
                        <div
                          className={`h-full rounded-full ${colors.bar} transition-all`}
                          style={{ width: `${workloadPct}%` }}
                        />
                      </div>
                      <span className="text-xs text-muted-foreground">{c.activeQuoteCount} job{c.activeQuoteCount !== 1 ? 's' : ''}</span>
                    </div>
                  </div>

                  {/* Financials */}
                  <div className="flex items-center gap-4 shrink-0 flex-wrap justify-end">
                    {canViewFinancials && (
                      <>
                        <div className="text-right hidden sm:block">
                          <div className="text-xs text-muted-foreground mb-0.5">Trade Cost</div>
                          <div className="text-base font-bold text-primary">{formatCurrency(c.totalMgmtFee)}</div>
                        </div>
                        <div className="text-right hidden sm:block">
                          <div className="text-xs text-muted-foreground mb-0.5">Scope Pricing</div>
                          <div className="text-base font-bold text-blue-600">{formatCurrency(c.totalScopeCost)}</div>
                        </div>
                        <div className="text-right hidden md:block">
                          <div className="text-xs text-muted-foreground mb-0.5">Net Profit</div>
                          <div className="text-base font-bold text-emerald-600">{formatCurrency(c.totalNetProfit)}</div>
                        </div>
                      </>
                    )}

                    {/* Action buttons */}
                    <div className="flex items-center gap-1.5" onClick={e => e.stopPropagation()}>
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 text-xs h-8"
                        onClick={() => setContactDialogContractor(c)}
                        title="Contact Contractor"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Contact</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1.5 text-xs h-8"
                        onClick={() => setInvoiceDialogContractor(c)}
                        disabled={c.jobs.length === 0}
                        title="Generate Invoice"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Invoice</span>
                      </Button>
                      {c.jobs.length > 0
                        ? (isExpanded ? <ChevronDown className="w-4 h-4 text-muted-foreground ml-1" /> : <ChevronRight className="w-4 h-4 text-muted-foreground ml-1" />)
                        : <div className="w-5" />
                      }
                    </div>
                  </div>
                </div>

                {/* Expanded jobs table */}
                {isExpanded && (
                  <div className="border-t">
                    {visibleJobs.length === 0 ? (
                      <div className="px-5 py-4 text-xs text-muted-foreground">No matching jobs found.</div>
                    ) : (
                      <>
                        {/* Work Progress Photos */}
                        {(c.report_photos && c.report_photos.length > 0) && (
                          <div className="p-4 border-b bg-muted/10">
                            <div className="flex items-center justify-between mb-2">
                              <div className="flex items-center gap-1.5">
                                <Images className="w-3.5 h-3.5 text-muted-foreground" />
                                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Work Progress Photos ({c.report_photos.length})</span>
                              </div>
                            </div>
                            <div className="flex gap-2 flex-wrap">
                              {c.report_photos.map((p, pi) => (
                                <div key={pi} className="relative group/photo">
                                  <button
                                    onClick={() => setPhotoLightbox({ photos: c.report_photos.map(rp => ({ id: rp.url, url: rp.url, name: rp.name, customer: rp.customer, quote_number: rp.quote_number, source: 'Report', stage: rp.stage })), index: pi })}
                                    className="w-16 h-16 rounded-lg overflow-hidden border border-border hover:border-primary transition-all"
                                  >
                                    <img src={p.url} alt={p.name} className="w-full h-full object-cover" />
                                  </button>
                                  {p.stage && p.stage !== 'General' && (
                                    <span className="absolute bottom-0.5 left-0.5 text-white text-[9px] font-bold px-1 rounded bg-black/60">{p.stage}</span>
                                  )}
                                  <button
                                    className="absolute -top-1 -right-1 w-4 h-4 bg-destructive text-white rounded-full items-center justify-center hidden group-hover/photo:flex"
                                    onClick={async () => {
                                      const updated = c.report_photos.filter((_, i) => i !== pi);
                                      await base44.entities.Subcontractor.update(c.id, { report_photos: updated });
                                      queryClient.invalidateQueries({ queryKey: ['contractors-db'] });
                                    }}
                                  >
                                    <Trash2 className="w-2.5 h-2.5" />
                                  </button>
                                  {p.customer && (
                                    <div className="absolute bottom-0 left-0 right-0 bg-black/60 text-white text-[9px] px-0.5 truncate rounded-b-lg opacity-0 group-hover/photo:opacity-100 transition-opacity">{p.customer}</div>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Financial summary for this contractor */}
                        <div className={`grid gap-3 p-4 bg-muted/20 border-b ${canViewFinancials ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-1 sm:grid-cols-1 max-w-xs'}`}>
                          <div className="text-center">
                            <div className="text-xs text-muted-foreground">Jobs</div>
                            <div className="text-lg font-bold">{visibleJobs.length}</div>
                          </div>
                          {canViewFinancials && (
                            <>
                              <div className="text-center">
                                <div className="text-xs text-muted-foreground">Trade Cost (Report)</div>
                                <div className="text-lg font-bold text-primary">{formatCurrency(visibleJobs.reduce((s, j) => s + j.tradeCost, 0))}</div>
                              </div>
                              <div className="text-center">
                                <div className="text-xs text-muted-foreground">Scope Pricing</div>
                                <div className="text-lg font-bold text-blue-600">{formatCurrency(visibleJobs.reduce((s, j) => s + j.scopeCost, 0))}</div>
                              </div>
                              <div className="text-center">
                                <div className="text-xs text-muted-foreground">Net Profit</div>
                                <div className="text-lg font-bold text-emerald-600">{formatCurrency(visibleJobs.reduce((s, j) => s + (j.subtotal - j.tradeCost), 0))}</div>
                              </div>
                            </>
                          )}
                        </div>

                        <div className="overflow-x-auto hidden md:block">
                          <table className="w-full">
                            <thead>
                              <tr className="bg-muted/40">
                                <th className="text-left text-xs font-semibold text-muted-foreground px-5 py-2.5">Quote #</th>
                                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-2.5">Customer</th>
                                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-2.5 hidden md:table-cell">Address</th>
                                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-2.5">Renovation</th>
                                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-2.5">Trade</th>
                                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-2.5">Status</th>
                                <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-2.5 hidden lg:table-cell">Date</th>
                                {canViewFinancials && <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-2.5">Quote Total</th>}
                                {canViewFinancials && <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-2.5">Trade Cost</th>}
                                {canViewFinancials && <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-2.5">Scope $</th>}
                                {canViewFinancials && <th className="text-right text-xs font-semibold text-muted-foreground px-5 py-2.5">Net Profit</th>}
                                <th className="px-4 py-2.5"></th>
                              </tr>
                            </thead>
                            <tbody>
                              {visibleJobs.map(job => (
                                <tr
                                  key={job.quoteId}
                                  className="border-t hover:bg-muted/20 transition-colors"
                                >
                                  <td className="px-5 py-2.5 text-xs font-mono font-medium text-primary">{job.quoteNumber}</td>
                                  <td className="px-4 py-2.5 text-xs font-medium">{job.customerName}</td>
                                  <td className="px-4 py-2.5 text-xs text-muted-foreground hidden md:table-cell max-w-[140px] truncate">{job.customerAddress || '—'}</td>
                                  <td className="px-4 py-2.5 text-xs text-muted-foreground">{job.renovationType || '—'}</td>
                                  <td className="px-4 py-2.5 text-xs">
                                    {job.assignedTrade && (
                                      <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${TRADE_COLORS[job.assignedTrade]?.bg || 'bg-slate-100'} ${TRADE_COLORS[job.assignedTrade]?.text || 'text-slate-700'}`}>
                                        {job.assignedTrade}
                                      </span>
                                    )}
                                    {!job.assignedTrade && (
                                      <span className="px-1.5 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700">
                                        —
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-4 py-2.5 text-xs">
                                    <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${STATUS_COLORS[job.status] || 'bg-slate-100 text-slate-700'}`}>
                                      {job.status || '—'}
                                    </span>
                                  </td>
                                  <td className="px-4 py-2.5 text-xs text-muted-foreground hidden lg:table-cell">
                                    {job.quoteDate ? format(new Date(job.quoteDate), 'MMM d, yyyy') : '—'}
                                  </td>
                                  {canViewFinancials && <td className="px-4 py-2.5 text-xs text-right">{formatCurrency(job.total)}</td>}
                                  {canViewFinancials && <td className="px-4 py-2.5 text-xs text-right font-semibold text-primary">{job.tradeCost > 0 ? formatCurrency(job.tradeCost) : '—'}</td>}
                                  {canViewFinancials && <td className="px-4 py-2.5 text-xs text-right font-semibold text-blue-600">{job.scopeCost > 0 ? formatCurrency(job.scopeCost) : '—'}</td>}
                                  {canViewFinancials && <td className="px-5 py-2.5 text-xs text-right font-semibold text-emerald-600">{formatCurrency(job.subtotal - job.tradeCost)}</td>}
                                  <td className="px-4 py-2.5">
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 w-7 p-0"
                                      onClick={() => navigate(`/quote/${job.quoteId}`)}
                                      title="Open Quote"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5 text-muted-foreground" />
                                    </Button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {/* Mobile card list */}
                        <div className="md:hidden divide-y">
                          {visibleJobs.map(job => (
                            <div key={job.quoteId} className="px-4 py-3 space-y-1.5">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-mono font-medium text-primary">{job.quoteNumber}</span>
                                <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${STATUS_COLORS[job.status] || 'bg-slate-100 text-slate-700'}`}>{job.status}</span>
                              </div>
                              <p className="text-xs font-medium">{job.customerName}</p>
                              <p className="text-xs text-muted-foreground">{job.renovationType || '—'} · {job.assignedTrade || '—'}</p>
                              {canViewFinancials && (
                                <div className="flex justify-between text-xs">
                                  <span className="text-muted-foreground">Total: <span className="font-semibold text-foreground">{formatCurrency(job.total)}</span></span>
                                  <span className="text-muted-foreground">Net: <span className="font-semibold text-emerald-600">{formatCurrency(job.subtotal - job.tradeCost)}</span></span>
                                </div>
                              )}
                              <Button size="sm" variant="ghost" className="h-9 px-2" onClick={() => navigate(`/quote/${job.quoteId}`)}>Open Quote</Button>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}

                {isExpanded && c.jobs.length === 0 && (
                  <div className="border-t px-5 py-4 text-xs text-muted-foreground">No active jobs assigned to this contractor.</div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Photo Lightbox */}
      {photoLightbox && (
        <PhotoLightbox
          photos={photoLightbox.photos}
          startIndex={photoLightbox.index}
          onClose={() => setPhotoLightbox(null)}
        />
      )}

      {/* Dialogs */}
      {contactDialogContractor && (
        <ContactContractorDialog
          open={!!contactDialogContractor}
          onOpenChange={(o) => !o && setContactDialogContractor(null)}
          contractor={contactDialogContractor}
        />
      )}
      {invoiceDialogContractor && (
        <ContractorInvoiceDialog
          open={!!invoiceDialogContractor}
          onOpenChange={(o) => !o && setInvoiceDialogContractor(null)}
          contractor={invoiceDialogContractor}
        />
      )}
    </div>
  );
}