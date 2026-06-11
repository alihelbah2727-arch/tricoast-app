import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Search, FileText, Copy, Package, MoreHorizontal, Trash2, Download, GitMerge, EyeOff, Eye, DollarSign, BarChart2, AlertTriangle, BellRing, Receipt, ChevronDown, ChevronRight, Wand2, PenLine, Activity, Upload } from 'lucide-react';
import LoadTemplateDialog from '@/components/quote/LoadTemplateDialog';
import DrawingPad from '@/components/leads/DrawingPad';
import MergeQuotesDialog from '@/components/MergeQuotesDialog';
import PendingCustomLinesReport from '@/components/PendingCustomLinesReport';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import StatusPill from '@/components/StatusPill';
import MaterialOrderStatusChart from '@/components/MaterialOrderStatusChart';
import { formatCurrency, generateQuoteNumber } from '@/lib/quoteUtils';
import { format } from 'date-fns';
import { useTour } from '@/components/onboarding/TourController';
import JobActivityFeed from '@/components/JobActivityFeed';
import PipelineSummary from '@/components/PipelineSummary';
import QuoteEngagementDashboard from '@/pages/QuoteEngagementDashboard';
import LeadsSummaryCard from '@/components/leads/LeadsSummaryCard';
import { buildActionItems } from '@/components/leads/UpcomingActivities';

const STATUSES = ['All', 'New', 'Pending', 'Sent', 'Sold', 'Sold Paid in Full', 'Merged'];

