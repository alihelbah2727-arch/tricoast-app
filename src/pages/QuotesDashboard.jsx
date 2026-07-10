import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, FileText, Copy, Package, MoreHorizontal, Trash2, Download, GitMerge, EyeOff, Eye, PenLine, Activity, Hammer, Wand2, MoreVertical, BookTemplate, LayoutTemplate } from 'lucide-react';
import LoadTemplateDialog from '@/components/quote/LoadTemplateDialog';
import NewQuoteDialog from '@/components/quote/NewQuoteDialog';
import DrawingPad from '@/components/leads/DrawingPad';
import MergeQuotesDialog from '@/components/MergeQuotesDialog';
import QuoteComments from '@/components/quote/QuoteComments';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { MessageSquare } from 'lucide-react';
import StatusPill from '@/components/StatusPill';
import { formatCurrency, generateQuoteNumber } from '@/lib/quoteUtils';
import { format } from 'date-fns';

const STATUSES = ['All', 'New', 'Pending', 'Sent', 'Sold', 'Sold Paid in Full', 'Merged', 'Flagged'];
const QUOTE_STATUSES = ['New', 'Pending', 'Sent', 'Sold', 'Sold Paid in Full', 'Merged', 'Cancelled'];

function InlineDiscussionCell({ quoteId, notesPreview }) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  // Only fetch when the cell is hovered to avoid N+1 queries across the full table
  const { data: comments = [] } = useQuery({
    queryKey: ['quoteComments-dashboard', quoteId],
    queryFn: () => base44.entities.QuoteComment.filter({ quote_id: quoteId }, '-created_date', 1),
    enabled: !!quoteId && hovered,
    staleTime: 30000,
  });

  const latestComment = comments[0];
  const text = latestComment?.message || '';
  const isLong = text.length > 80;
  const [expanded, setExpanded] = useState(false);

  if (!latestComment) {
    return (
      <div className="flex items-center gap-1 group/notes max-w-[200px]" onClick={e => e.stopPropagation()} onMouseEnter={() => setHovered(true)}>
        <span className="text-xs text-muted-foreground/50 italic">No discussion</span>
        <button onClick={(e) => { e.stopPropagation(); setDialogOpen(true); }} className="opacity-0 group-hover/notes:opacity-100 transition-opacity text-primary hover:underline shrink-0 text-xs">Add</button>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <DialogHeader><DialogTitle>Comments</DialogTitle></DialogHeader>
            <div className="flex-1 overflow-hidden mt-4"><QuoteComments quoteId={quoteId} /></div>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  return (
    <div className="flex items-start gap-1 group/notes max-w-[200px]" onClick={e => e.stopPropagation()} onMouseEnter={() => setHovered(true)}>
      <div className="flex-1 min-w-0">
        <p className={`text-xs text-muted-foreground whitespace-pre-wrap ${expanded ? '' : 'line-clamp-2'}`}>
          <span className="font-medium text-foreground">{latestComment.author_name?.split(' ')[0] || latestComment.author_email?.split('@')[0]}:</span> {text}
        </p>
        {isLong && <button onClick={() => setExpanded(v => !v)} className="text-xs text-primary hover:underline mt-0.5">{expanded ? 'less' : 'more'}</button>}
      </div>
      <button onClick={(e) => { e.stopPropagation(); setDialogOpen(true); }} className="opacity-0 group-hover/notes:opacity-100 transition-opacity text-muted-foreground hover:text-foreground shrink-0 mt-0.5 p-0.5" title="View discussion">
        <MessageSquare className="w-3 h-3" />
      </button>
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()}>
          <DialogHeader><DialogTitle>Comments</DialogTitle></DialogHeader>
          <div className="flex-1 overflow-hidden mt-4"><QuoteComments quoteId={quoteId} /></div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function QuotesDashboard() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [regionFilter, setRegionFilter] = useState('All');
  const [salesRepFilter, setSalesRepFilter] = useState('All');
  const [siteVisitFilter, setSiteVisitFilter] = useState('All');
  const [mergeDialogOpen, setMergeDialogOpen] = useState(false);
  const [sketchPadOpen, setSketchPadOpen] = useState(false);
  const [showNewQuotePrompt, setShowNewQuotePrompt] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [showInactive, setShowInactive] = useState(false);
  const [showAllQuotes, setShowAllQuotes] = useState(false);
  const [inactiveWarningQuote, setInactiveWarningQuote] = useState(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const isFinance = user?.role === 'finance';
  const isSalesManager = user?.role === 'sales_manager';
  const isEstimator = user?.role === 'scheduling';
  const isSalesRep = user?.role === 'user';
  const isPurchaser = user?.role === 'po_orderer';
  const isConsultant = user?.role === 'consultant';
  const isDataAdmin = user?.role === 'data_admin';
  const { data: reports = [] } = useQuery({
    queryKey: ['quoteReports-dashboard'],
    queryFn: () => base44.entities.QuoteReport.list('-created_date', 300),
    enabled: !!user && (isAdmin || isEstimator || isFinance),
    staleTime: 60000,
  });

  const reportMap = useMemo(() => {
    const map = {};
    reports.forEach(r => { map[r.quote_id] = r; });
    return map;
  }, [reports]);

  const { data: quotes = [], isLoading } = useQuery({
    queryKey: ['quotes', user?.email, search, statusFilter, regionFilter, salesRepFilter, siteVisitFilter, showInactive],
    queryFn: () => {
      if (!user) return [];
      const filterQuery = {};
      if (isSalesRep) filterQuery.sales_rep_email = user.email;
      if (isPurchaser || isEstimator) filterQuery.status = 'Sold';
      if (statusFilter !== 'All' && !isPurchaser && !isEstimator) filterQuery.status = statusFilter;
      if (isAdmin && regionFilter !== 'All') filterQuery.region = regionFilter;
      if (isSalesManager && user?.managed_regions?.length > 0) {
        if (regionFilter !== 'All') {
          filterQuery.region = regionFilter;
        } else {
          filterQuery.region = { $in: user.managed_regions };
        }
      }
      if ((isAdmin || isSalesManager) && salesRepFilter !== 'All') {
        const repUser = allUsers.find(u => {
          const nameMatch = u.full_name?.toLowerCase() === salesRepFilter.toLowerCase();
          const regionMatch = !regionFilter || regionFilter === 'All' || u.region === regionFilter;
          return nameMatch && regionMatch;
        });
        if (repUser) {
          filterQuery.sales_rep_email = repUser.email;
        } else {
          filterQuery.sales_rep_name = salesRepFilter;
        }
      }
      if (siteVisitFilter === 'Booked') filterQuery.site_visit_date = { $exists: true, $ne: null };
      else if (siteVisitFilter === 'Not Booked') filterQuery.site_visit_date = { $in: [null, undefined] };
      filterQuery.is_active = showInactive ? false : true;
      return base44.entities.Quote.filter(filterQuery, '-created_date', 500);
    },
    enabled: !!user,
  });

  // Lead number map removed — not worth loading 500 leads just for booking IDs in the table.
  // The quote's lead_id is shown as-is when needed.
  const leadNumberMap = useMemo(() => ({}), []);

  const { data: allUsers = [] } = useQuery({
    queryKey: ['allUsers-dashboard'],
    queryFn: async () => {
      const res = await base44.functions.invoke('listAllUsers', {});
      return res.data?.users || [];
    },
    enabled: !!user && (isAdmin || isSalesManager),
  });

  const { data: customers = [] } = useQuery({
    queryKey: ['customers-export'],
    queryFn: () => base44.entities.Customer.list('-created_date', 500),
    enabled: !!user && (isAdmin || isEstimator || isFinance),
  });

  // Unfiltered quote list for the merge dialog — must include all active non-merged quotes regardless of current UI filters
  const { data: allMergeableQuotes = [] } = useQuery({
    queryKey: ['quotes-for-merge', user?.email],
    queryFn: () => {
      const q = { is_active: true };
      if (isSalesRep) q.sales_rep_email = user.email;
      return base44.entities.Quote.filter(q, '-created_date', 1000);
    },
    enabled: !!user && mergeDialogOpen,
  });

  const duplicateMutation = useMutation({
    mutationFn: async (quote) => {
      const { id, created_date, updated_date, created_by_id,
        rep_signature, rep_signature_date,
        customer_signature, customer_signature_date, customer_printed_name,
        signed_contract_url, signed_contract_uploaded_by, signed_contract_uploaded_date,
        approval_status, approval_notes, approved_by, approval_requested_at,
        scheduling_notified, scheduling_ready, scheduling_ready_checked_at, scheduling_ready_missing,
        trade_start_dates, materials_completion_notified,
        ...rest } = quote;
      const newQuote = await base44.entities.Quote.create({
        ...rest,
        quote_number: generateQuoteNumber(),
        status: 'New',
        quote_date: new Date().toISOString().split('T')[0],
        approval_status: 'not_required',
      });
      const services = await base44.entities.ServiceLineItem.filter({ quote_id: id });
      for (const s of services) {
        const { id: sid, created_date: scd, updated_date: sud, created_by: scb, ...sRest } = s;
        await base44.entities.ServiceLineItem.create({ ...sRest, quote_id: newQuote.id });
      }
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
      const { id, created_date, updated_date, created_by_id,
        rep_signature, rep_signature_date,
        customer_signature, customer_signature_date, customer_printed_name,
        signed_contract_url, signed_contract_uploaded_by, signed_contract_uploaded_date,
        approval_status, approval_notes, approved_by, approval_requested_at,
        scheduling_notified, scheduling_ready, scheduling_ready_checked_at, scheduling_ready_missing,
        trade_start_dates, materials_completion_notified,
        ...rest } = quote;
      const newQuote = await base44.entities.Quote.create({
        ...rest,
        quote_number: generateQuoteNumber(),
        parent_quote_id: id,
        status: 'Pending',
        quote_date: new Date().toISOString().split('T')[0],
        approval_status: 'not_required',
        service_total: 0, material_total: 0, management_fee: 0, subtotal: 0, total: 0, monthly_loan_estimate: 0, commission_amount: 0,
      });
      const services = await base44.entities.ServiceLineItem.filter({ quote_id: id });
      for (const s of services) {
        const { id: sid, created_date: scd, updated_date: sud, created_by: scb, ...sRest } = s;
        await base44.entities.ServiceLineItem.create({ ...sRest, quote_id: newQuote.id });
      }
      const materials = await base44.entities.MaterialLineItem.filter({ quote_id: id });
      for (const m of materials) {
        const { id: mid, created_date: mcd, updated_date: mud, created_by: mcb, ...mRest } = m;
        await base44.entities.MaterialLineItem.create({ ...mRest, quote_id: newQuote.id });
      }
      return newQuote;
    },
    onSuccess: (newQuote) => { queryClient.invalidateQueries({ queryKey: ['quotes'] }); navigate(`/quote/${newQuote.id}`); },
  });

  const deleteMutation = useMutation({
    mutationFn: (quoteId) => base44.entities.Quote.delete(quoteId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['quotes'] }),
  });

  const toggleActiveMutation = useMutation({
    mutationFn: ({ quoteId, is_active }) => base44.entities.Quote.update(quoteId, { is_active }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['quotes'] }),
  });

  const updateStatusMutation = useMutation({
    mutationFn: ({ quoteId, status }) => base44.entities.Quote.update(quoteId, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['quotes'] }),
  });

  const allRegions = useMemo(() => [...new Set(quotes.map(q => q.region).filter(Boolean))].sort(), [quotes]);
  const allSalesReps = useMemo(() => {
    let allowedRegions = null;
    if (isSalesManager && user?.managed_regions?.length > 0) {
      allowedRegions = user.managed_regions;
    }
    const reps = allUsers
      .filter(u => {
        const isRep = u.role === 'user' || u.role === 'sales_manager';
        const regionMatch = !allowedRegions || allowedRegions.includes(u.region);
        const filterMatch = !regionFilter || regionFilter === 'All' || u.region === regionFilter;
        return isRep && regionMatch && filterMatch;
      })
      .map(u => u.full_name)
      .filter(Boolean);
    return [...new Set(reps)].sort();
  }, [quotes, allUsers, regionFilter, user, isSalesManager]);

  const filtered = quotes.filter(q => {
    const searchLower = search.toLowerCase();
    const matchSearch = !search || 
      q.customer_name?.toLowerCase().includes(searchLower) || 
      q.quote_number?.toLowerCase().includes(searchLower) ||
      q.customer_email?.toLowerCase().includes(searchLower) ||
      q.customer_phone?.includes(search) ||
      q.customer_address?.toLowerCase().includes(searchLower) ||
      q.sales_rep_name?.toLowerCase().includes(searchLower) ||
      q.sales_rep_email?.toLowerCase().includes(searchLower) ||
      q.store_number?.toLowerCase().includes(searchLower) ||
      q.district?.toLowerCase().includes(searchLower) ||
      q.region?.toLowerCase().includes(searchLower) ||
      q.quote_label?.toLowerCase().includes(searchLower);
    const matchFlagged = statusFilter !== 'Flagged' || q.documentation_status === 'flagged';
    return matchSearch && matchFlagged;
  }).sort((a, b) => new Date(b.created_date) - new Date(a.created_date));

  const exportCSV = (rows, headers, filename) => {
    const escape = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [headers.map(escape).join(','), ...rows.map(r => headers.map(h => escape(r[h])).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  };

  const exportQuotes = () => {
    const headers = ['Quote #', 'Customer', 'Sales Rep', 'Region', 'Renovation Type', 'Status', 'Total', 'Quote Date'];
    exportCSV(quotes.map(q => ({ 'Quote #': q.quote_number, 'Customer': q.customer_name, 'Sales Rep': q.sales_rep_name, 'Region': q.region, 'Renovation Type': q.renovation_type, 'Status': q.status, 'Total': q.total ?? 0, 'Quote Date': q.quote_date })), headers, `quotes-${new Date().toISOString().split('T')[0]}.csv`);
  };

  const exportCustomers = () => {
    const headers = ['Name', 'Email', 'Phone', 'Address', 'Region', 'Assigned Rep'];
    exportCSV(customers.map(c => ({ 'Name': c.name, 'Email': c.email, 'Phone': c.phone, 'Address': c.address, 'Region': c.region, 'Assigned Rep': c.assigned_to_name })), headers, `customers-${new Date().toISOString().split('T')[0]}.csv`);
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
        <div className="flex flex-wrap items-center gap-2">
          {/* Primary Actions */}
          {!isPurchaser && !isDataAdmin && (
            <Button data-tour="create-quote-btn" onClick={() => setShowNewQuotePrompt(true)} className="gap-2 shadow-lg shadow-primary/20">
              <Plus className="w-4 h-4" /> New Quote
            </Button>
          )}
          {!isDataAdmin && (
            <Button variant="outline" onClick={() => setMergeDialogOpen(true)} className="gap-2">
              <GitMerge className="w-4 h-4" /> Merge Quotes
            </Button>
          )}
          {!isDataAdmin && (
            <Button variant="outline" onClick={() => setShowInactive(v => !v)} className={`gap-2 ${showInactive ? 'border-amber-400 text-amber-700 bg-amber-50' : ''}`}>
              {showInactive ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
              {showInactive ? 'Active Quotes' : 'Inactive Quotes'}
            </Button>
          )}

          {/* More Actions Dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" className="w-9 h-9">
                <MoreVertical className="w-4 h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {(isAdmin || isEstimator || isFinance) && (
                <>
                  <DropdownMenuItem onClick={exportQuotes}><FileText className="w-4 h-4 mr-2" /> Export Quotes</DropdownMenuItem>
                  <DropdownMenuItem onClick={exportCustomers}><FileText className="w-4 h-4 mr-2" /> Export Customers</DropdownMenuItem>
                  <div className="h-px bg-muted my-1" />
                </>
              )}
              {(isAdmin || isSalesManager || isFinance) && (
                <DropdownMenuItem onClick={() => navigate('/visualizer/photo')}>
                  <Wand2 className="w-4 h-4 mr-2" /> Room Visualizer
                </DropdownMenuItem>
              )}
              {(isAdmin || isSalesManager) && (
                <DropdownMenuItem onClick={() => setSketchPadOpen(true)}>
                  <PenLine className="w-4 h-4 mr-2" /> Design Sketch
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => navigate('/quote-engagement')}>
                <Activity className="w-4 h-4 mr-2" /> Quote Engagement
              </DropdownMenuItem>
              {(isAdmin || isPurchaser || isDataAdmin) && (
                <DropdownMenuItem onClick={() => navigate('/rough-materials-advisor')}>
                  <Hammer className="w-4 h-4 mr-2" /> Rough Materials Advisor
                </DropdownMenuItem>
              )}
              <>
                <div className="h-px bg-muted my-1" />
                <DropdownMenuItem onClick={() => navigate('/template-library')}>
                  <LayoutTemplate className="w-4 h-4 mr-2" /> Template Library
                </DropdownMenuItem>
              </>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Filters */}
      <Card className="p-4 mb-6">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input placeholder="Search by customer, quote #, email, phone, address, rep, store..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
            </div>
            <Select value={siteVisitFilter} onValueChange={setSiteVisitFilter}>
              <SelectTrigger className="w-full sm:w-40 h-9 text-sm"><SelectValue placeholder="Site Visit" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="All">All Site Visits</SelectItem>
                <SelectItem value="Booked">Booked</SelectItem>
                <SelectItem value="Not Booked">Not Booked</SelectItem>
              </SelectContent>
            </Select>
            {(isAdmin || isSalesManager) && allSalesReps.length > 0 && (
              <Select value={salesRepFilter} onValueChange={setSalesRepFilter}>
                <SelectTrigger className="w-full sm:w-44 h-9 text-sm"><SelectValue placeholder="All Sales Reps" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Sales Reps</SelectItem>
                  {allSalesReps.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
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
              <button key={s} onClick={() => setStatusFilter(s)} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${statusFilter === s ? 'bg-secondary text-secondary-foreground shadow-sm' : 'bg-muted text-muted-foreground hover:bg-muted/80'}`}>
                {s}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {/* Table */}
      {isLoading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <FileText className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">
            {search ? `No quotes matching "${search}"` : 'No quotes found'}
          </p>
          {search && quotes.some(q => {
            const searchLower = search.toLowerCase();
            const matchesSearch = q.customer_name?.toLowerCase().includes(searchLower) || 
              q.quote_number?.toLowerCase().includes(searchLower) ||
              q.customer_email?.toLowerCase().includes(searchLower) ||
              q.customer_phone?.includes(search) ||
              q.customer_address?.toLowerCase().includes(searchLower);
            const isInactive = q.is_active === false;
            return matchesSearch && isInactive;
          }) && (
            <p className="text-xs text-muted-foreground mt-2">
              Some inactive quotes match your search. <button onClick={() => setShowInactive(true)} className="text-primary hover:underline">Show inactive quotes</button>
            </p>
          )}
          {search && isSalesRep && quotes.some(q => {
            const searchLower = search.toLowerCase();
            return (q.customer_name?.toLowerCase().includes(searchLower) || 
              q.quote_number?.toLowerCase().includes(searchLower)) &&
              q.sales_rep_email !== user?.email;
          }) && (
            <p className="text-xs text-muted-foreground mt-2">
              Quotes matching "{search}" exist but are assigned to other sales reps.
            </p>
          )}
          {search && (salesRepFilter !== 'All' || regionFilter !== 'All' || statusFilter !== 'All') && (
            <p className="text-xs text-muted-foreground mt-2">
              Try clearing your filters (Sales Rep, Region, or Status) to see more results.
            </p>
          )}
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1600px] table-fixed">
              <thead>
                <tr className="border-b bg-muted/50">
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3 w-8"></th>
                  {!isPurchaser && !isDataAdmin && <th className="text-left text-xs font-semibold text-muted-foreground px-1 py-3 w-12">Actions</th>}
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3 min-w-[120px]">Quote #</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3 min-w-[200px]">Customer</th>
                  {(isAdmin || isSalesManager || isEstimator || isFinance) && <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3 min-w-[150px]">Sales Rep</th>}
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3 min-w-[180px]">Notes</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3 min-w-[200px]">Comments</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3 min-w-[150px]">Type</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3 min-w-[130px]">Status</th>
                  {!isPurchaser && <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3 min-w-[100px]">Total</th>}
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3 min-w-[120px]">Payments</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3 min-w-[100px]">Date</th>
                  
                </tr>
              </thead>
              <tbody>
                {(showAllQuotes ? filtered : filtered.slice(0, 15)).map(q => (
                  <tr key={q.id} className={`border-b last:border-0 hover:bg-muted/30 transition-colors ${isPurchaser || isDataAdmin ? 'cursor-default' : 'cursor-pointer'} ${q.is_active === false ? 'opacity-60 bg-muted/20' : ''}`} onClick={() => !isPurchaser && !isDataAdmin && navigate(`/quote/${q.id}`)}>
                    <td className="px-2 py-3 text-center">
                      {q.merged_from_quote_ids?.length > 0 && (
                        <span title="Merged quote" className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">M</span>
                      )}
                    </td>
                    {!isPurchaser && !isDataAdmin && (
                      <td className="px-1 py-3 text-left" onClick={e => e.stopPropagation()}>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8"><MoreHorizontal className="w-4 h-4" /></Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="start">
                            <DropdownMenuItem onClick={() => navigate(`/quote/${q.id}`)}><FileText className="w-4 h-4 mr-2" /> Open</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => navigate(`/quote-preview/${q.id}`)}><Eye className="w-4 h-4 mr-2" /> Preview</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => duplicateMutation.mutate(q)}><Copy className="w-4 h-4 mr-2" /> Duplicate</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => addOnMutation.mutate(q)}><FileText className="w-4 h-4 mr-2" /> Add-on Contract</DropdownMenuItem>
                            <DropdownMenuItem onClick={() => navigate(`/material-order/${q.id}`)}><Package className="w-4 h-4 mr-2" /> Material Order</DropdownMenuItem>
                            {(isSalesRep || !['Sent', 'Sold', 'Sold Paid in Full'].includes(q.status) || q.is_active === false) && (
                              <DropdownMenuItem onClick={() => { if (q.is_active === false) { toggleActiveMutation.mutate({ quoteId: q.id, is_active: true }); } else { setInactiveWarningQuote(q); } }}>
                                {q.is_active === false ? <><Eye className="w-4 h-4 mr-2" /> Mark Active</> : <><EyeOff className="w-4 h-4 mr-2" /> Mark Inactive</>}
                              </DropdownMenuItem>
                            )}
                            {isAdmin && (
                              <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <DropdownMenuItem onSelect={e => e.preventDefault()} className="text-destructive cursor-pointer"><Trash2 className="w-4 h-4 mr-2" /> Delete</DropdownMenuItem>
                                </AlertDialogTrigger>
                                <AlertDialogContent>
                                  <AlertDialogHeader>
                                    <AlertDialogTitle>Delete Quote</AlertDialogTitle>
                                    <AlertDialogDescription>Are you sure you want to delete quote <strong>{q.quote_number}</strong>? This action cannot be undone.</AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                                  <AlertDialogAction onClick={() => deleteMutation.mutate(q.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete</AlertDialogAction>
                                </AlertDialogContent>
                              </AlertDialog>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    )}
                    <td className="px-4 py-3">
                     <div className="text-sm font-mono font-medium text-primary">{q.quote_number}</div>
                     {q.quote_label && <div className="text-xs font-medium text-primary bg-primary/10 px-1.5 py-0.5 rounded-full inline-block mt-0.5">{q.quote_label}</div>}
                     {q.lead_id && !/^[a-f0-9]{24}$/.test(q.lead_id) && <div className="text-xs text-muted-foreground font-mono">Lead: {q.lead_id}</div>}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      <div className="font-medium">{q.customer_name}</div>
                      {q.customer_address && <div className="text-xs text-muted-foreground truncate max-w-[180px]">{q.customer_address}</div>}
                    </td>
                    {(isAdmin || isSalesManager || isEstimator || isFinance) && (
                      <td className="px-4 py-3 text-sm text-muted-foreground">{q.sales_rep_name || '—'}</td>
                    )}
                    <td className="px-4 py-3 max-w-[180px]">
                      {q.notes ? (
                        <p className="text-xs text-muted-foreground line-clamp-2 whitespace-pre-wrap">{q.notes}</p>
                      ) : (
                        <span className="text-xs text-muted-foreground/40 italic">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3"><InlineDiscussionCell quoteId={q.id} /></td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">{q.renovation_type}</td>
                    <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                      <div className="flex items-center gap-2">
                        {(isAdmin || isSalesManager || !['Sold', 'Sold Paid in Full'].includes(q.status)) ? (
                          <Select value={q.status} onValueChange={(status) => updateStatusMutation.mutate({ quoteId: q.id, status })}>
                            <SelectTrigger className="w-32 h-8 text-xs"><SelectValue /></SelectTrigger>
                            <SelectContent>{QUOTE_STATUSES.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                          </Select>
                        ) : (
                          <Select value={q.status} disabled><SelectTrigger className="w-32 h-8 text-xs"><SelectValue /></SelectTrigger></Select>
                        )}
                        {q.is_active === false && (
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-xs font-semibold bg-slate-100 text-slate-500 border border-slate-200">Inactive</span>
                        )}
                      </div>
                    </td>
                    {!isPurchaser && <td className="px-4 py-3 text-sm font-semibold text-right">{formatCurrency(q.total)}</td>}
                    <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                      {(q.status === 'Sold' || q.status === 'Sold Paid in Full') ? (() => {
                        const r = reportMap[q.id] || {};
                        const milestones = [{ pct: 40, amount: r.payment_1_amount, date: r.payment_1_date }, { pct: 40, amount: r.payment_2_amount, date: r.payment_2_date }, { pct: 20, amount: r.payment_3_amount, date: r.payment_3_date }];
                        const hasAny = milestones.some(m => m.amount > 0);
                        if (!hasAny) return <span className="text-xs text-muted-foreground">—</span>;
                        const collected = milestones.filter(m => m.date).reduce((s, m) => s + (m.pct || 0), 0);
                        return (
                          <div className="min-w-[90px]">
                            <div className="flex gap-0.5 mb-1">
                              {milestones.map((m, i) => (
                                <div key={i} title={m.date ? `${m.pct}% received` : `${m.pct}% pending`} style={{ width: `${m.pct}%` }} className={`h-2 rounded-sm ${m.date ? 'bg-emerald-500' : m.amount > 0 ? 'bg-amber-300' : 'bg-muted'}`} />
                              ))}
                            </div>
                            <span className="text-xs text-muted-foreground">{collected}% collected</span>
                          </div>
                        );
                      })() : <span className="text-xs text-muted-foreground">—</span>}
                    </td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">{q.quote_date ? format(new Date(q.quote_date), 'MMM d, yyyy') : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {filtered.length > 15 && (
        <div className="mt-4 flex items-center justify-between gap-4">
          <p className="text-sm text-muted-foreground">
            Showing {showAllQuotes ? filtered.length : 15} of {filtered.length} quotes
          </p>
          <button onClick={() => setShowAllQuotes(v => !v)} className="text-sm text-primary hover:underline font-medium">
            {showAllQuotes ? 'Show less' : `Show all ${filtered.length} quotes`}
          </button>
        </div>
      )}

      {/* Inactive Warning Dialog */}
      <AlertDialog open={!!inactiveWarningQuote} onOpenChange={(open) => { if (!open) setInactiveWarningQuote(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mark Quote as Inactive?</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>Quote {inactiveWarningQuote?.quote_number}</strong> for <strong>{inactiveWarningQuote?.customer_name}</strong> will be marked inactive.
              <br /><br />
              <span className="text-destructive font-medium">⚠️ Inactive quotes with statuses New, Pending, or Sent are automatically deleted after 30 days.</span>
              <br /><br />
              Are you sure you want to continue?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogCancel onClick={() => setInactiveWarningQuote(null)}>Cancel</AlertDialogCancel>
          <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => { toggleActiveMutation.mutate({ quoteId: inactiveWarningQuote.id, is_active: false }); setInactiveWarningQuote(null); }}>
            Mark Inactive
          </AlertDialogAction>
        </AlertDialogContent>
      </AlertDialog>

      <MergeQuotesDialog open={mergeDialogOpen} onOpenChange={setMergeDialogOpen} quotes={allMergeableQuotes} />
      <DrawingPad open={sketchPadOpen} onClose={() => setSketchPadOpen(false)} onSave={() => setSketchPadOpen(false)} />
      <NewQuoteDialog open={showNewQuotePrompt} onOpenChange={setShowNewQuotePrompt} />
      <LoadTemplateDialog
        isOpen={selectedTemplate === 'pick'}
        onClose={() => setSelectedTemplate(null)}
        renovationType=""
        onLoad={(template) => { setSelectedTemplate(null); sessionStorage.setItem('pendingTemplate', JSON.stringify(template)); navigate('/quote/new'); }}
      />
    </div>
  );
}