export default function Dashboard() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [regionFilter, setRegionFilter] = useState('All');
  const [mergeDialogOpen, setMergeDialogOpen] = useState(false);
  const [sketchPadOpen, setSketchPadOpen] = useState(false);
  const [showNewQuotePrompt, setShowNewQuotePrompt] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [showInactive, setShowInactive] = useState(false);
  const [sectionsOpen, setSectionsOpen] = useState({ pipeline: true, quotes: true, activity: true, engagement: true });
  const [showAllQuotes, setShowAllQuotes] = useState(false);
  const toggleSection = (key) => setSectionsOpen(prev => ({ ...prev, [key]: !prev[key] }));
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const isFinance = user?.role === 'finance';
  const isSalesManager = user?.role === 'sales_manager';
  const isEstimator = user?.role === 'scheduling';
  const isSalesRep = user?.role === 'user';
  const isPurchaser = user?.role === 'po_orderer';
  const { isSalesRep: isTourSalesRep, restartTour } = useTour() || {};

  const { data: reports = [] } = useQuery({
    queryKey: ['quoteReports-dashboard'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 500),
    enabled: !!user && (isAdmin || isEstimator || isFinance),
  });

  const reportMap = useMemo(() => {
    const map = {};
    reports.forEach(r => { map[r.quote_id] = r; });
    return map;
  }, [reports]);

  const { data: quotes = [], isLoading } = useQuery({
    queryKey: ['quotes', user?.email],
    queryFn: () => {
      if (!user) return [];
      if (isAdmin || isSalesManager || isEstimator || isPurchaser || isFinance) return base44.entities.Quote.list('-created_date', 200);
      // Sales rep: only their own quotes
      return base44.entities.Quote.filter({ sales_rep_email: user.email }, '-created_date', 200);
    },
    enabled: !!user,
  });

  const duplicateMutation = useMutation({
    mutationFn: async (quote) => {
      const { id, created_date, updated_date, created_by, ...rest } = quote;
      const newQuote = await base44.entities.Quote.create({
        ...rest,
        quote_number: generateQuoteNumber(),
        status: 'Pending',
        quote_date: new Date().toISOString().split('T')[0],
      });
      // Duplicate service lines
      const services = await base44.entities.ServiceLineItem.filter({ quote_id: id });
      for (const s of services) {
        const { id: sid, created_date: scd, updated_date: sud, created_by: scb, ...sRest } = s;
        await base44.entities.ServiceLineItem.create({ ...sRest, quote_id: newQuote.id });
      }
      // Duplicate material lines
      const materials = await base44.entities.MaterialLineItem.filter({ quote_id: id });
      for (const m of materials) {
        const { id: mid, created_date: mcd, updated_date: mud, created_by: mcb, ...mRest } = m;
        await base44.entities.MaterialLineItem.create({ ...mRest, quote_id: newQuote.id });
      }
      return newQuote;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['quotes'] }),
  });

  const addOnMutation = useMutation({
    mutationFn: async (quote) => {
      const { id, created_date, updated_date, created_by, status, ...rest } = quote;
      const newQuote = await base44.entities.Quote.create({
        ...rest,
        quote_number: generateQuoteNumber(),
        parent_quote_id: id,
        status: 'Pending',
        quote_date: new Date().toISOString().split('T')[0],
        service_total: 0,
        material_total: 0,
        management_fee: 0,
        subtotal: 0,
        total: 0,
        monthly_loan_estimate: 0,
        commission_amount: 0,
      });
      return newQuote;
    },
    onSuccess: (newQuote) => {
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      navigate(`/quote/${newQuote.id}`);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (quoteId) => {
      await base44.entities.Quote.delete(quoteId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ quoteId, is_active }) => {
      await base44.entities.Quote.update(quoteId, { is_active });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
    },
  });

  const { data: customers = [] } = useQuery({
    queryKey: ['customers-export'],
    queryFn: () => base44.entities.Customer.list('-created_date', 500),
    enabled: !!user && (isAdmin || isEstimator || isFinance),
  });

  // Fetch leads for summary (sales reps see only their assigned leads)
  const { data: leads = [] } = useQuery({
    queryKey: ['dashboard-leads', user?.email],
    queryFn: () => {
      if (!user) return [];
      if (isAdmin || isSalesManager) return base44.entities.Lead.list('-created_date', 100);
      // Sales rep: only their assigned leads
      return base44.entities.Lead.filter({ assigned_to_email: user.email }, '-created_date', 100);
    },
    enabled: !!user,
  });

  // Build action items for the summary
  const actionItems = useMemo(() => buildActionItems(leads), [leads]);

  const allRegions = useMemo(() => [...new Set(quotes.map(q => q.region).filter(Boolean))].sort(), [quotes]);

  const filtered = quotes.filter(q => {
    const matchSearch = !search || q.customer_name?.toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'All' || q.status === statusFilter;
    const matchRegion = !isAdmin || regionFilter === 'All' || q.region === regionFilter;
    const matchActive = showInactive ? q.is_active === false : q.is_active !== false;
    // PO orderers can only see Sold quotes
    const matchPurchaser = !isPurchaser || q.status === 'Sold' || q.status === 'Sold Paid in Full';
    // Scheduling role can only see Sold quotes
    const matchScheduling = !isEstimator || q.status === 'Sold';
    return matchSearch && matchStatus && matchRegion && matchActive && matchPurchaser && matchScheduling;
  });

  const exportCSV = (rows, headers, filename) => {
    const escape = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [headers.map(escape).join(','), ...rows.map(r => headers.map(h => escape(r[h])).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportQuotes = () => {
    const headers = ['Quote #', 'Customer', 'Sales Rep', 'Region', 'Renovation Type', 'Status', 'Total', 'Quote Date'];
    const rows = quotes.map(q => ({
      'Quote #': q.quote_number,
      'Customer': q.customer_name,
      'Sales Rep': q.sales_rep_name,
      'Region': q.region,
      'Renovation Type': q.renovation_type,
      'Status': q.status,
      'Total': q.total ?? 0,
      'Quote Date': q.quote_date,
    }));
    exportCSV(rows, headers, `quotes-${new Date().toISOString().split('T')[0]}.csv`);
  };

  const exportCustomers = () => {
    const headers = ['Name', 'Email', 'Phone', 'Address', 'Region', 'Assigned Rep'];
    const rows = customers.map(c => ({
      'Name': c.name,
      'Email': c.email,
      'Phone': c.phone,
      'Address': c.address,
      'Region': c.region,
      'Assigned Rep': c.assigned_to_name,
    }));
    exportCSV(rows, headers, `customers-${new Date().toISOString().split('T')[0]}.csv`);
  };

  return (
    <div>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Quotes</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {showInactive ? `${quotes.filter(q => q.is_active === false).length} inactive` : `${quotes.filter(q => q.is_active !== false).length} active`} quotes
          </p>
        </div>
        <div className="flex items-center gap-2">
          {isTourSalesRep && (
            <Button variant="outline" size="sm" onClick={restartTour} className="gap-2 text-xs">
              🎓 Start Tour
            </Button>
          )}
          {(isAdmin || isEstimator || isFinance) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="gap-2">
                  <Download className="w-4 h-4" /> Export
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={exportQuotes}>
                  <FileText className="w-4 h-4 mr-2" /> Export Quotes (CSV)
                </DropdownMenuItem>
                <DropdownMenuItem onClick={exportCustomers}>
                  <FileText className="w-4 h-4 mr-2" /> Export Customers (CSV)
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <Button
            variant="outline"
            onClick={() => setShowInactive(v => !v)}
            className={`gap-2 ${showInactive ? 'border-amber-400 text-amber-700 bg-amber-50' : ''}`}
          >
            {showInactive ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            {showInactive ? 'Active Quotes' : 'Inactive Quotes'}
          </Button>
          {(isAdmin || isSalesRep) && (
            <Button variant="outline" onClick={() => setMergeDialogOpen(true)} className="gap-2">
              <GitMerge className="w-4 h-4" /> Merge Quotes
            </Button>
          )}
          {(isAdmin || isSalesManager || isFinance) && (
            <Button variant="outline" onClick={() => navigate('/visualizer/photo')} className="gap-2">
              <Wand2 className="w-4 h-4" /> Room Visualizer
            </Button>
          )}
          {(isSalesRep || isAdmin || isSalesManager) && (
            <Button variant="outline" onClick={() => setSketchPadOpen(true)} className="gap-2">
              <PenLine className="w-4 h-4" /> Design Sketch
            </Button>
          )}
          <Button variant="outline" onClick={() => navigate('/quote-engagement')} className="gap-2">
            <Activity className="w-4 h-4" /> Quote Engagement
          </Button>
          <Button variant="outline" onClick={() => navigate('/quote-comparison')} className="gap-2">
            <FileText className="w-4 h-4" /> Quote Comparison Agent
          </Button>
          {!isPurchaser && (
            <Button data-tour="create-quote-btn" onClick={() => setShowNewQuotePrompt(true)} className="gap-2 shadow-lg shadow-primary/20">
              <Plus className="w-4 h-4" /> New Quote
            </Button>
          )}
        </div>
      </div>

      {/* Leads Smart Summary */}
      {isSalesRep && leads.length > 0 && (
        <div className="mb-6">
          <LeadsSummaryCard
            actionItems={actionItems}
            leads={leads}
            role="user"
            currentUserEmail={user?.email}
          />
        </div>
      )}

      {/* Action Items for Sales Reps */}
      {isSalesRep && actionItems.length > 0 && (
        <div className="mb-6">
          <Card className="p-5 border-l-4 border-l-amber-500">
            <div className="flex items-center gap-2 mb-3">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <h3 className="text-sm font-semibold">Your Lead Action Items</h3>
              <span className="text-xs text-muted-foreground ml-auto">{actionItems.length} items</span>
            </div>
            <div className="space-y-2">
              {actionItems.slice(0, 5).map(item => {
                const Icon = item.icon;
                return (
                  <div key={item.id} className="flex items-start gap-3 p-3 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors">
                    <div className={`p-1.5 rounded-md ${item.color} shrink-0`}>
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium">{item.title}</p>
                      <p className="text-xs text-muted-foreground">{item.customer}</p>
                      <p className="text-xs text-muted-foreground/70 mt-0.5">{item.detail}</p>
                    </div>
                    <Badge className={`text-xs ${
                      item.urgency === 'high' ? 'bg-red-50 text-red-700' :
                      item.urgency === 'medium' ? 'bg-amber-50 text-amber-700' :
                      'bg-slate-100 text-slate-600'
                    }`}>{item.urgency}</Badge>
                  </div>
                );
              })}
              {actionItems.length > 5 && (
                <Button variant="ghost" size="sm" className="w-full text-xs" onClick={() => navigate('/leads')}>
                  View all {actionItems.length} action items →
                </Button>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* Job Activity Feed */}
      {(isAdmin || isEstimator || isFinance || isSalesRep || isSalesManager) && (
        <div className="mb-6">
          <button onClick={() => toggleSection('activity')} className="flex items-center gap-2 text-sm font-semibold text-foreground mb-3 hover:text-primary transition-colors">
            {sectionsOpen.activity ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            Job Activity & Action Items
          </button>
          {sectionsOpen.activity && <JobActivityFeed limit={10} showActivityLog={true} />}
        </div>
      )}

      {/* Pending Custom Lines Report */}
      {(isAdmin || isEstimator) && <PendingCustomLinesReport />}

      {/* Unified Pipeline Summary */}
      {!isLoading && quotes.length > 0 && (
        <div className="mb-6">
          <button onClick={() => toggleSection('pipeline')} className="flex items-center gap-2 text-sm font-semibold text-foreground mb-3 hover:text-primary transition-colors">
            {sectionsOpen.pipeline ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            Pipeline Summary
          </button>
          {sectionsOpen.pipeline && <PipelineSummary quotes={quotes} showDetails={!isSalesRep} />}
        </div>
      )}



      {/* Filters */}
      <div className="mb-3">
        <button onClick={() => toggleSection('quotes')} className="flex items-center gap-2 text-sm font-semibold text-foreground hover:text-primary transition-colors">
          {sectionsOpen.quotes ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          Quotes ({filtered.length})
        </button>
      </div>
      {sectionsOpen.quotes && <>
      <Card className="p-4 mb-6">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search by customer name..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            {isAdmin && allRegions.length > 0 && (
              <Select value={regionFilter} onValueChange={setRegionFilter}>
                <SelectTrigger className="w-full sm:w-44 h-9 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Regions</SelectItem>
                  {allRegions.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {STATUSES.map(s => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  statusFilter === s
                    ? 'bg-secondary text-secondary-foreground shadow-sm'
                    : 'bg-muted text-muted-foreground hover:bg-muted/80'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </Card>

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
            <table className="w-full">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3 w-6"></th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Quote #</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Customer</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Sales Rep</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Description</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Type</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Status</th>
                  {!isPurchaser && <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Total</th>}
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Payments</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3">Date</th>
                  {!isPurchaser && <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {(showAllQuotes ? filtered : filtered.slice(0, 15)).map(q => (
                  <tr key={q.id} className={`border-b last:border-0 hover:bg-muted/30 transition-colors ${isPurchaser ? 'cursor-default' : 'cursor-pointer'} ${q.is_active === false ? 'opacity-60 bg-muted/20' : ''}`} onClick={() => !isPurchaser && navigate(`/quote/${q.id}`)}>

                    <td className="px-2 py-3 text-center">
                      {q.merged_from_quote_ids?.length > 0 && (
                        <span title="Merged quote" className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">M</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm font-mono font-medium text-primary">{q.quote_number}</td>
                    <td className="px-4 py-3 text-sm font-medium">{q.customer_name}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">{q.sales_rep_name || '—'}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground max-w-[200px] truncate" title={q.notes}>{q.notes || '—'}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">{q.renovation_type}</td>
                    <td className="px-4 py-3">
                      <StatusPill status={q.status} />
                      {q.is_active === false && (
                        <span className="ml-1 inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold bg-slate-100 text-slate-500 border border-slate-200">Inactive</span>
                      )}
                    </td>
                    {!isPurchaser && <td className="px-4 py-3 text-sm font-semibold text-right">{formatCurrency(q.total)}</td>}
                    <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                      {(q.status === 'Sold' || q.status === 'Sold Paid in Full') ? (() => {
                        const r = reportMap[q.id] || {};
                        const milestones = [
                          { pct: 40, amount: r.payment_1_amount, date: r.payment_1_date },
                          { pct: 40, amount: r.payment_2_amount, date: r.payment_2_date },
                          { pct: 20, amount: r.payment_3_amount, date: r.payment_3_date },
                        ];
                        const hasAny = milestones.some(m => m.amount > 0);
                        if (!hasAny) return <span className="text-xs text-muted-foreground">—</span>;
                        const collected = milestones.filter(m => m.date).reduce((s, m) => s + (m.pct || 0), 0);
                        return (
                          <div className="min-w-[90px]">
                            <div className="flex gap-0.5 mb-1">
                              {milestones.map((m, i) => (
                                <div
                                  key={i}
                                  title={m.date ? `${m.pct}% received (${m.date})` : `${m.pct}% pending`}
                                  style={{ width: `${m.pct}%` }}
                                  className={`h-2 rounded-sm ${m.date ? 'bg-emerald-500' : m.amount > 0 ? 'bg-amber-300' : 'bg-muted'}`}
                                />
                              ))}
                            </div>
                            <span className="text-xs text-muted-foreground">{collected}% collected</span>
                          </div>
                        );
                      })() : <span className="text-xs text-muted-foreground">—</span>}
                    </td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">{q.quote_date ? format(new Date(q.quote_date), 'MMM d, yyyy') : '—'}</td>
                    {!isPurchaser && (
                    <td className="px-4 py-3 text-right" onClick={e => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <MoreHorizontal className="w-4 h-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => navigate(`/quote/${q.id}`)}>
                            <FileText className="w-4 h-4 mr-2" /> Open
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => duplicateMutation.mutate(q)}>
                            <Copy className="w-4 h-4 mr-2" /> Duplicate
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => addOnMutation.mutate(q)}>
                            <FileText className="w-4 h-4 mr-2" /> Add-on Contract
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => navigate(`/material-order/${q.id}`)}>
                            <Package className="w-4 h-4 mr-2" /> Material Order
                          </DropdownMenuItem>
                          {!['Sent', 'Sold', 'Sold Paid in Full'].includes(q.status) || q.is_active === false ? (
                            <DropdownMenuItem onClick={() => toggleActiveMutation.mutate({ quoteId: q.id, is_active: q.is_active === false ? true : false })}>
                              {q.is_active === false
                                ? <><Eye className="w-4 h-4 mr-2" /> Mark Active</>
                                : <><EyeOff className="w-4 h-4 mr-2" /> Mark Inactive</>
                              }
                            </DropdownMenuItem>
                          ) : null}
                          {isAdmin && <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <DropdownMenuItem onSelect={e => e.preventDefault()} className="text-destructive cursor-pointer">
                                <Trash2 className="w-4 h-4 mr-2" /> Delete
                              </DropdownMenuItem>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Delete Quote</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Are you sure you want to delete quote <strong>{q.quote_number}</strong>? This action cannot be undone.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction onClick={() => deleteMutation.mutate(q.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                                Delete
                              </AlertDialogAction>
                            </AlertDialogContent>
                          </AlertDialog>}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {filtered.length > 15 && (
        <div className="mt-3 text-center">
          <button onClick={() => setShowAllQuotes(v => !v)} className="text-sm text-primary hover:underline">
            {showAllQuotes ? 'Show less' : `Show all ${filtered.length} quotes`}
          </button>
        </div>
      )}
      </>}
      <MergeQuotesDialog open={mergeDialogOpen} onOpenChange={setMergeDialogOpen} quotes={quotes} />
      <DrawingPad open={sketchPadOpen} onClose={() => setSketchPadOpen(false)} onSave={() => setSketchPadOpen(false)} />

      {/* New Quote Template Prompt */}
      <AlertDialog open={showNewQuotePrompt} onOpenChange={setShowNewQuotePrompt}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Create New Quote</AlertDialogTitle>
            <AlertDialogDescription>
              Would you like to start from a saved template, or create a blank quote?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex flex-col sm:flex-row gap-2 pt-2">
            <Button
              variant="outline"
              className="flex-1 gap-2"
              onClick={() => {
                setShowNewQuotePrompt(false);
                setSelectedTemplate('pick');
              }}
            >
              <Upload className="w-4 h-4" /> Load from Template
            </Button>
            <Button
              className="flex-1 gap-2"
              onClick={() => {
                setShowNewQuotePrompt(false);
                navigate('/quote/new');
              }}
            >
              <Plus className="w-4 h-4" /> Blank Quote
            </Button>
          </div>
          <div className="flex justify-end pt-1">
            <button className="text-xs text-muted-foreground hover:underline" onClick={() => setShowNewQuotePrompt(false)}>Cancel</button>
          </div>
        </AlertDialogContent>
      </AlertDialog>

      {/* Load Template Dialog (from New Quote prompt) */}
      <LoadTemplateDialog
        isOpen={selectedTemplate === 'pick'}
        onClose={() => setSelectedTemplate(null)}
        renovationType=""
        onLoad={(template) => {
          setSelectedTemplate(null);
          // Store template in sessionStorage so QuoteBuilder can pick it up
          sessionStorage.setItem('pendingTemplate', JSON.stringify(template));
          navigate('/quote/new');
        }}
      />

    </div>
  );
}