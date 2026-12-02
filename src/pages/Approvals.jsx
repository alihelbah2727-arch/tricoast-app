import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Search, Check, X, ShieldCheck, Trash2, Paperclip, ExternalLink, ChevronLeft, ChevronRight, ClipboardList, ClipboardCheck, HardHat, Package, Loader2, RotateCcw } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import ApprovalPill from '@/components/ApprovalPill';
import { formatCurrency, calculateQuoteTotals } from '@/lib/quoteUtils';
import { useToast } from '@/components/ui/use-toast';
import { format } from 'date-fns';
import ApprovalsMetrics from '@/components/approvals/ApprovalsMetrics';
import CommentPopover from '@/components/approvals/CommentPopover';
import QuoteApprovalsTab from '@/components/approvals/QuoteApprovalsTab';
import ReactivationRequestsTab from '@/components/approvals/ReactivationRequestsTab';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import ScopeSlidePanel from '@/components/scheduling/ScopeSlidePanel';
import POPendingApprovals from '@/components/finance/POPendingApprovals';
import ServiceCatalogSuggestionsPanel from '@/components/settings/ServiceCatalogSuggestionsPanel';
import QASignoffsTab from '@/components/approvals/QASignoffsTab';
import UnapproveConfirmDialog from '@/components/approvals/UnapproveConfirmDialog';
import { Lightbulb } from 'lucide-react';
import { useResolveUserName } from '@/lib/useResolveUserName';

const FILTERS = ['All', 'Pending', 'Approved', 'Rejected'];

export default function Approvals() {
  const navigate = useNavigate();
  const [filter, setFilter] = useState('All');
  const [activeTab, setActiveTab] = useState('quotes');
  const [search, setSearch] = useState('');
  const [approveDialog, setApproveDialog] = useState(null);
  const [approvePrice, setApprovePrice] = useState(0);
  const [approveDescription, setApproveDescription] = useState('');
  const [approveName, setApproveName] = useState('');
  const [approveScopes, setApproveScopes] = useState([]);
  const [scopeLabourPrices, setScopeLabourPrices] = useState({});
  const [scopeDescription, setScopeDescription] = useState({});
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { toast } = useToast();
  const isAdmin = user?.role?.toLowerCase() === 'admin';
  const isSalesManager = user?.role?.toLowerCase() === 'sales_manager';
  const resolveName = useResolveUserName();
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [attachmentIdx, setAttachmentIdx] = useState(0);
  const [approvingLine, setApprovingLine] = useState(false);
  const [unapproveLine, setUnapproveLine] = useState(null);

  // Kept fresh: a custom line can be submitted, approved or rejected from the quote
  // builder, another approver's session, or an automation while this page is open.
  const { data: allLines = [], isLoading, refetch: refetchAllLines } = useQuery({
    queryKey: ['customLines'],
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const p = await base44.entities.ServiceLineItem.filter({ is_custom: true, approval_status: { $ne: 'N/A' } }, { sort: '-created_date', limit: 500, fields: ['id', 'created_date', 'updated_date', 'quote_id', 'line_item_name', 'description', 'contractor_notes', 'quantity', 'unit_price', 'is_custom', 'is_optional', 'approval_status', 'approved_by', 'approved_at', 'assigned_scopes', 'scope_labour_prices', 'scope_description', 'include_management_fee'] });
      return Array.isArray(p) ? p : (p.items || []);
    },
  });

  const APPROVAL_QUOTE_FIELDS = ['id', 'created_date', 'updated_date', 'quote_number', 'parent_quote_id',
    'customer_name', 'customer_email', 'customer_address', 'region', 'renovation_type',
    'sales_rep_name', 'sales_rep_email', 'quote_date', 'status', 'approval_status', 'approved_by',
    'is_active', 'consultant_paid', 'consultant_paid_date', 'consultant_paid_by', 'notes',
    'material_total', 'management_fee_enabled', 'condo_charge_enabled', 'permit_enabled',
    'permit_amount', 'contingency_enabled', 'contingency_amount', 'materials_markup_pct',
    'subtotal', 'tax_rate', 'total', 'monthly_loan_estimate', 'commission_amount',
    'rep_signature', 'customer_signature', 'customer_signature_date', 'signed_contract_url'];

  const { data: quotes = [] } = useQuery({
    queryKey: ['allQuotes'],
    queryFn: async () => {
      const p = await base44.entities.Quote.list({ sort: '-created_date', limit: 500, fields: APPROVAL_QUOTE_FIELDS });
      return Array.isArray(p) ? p : (p.items || []);
    },
  });

  // Custom line items may belong to quotes that fall outside the 500 most-recently-updated
  // quotes above (e.g. an old, already-approved quote). Backfill the specific quotes those
  // lines reference so Customer / Sales Rep columns resolve instead of showing "—".
  const customLineQuoteIds = useMemo(
    () => [...new Set(allLines.map((l) => l.quote_id).filter(Boolean))],
    [allLines]
  );
  const missingQuoteIds = useMemo(
    () => customLineQuoteIds.filter((id) => !quotes.some((q) => q.id === id)),
    [customLineQuoteIds, quotes]
  );
  const { data: extraQuotes = [] } = useQuery({
    queryKey: ['customLineQuotes', missingQuoteIds],
    queryFn: async () => {
      const p = await base44.entities.Quote.filter({ id: { $in: missingQuoteIds } }, { limit: 500, fields: APPROVAL_QUOTE_FIELDS });
      return Array.isArray(p) ? p : (p.items || []);
    },
    enabled: missingQuoteIds.length > 0,
  });
  const allQuotes = useMemo(() => [...quotes, ...extraQuotes], [quotes, extraQuotes]);

  const { data: pendingQuotes = [] } = useQuery({
    queryKey: ['pendingQuotesCount'],
    queryFn: () => base44.entities.Quote.filter({ approval_status: 'pending_approval' }, '-approval_requested_at', 200),
  });

  // Consultant requests to reactivate an auto-archived quote.
  const { data: pendingReactivationRequests = [] } = useQuery({
    queryKey: ['quoteReactivationRequests', 'pending'],
    queryFn: () => base44.entities.QuoteReactivationRequest.filter({ status: 'Pending' }, '-created_date', 200),
  });

  const { data: pendingPOApprovals = [] } = useQuery({
    queryKey: ['po-pending-approvals-count'],
    queryFn: () => base44.entities.MaterialOrder.filter({ approval_status: 'pending_approval' }, '-approval_requested_at', 200),
    staleTime: 60000,
  });

  // QA tests a manager sent to an admin for sign-off.
  const { data: pendingSignoffs = [], refetch: refetchPendingSignoffs } = useQuery({
    queryKey: ['qa-signoffs-pending'],
    queryFn: async () => {
      const page = await base44.entities.QATestSignoff.filter({ status: 'Pending' }, { sort: '-requested_at', limit: 200 });
      return Array.isArray(page) ? page : page?.items || [];
    },
    enabled: isAdmin,
    staleTime: 30000,
  });

  const { data: scopeReviews = [], refetch: refetchScopeReviews, isLoading: scopeReviewsLoading } = useQuery({
    queryKey: ['scopeReviews'],
    queryFn: () => base44.entities.ScopeReview.list('-created_date', 200),
  });

  const { data: quoteReports = [] } = useQuery({
    queryKey: ['allQuoteReports'],
    queryFn: () => base44.entities.QuoteReport.list(null, 500),
  });

  const { data: catalogSuggestions = [] } = useQuery({
    queryKey: ['serviceCatalogSuggestions'],
    queryFn: async () => {
      const all = [];
      let skip = 0;
      const pageSize = 5000;
      while (true) {
        const batch = await base44.entities.ServiceCatalogSuggestion.list('-created_date', pageSize, skip);
        all.push(...batch);
        if (batch.length < pageSize) break;
        skip += pageSize;
      }
      return all;
    },
  });
  const pendingCatalogSuggestions = catalogSuggestions.filter(s => s.status === 'pending');

  const scopeReviewQuoteIds = useMemo(() => [...new Set(scopeReviews.map(r => r.quote_id).filter(Boolean))], [scopeReviews]);

  const { data: reviewServiceLines = [] } = useQuery({
    queryKey: ['reviewServiceLines', scopeReviewQuoteIds.join(',')],
    queryFn: async () => {
      const p = await base44.entities.ServiceLineItem.list({ sort: null, limit: 2000, fields: ['id', 'created_date', 'updated_date', 'quote_id', 'line_item_name', 'description', 'contractor_notes', 'quantity', 'unit_price', 'is_custom', 'is_optional', 'approval_status', 'approved_by', 'approved_at', 'assigned_scopes', 'scope_labour_prices', 'scope_description', 'include_management_fee'] });
      return Array.isArray(p) ? p : (p.items || []);
    },
    enabled: scopeReviewQuoteIds.length > 0,
    staleTime: 60000,
  });



  const [scopeReviewDrawer, setScopeReviewDrawer] = useState(null); // { review, quote }
  const [loadingReviewQuote, setLoadingReviewQuote] = useState(null); // review.id being loaded
  const [savingReview, setSavingReview] = useState(false);

  const pendingScopeReviews = scopeReviews.filter(r => r.status === 'Pending');

  const handleScopeReviewAction = async (review, status, notes = '') => {
    setSavingReview(true);
    try {
      await base44.entities.ScopeReview.update(review.id, {
        status,
        admin_notes: notes,
        reviewed_by_email: user?.email || '',
        reviewed_at: new Date().toISOString(),
      });
      if (status === 'Approved') {
        try {
          await base44.functions.invoke('notifyScopeReviewApproved', {
            quote_id: review.quote_id,
            quote_number: review.quote_number,
            customer_name: review.customer_name,
            customer_address: review.customer_address,
            trade: review.trade,
            renovation_type: review.renovation_type,
            reviewed_by_email: user?.email || '',
            requested_by_email: review.requested_by_email,
          });
        } catch (e) {
          console.error('Failed to notify scheduling of scope approval:', e);
        }
      } else if (status === 'Rejected' && review.requested_by_email) {
        base44.functions.invoke('notifyApprovalDecision', {
          requester_email: review.requested_by_email,
          decision: 'rejected',
          item_type: 'Scope Review',
          item_label: review.trade || '',
          customer_name: review.customer_name,
          reviewed_by: user?.full_name || user?.email,
          link_url: `${window.location.origin}/scheduling`,
        }).catch(() => {});
      }
      refetchScopeReviews();
      if (scopeReviewDrawer?.review?.id === review.id) setScopeReviewDrawer(null);
    } finally {
      setSavingReview(false);
    }
  };

  const openScopeReviewDrawer = async (review) => {
    setLoadingReviewQuote(review.id);
    try {
      const quote = await base44.entities.Quote.get(review.quote_id);
      setScopeReviewDrawer({ review, quote });
    } finally {
      setLoadingReviewQuote(null);
    }
  };

  const { data: quoteAttachments = [] } = useQuery({
    queryKey: ['approvalAttachments', approveDialog?.quote_id],
    queryFn: () => base44.entities.QuoteAttachment.filter({ quote_id: approveDialog.quote_id }),
    enabled: !!approveDialog?.quote_id,
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.ServiceLineItem.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customLines'] });
      queryClient.invalidateQueries({ queryKey: ['quotesForApproval'] });
    },
    onError: (e) => {
      const msg = e?.message || 'Failed to update line item';
      const notFound = /not found/i.test(msg);
      // Stale row (line was deleted elsewhere) — refresh the list so it self-heals.
      if (notFound) {
        queryClient.invalidateQueries({ queryKey: ['customLines'] });
        queryClient.invalidateQueries({ queryKey: ['quotesForApproval'] });
        if (approveDialog) setApproveDialog(null);
        toast({ title: 'This line item no longer exists — list refreshed', variant: 'destructive' });
      } else {
        toast({ title: msg, variant: 'destructive' });
      }
    },
  });

  // Recompute and persist a quote's financial totals after one of its line items changes
  // (e.g. custom line item approved/rejected with a new price). Without this, add-on
  // contracts can render with a stale $0 total even though the approved item has a price.
  const recomputeQuoteTotals = async (quoteId) => {
    try {
      const [quote, services, materials, scopeLines] = await Promise.all([
        base44.entities.Quote.get(quoteId),
        base44.entities.ServiceLineItem.filter({ quote_id: quoteId }, null, 2000),
        base44.entities.MaterialLineItem.filter({ quote_id: quoteId }, null, 2000),
        base44.entities.ScopeLineItem.filter({ quote_id: quoteId }, null, 2000).catch(() => []),
      ]);
      const totals = calculateQuoteTotals(
        services, materials,
        quote.management_fee_enabled,
        quote.materials_markup_pct,
        quote.tax_rate,
        quote.condo_charge_enabled,
        scopeLines,
        quote.contingency_enabled,
        quote.contingency_amount,
        quote.permit_enabled,
        quote.permit_amount,
        quote.renovation_type
      );
      await base44.entities.Quote.update(quoteId, {
        service_total: totals.serviceTotal,
        material_total: totals.materialTotal,
        management_fee: totals.managementFee,
        subtotal: totals.subtotal,
        tax_amount: totals.taxAmount,
        total: totals.total,
        monthly_loan_estimate: totals.monthlyLoan ?? quote.monthly_loan_estimate ?? 0,
      });
      queryClient.invalidateQueries({ queryKey: ['allQuotes'] });
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
    } catch (err) {
      console.error('recomputeQuoteTotals failed', err);
    }
  };

  const deleteMutation = useMutation({
    mutationFn: (id) => base44.entities.ServiceLineItem.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customLines'] });
      toast({ title: 'Line item deleted' });
    },
    onError: (e) => toast({ title: e?.message || 'Failed to delete', variant: 'destructive' }),
  });

  const handleDelete = (line) => {
    if (window.confirm(`Delete "${line.line_item_name}"?`)) {
      deleteMutation.mutate(line.id);
    }
  };

  const handleBulkDelete = async () => {
    if (!window.confirm(`Delete ${selectedIds.size} selected item(s)?`)) return;
    let deleted = 0;
    let failed = 0;
    for (const id of selectedIds) {
      try {
        await base44.entities.ServiceLineItem.delete(id);
        deleted++;
      } catch {
        failed++;
      }
    }
    queryClient.invalidateQueries({ queryKey: ['customLines'] });
    setSelectedIds(new Set());
    if (failed > 0) {
      toast({ title: `Deleted ${deleted}, ${failed} failed`, variant: 'destructive' });
    } else {
      toast({ title: `${deleted} item(s) deleted` });
    }
  };

  const toggleSelect = (id) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filtered.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map(l => l.id)));
    }
  };

  const getQuoteInfo = (quoteId) => allQuotes.find(q => q.id === quoteId);

  // Sales rep display: prefer the quote's rep name; fall back to a real email
  // (ignoring system service accounts like service+…@no-reply.base44.com) and
  // finally the line's own creator email if it's a real person.
  const repDisplay = (qInfo, line) => {
    if (qInfo?.sales_rep_name) return qInfo.sales_rep_name;
    const candidates = [qInfo?.sales_rep_email, line.created_by];
    for (const c of candidates) {
      if (c && !/no-reply|service\+/i.test(c)) return c;
    }
    return '—';
  };

  const filtered = allLines.filter(line => {
    if (line.approval_status === 'N/A') return false;
    const matchFilter = filter === 'All' || line.approval_status === filter;
    if (!search) return matchFilter;
    const qInfo = getQuoteInfo(line.quote_id);
    const searchLower = search.toLowerCase();
    const matchSearch = (
      line.line_item_name?.toLowerCase().includes(searchLower) ||
      line.created_by?.toLowerCase().includes(searchLower) ||
      qInfo?.sales_rep_name?.toLowerCase().includes(searchLower) ||
      qInfo?.customer_name?.toLowerCase().includes(searchLower)
    );
    return matchFilter && matchSearch;
  });

  const handleApprove = (line) => {
    setApprovePrice(line.unit_price);
    setApproveDescription(line.description || '');
    setApproveName(line.line_item_name || '');
    setApproveScopes(line.assigned_scopes || []);
    setScopeLabourPrices(line.scope_labour_prices || {});
    const rawDesc = line.scope_description;
    let parsedDesc = {};
    if (rawDesc) {
      try { parsedDesc = typeof rawDesc === 'string' ? JSON.parse(rawDesc) : rawDesc; } catch { parsedDesc = {}; }
    }
    setScopeDescription(parsedDesc);
    setApproveDialog(line);
    setAttachmentIdx(0);
  };

  const confirmApprove = async () => {
    if (!approveDialog) return;
    setApprovingLine(true);
    try {
      await updateMutation.mutateAsync({
        id: approveDialog.id,
        data: {
          approval_status: 'Approved',
          line_item_name: approveName.trim() || approveDialog.line_item_name,
          approved_unit_price: approvePrice,
          unit_price: approvePrice,
          total_price: (approveDialog.quantity || 1) * approvePrice,
          description: approveDescription,
          assigned_scopes: approveScopes,
          scope_labour_prices: scopeLabourPrices,
          scope_description: JSON.stringify(scopeDescription),
          approved_by: user?.full_name || user?.email || '',
          approved_at: new Date().toISOString(),
        },
      });
      if (approveDialog?.quote_id) await recomputeQuoteTotals(approveDialog.quote_id);
      await refetchAllLines();
      const qInfo = getQuoteInfo(approveDialog.quote_id);
      const requesterEmail = qInfo?.sales_rep_email || approveDialog.created_by;
      if (requesterEmail) {
        base44.functions.invoke('notifyApprovalDecision', {
          requester_email: requesterEmail,
          decision: 'approved',
          item_type: 'Custom Line Item',
          item_label: approveName.trim() || approveDialog.line_item_name || '',
          customer_name: qInfo?.customer_name,
          reviewed_by: user?.full_name || user?.email,
          link_url: `${window.location.origin}/approvals`,
        }).catch(() => {});
      }
      toast({ title: 'Line item approved' });
      setApproveDialog(null);
    } catch {
      // Error toast handled by updateMutation.onError
    } finally {
      setApprovingLine(false);
    }
  };

  const handleReject = async (line) => {
    try {
      await updateMutation.mutateAsync({
        id: line.id,
        data: {
          approval_status: 'Rejected',
          approved_by: user?.full_name || user?.email || '',
          approved_at: new Date().toISOString(),
        },
      });
      if (line?.quote_id) await recomputeQuoteTotals(line.quote_id);
      await refetchAllLines();
      const qInfo = getQuoteInfo(line.quote_id);
      const requesterEmail = qInfo?.sales_rep_email || line.created_by;
      if (requesterEmail) {
        base44.functions.invoke('notifyApprovalDecision', {
          requester_email: requesterEmail,
          decision: 'rejected',
          item_type: 'Custom Line Item',
          item_label: line.line_item_name || '',
          customer_name: qInfo?.customer_name,
          reviewed_by: user?.full_name || user?.email,
          link_url: `${window.location.origin}/approvals`,
        }).catch(() => {});
      }
      toast({ title: 'Line item rejected' });
    } catch {
      // Error toast handled by updateMutation.onError
    }
  };

  // Reverse a custom line approval: it returns to Pending with no decision on it.
  // approval_reset_at is stamped so an open Quote Builder — and that builder's next
  // save — treats the withdrawal as the newest decision instead of restoring the
  // approval it still has in memory.
  const handleUnapprove = async (line) => {
    if (!line) return;
    try {
      await updateMutation.mutateAsync({
        id: line.id,
        data: {
          approval_status: 'Pending',
          approved_by: '',
          approved_at: null,
          approval_reset_at: new Date().toISOString(),
        },
      });
      if (line.quote_id) await recomputeQuoteTotals(line.quote_id);
      await refetchAllLines();
      toast({ title: 'Approval removed — line item is back in the pending queue' });
    } catch {
      // Error toast handled by updateMutation.onError
    }
  };

  const getNetMargin = (quoteId) => {
    const quote = quotes.find(q => q.id === quoteId);
    if (!quote) return null;
    const subtotal = quote.subtotal || 0;
    if (subtotal === 0) return null;

    // Sum scope labour prices from service lines (same as Reporting.jsx scopeCostMap)
    const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC'];
    const quoteLines = reviewServiceLines.filter(s => s.quote_id === quoteId && !s.is_optional);
    const scopeTotal = TRADES.reduce((tradeSum, trade) => {
      const tradeItems = quoteLines.filter(s => {
        if (s.assigned_scopes?.length > 0) return s.assigned_scopes.includes(trade);
        return (s.scope_labour_prices?.[trade] || 0) > 0;
      });
      const subtotalTrade = tradeItems.reduce((sum, s) => {
        const base = (s.scope_labour_prices?.[trade] || 0) * (s.quantity || 1);
        return sum + base + (s.include_management_fee ? base * 0.25 : 0);
      }, 0);
      return tradeSum + (quote.condo_charge_enabled ? subtotalTrade * 1.10 : subtotalTrade);
    }, 0);

    const material = quote.material_total || 0;
    const hdFee = subtotal * 0.12;
    const additionalHdFee = subtotal * 0.0125;
    const totalCosts = scopeTotal + material + hdFee + additionalHdFee;
    if (totalCosts === 0) return null;
    const margin = ((subtotal - totalCosts) / subtotal) * 100;
    return { margin, subtotal };
  };

  const pendingLineCount = allLines.filter(l => l.approval_status === 'Pending').length;

  // Opening the Custom Line Items tab re-reads the queue, so a decision made
  // elsewhere is reflected in the rows and the pending count right away.
  const handleTabChange = (value) => {
    setActiveTab(value);
    if (value === 'lines') refetchAllLines();
  };

  const filteredScopeReviews = scopeReviews.filter(r => {
    const matchFilter = filter === 'All' || r.status === filter;
    if (!search) return matchFilter;
    const s = search.toLowerCase();
    return matchFilter && (
      r.customer_name?.toLowerCase().includes(s) ||
      r.quote_number?.toLowerCase().includes(s) ||
      r.requested_by_name?.toLowerCase().includes(s) ||
      r.requested_by_email?.toLowerCase().includes(s) ||
      r.trade?.toLowerCase().includes(s)
    );
  });

  return (
    <div>
      <div className="mb-8">
        <div className="p-2.5 rounded-xl bg-primary/10 inline-block mb-2">
          <ShieldCheck className="w-5 h-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">Approvals</h1>
          <p className="text-sm text-muted-foreground">
            {pendingLineCount} custom line items · {pendingQuotes.length} quotes · {pendingScopeReviews.length} scope reviews · {pendingReactivationRequests.length} reactivation requests · {pendingPOApprovals.length} POs · {pendingCatalogSuggestions.length} catalog suggestions pending
          </p>
        </div>
      </div>

      <ApprovalsMetrics lines={allLines} quotes={quotes} />

      {/* Global filter bar */}
      <div className="flex flex-col sm:flex-row gap-3 mt-6 mb-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search by customer, sales rep, quote #..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex gap-1.5">
          {FILTERS.map(f => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                filter === f
                  ? 'bg-secondary text-secondary-foreground'
                  : 'bg-muted text-muted-foreground hover:bg-muted/80'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={handleTabChange} className="mt-2">
        <TabsList className="mb-6">
          <TabsTrigger value="quotes" className="gap-2">
            <ClipboardList className="w-4 h-4" />
            Quote Approvals
            {pendingQuotes.length > 0 && (
              <span className="ml-1 bg-primary text-primary-foreground text-xs rounded-full px-1.5 py-0.5 font-bold">
                {pendingQuotes.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="lines" className="gap-2">
            <ShieldCheck className="w-4 h-4" />
            Custom Line Items
            {pendingLineCount > 0 && (
              <span className="ml-1 bg-primary text-primary-foreground text-xs rounded-full px-1.5 py-0.5 font-bold">
                {pendingLineCount}
              </span>
            )}
          </TabsTrigger>
          {isAdmin && (
            <TabsTrigger value="qa-signoffs" className="gap-2">
              <ClipboardCheck className="w-4 h-4" />
              QA Sign-offs
              {pendingSignoffs.length > 0 && (
                <span className="ml-1 bg-red-600 text-white text-xs rounded-full px-1.5 py-0.5 font-bold">
                  {pendingSignoffs.length}
                </span>
              )}
            </TabsTrigger>
          )}
          {!isSalesManager && (
            <TabsTrigger value="scope-reviews" className="gap-2">
              <HardHat className="w-4 h-4" />
              Scope Reviews
              {pendingScopeReviews.length > 0 && (
                <span className="ml-1 bg-amber-500 text-white text-xs rounded-full px-1.5 py-0.5 font-bold">
                  {pendingScopeReviews.length}
                </span>
              )}
            </TabsTrigger>
          )}
          {(isAdmin || isSalesManager) && (
            <TabsTrigger value="reactivation-requests" className="gap-2">
              <RotateCcw className="w-4 h-4" />
              Reactivation Requests
              {pendingReactivationRequests.length > 0 && (
                <span className="ml-1 bg-amber-500 text-white text-xs rounded-full px-1.5 py-0.5 font-bold">
                  {pendingReactivationRequests.length}
                </span>
              )}
            </TabsTrigger>
          )}
          <TabsTrigger value="po-approvals" className="gap-2">
            <Package className="w-4 h-4" />
            PO Approvals
            {pendingPOApprovals.length > 0 && (
              <span className="ml-1 bg-primary text-primary-foreground text-xs rounded-full px-1.5 py-0.5 font-bold">
                {pendingPOApprovals.length}
              </span>
            )}
          </TabsTrigger>
          {isAdmin && (
            <TabsTrigger value="catalog-suggestions" className="gap-2">
              <Lightbulb className="w-4 h-4" />
              Catalog Suggestions
              {pendingCatalogSuggestions.length > 0 && (
                <span className="ml-1 bg-amber-500 text-white text-xs rounded-full px-1.5 py-0.5 font-bold">
                  {pendingCatalogSuggestions.length}
                </span>
              )}
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="quotes">
          <QuoteApprovalsTab search={search} filter={filter} />
        </TabsContent>

        <TabsContent value="lines">
          {isLoading ? (
            <div className="flex justify-center py-20">
              <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <Card className="p-12 text-center">
              <ShieldCheck className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
              <p className="text-muted-foreground">No custom lines found</p>
            </Card>
          ) : (
            <>
              {isAdmin && selectedIds.size > 0 && (
                <div className="flex items-center gap-3 mb-4 p-3 bg-destructive/5 border border-destructive/20 rounded-lg">
                  <span className="text-sm font-medium">{selectedIds.size} selected</span>
                  <Button size="sm" variant="outline" onClick={handleBulkDelete} className="gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10">
                    <Trash2 className="w-3.5 h-3.5" /> Delete Selected
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set())} className="text-muted-foreground">Clear</Button>
                </div>
              )}

              {/* Desktop Table */}
              <div className="hidden lg:block">
                <Card className="overflow-hidden">
                  <div className="overflow-x-auto min-h-0" style={{ WebkitOverflowScrolling: 'touch' }}>
                    <table className="w-full" style={{ minWidth: '768px' }}>
                      <thead>
                        <tr className="border-b bg-muted/50">
                          {isAdmin && (
                            <th className="px-4 py-3 w-8 shrink-0">
                              <Checkbox
                                checked={filtered.length > 0 && selectedIds.size === filtered.length}
                                onCheckedChange={toggleSelectAll}
                              />
                            </th>
                          )}
                          <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3 w-40">Line Item</th>
                          <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3 w-32">Customer</th>
                          <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3 w-32">Sales Rep</th>
                          <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3 w-28">Unit Price</th>
                          <th className="text-center text-xs font-semibold text-muted-foreground px-4 py-3 w-24">Status</th>
                          <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3 w-32">Approved By</th>
                          <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3 w-28">Date</th>
                          <th className="text-left text-xs font-semibold text-muted-foreground px-4 py-3 w-36">Comments</th>
                          <th className="text-right text-xs font-semibold text-muted-foreground px-4 py-3 w-40 shrink-0 sticky right-0 bg-muted-50 backdrop-blur z-10 border-l border-border/60">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.map(line => {
                          const qInfo = getQuoteInfo(line.quote_id);
                          return (
                            <tr key={line.id} className="border-b last:border-0 hover:bg-muted/30 transition-colors">
                              {isAdmin && (
                                <td className="px-4 py-3 w-8 shrink-0">
                                  <Checkbox checked={selectedIds.has(line.id)} onCheckedChange={() => toggleSelect(line.id)} />
                                </td>
                              )}
                              <td className="px-4 py-3 w-40">
                                <div className="text-sm font-medium">{line.line_item_name}</div>
                                <div className="text-xs text-muted-foreground">{line.description}</div>
                              </td>
                              <td className="px-4 py-3 text-sm w-32">{qInfo?.customer_name || '—'}</td>
                              <td className="px-4 py-3 text-sm w-32">{repDisplay(qInfo, line)}</td>
                              <td className="px-4 py-3 text-sm text-right font-medium w-28">{formatCurrency(line.unit_price)}</td>
                              <td className="px-4 py-3 text-center w-24"><ApprovalPill status={line.approval_status} /></td>
                              <td className="px-4 py-3 text-sm w-32">
                                {(line.approval_status === 'Approved' || line.approval_status === 'Rejected') ? (
                                  <div>
                                    <div className="text-xs font-medium truncate" title={line.approved_by}>{resolveName(line.approved_by) || '—'}</div>
                                    {line.approved_at && <div className="text-xs text-muted-foreground">{format(new Date(line.approved_at), 'MMM d')}</div>}
                                  </div>
                                ) : '—'}
                              </td>
                              <td className="px-4 py-3 text-sm text-muted-foreground w-28">
                                 {line.created_date ? format(new Date(line.created_date), 'MMM d, yyyy') : '—'}
                               </td>
                               <td className="px-4 py-3 w-16">
                                 <CommentPopover
                                   comment={line.contractor_notes}
                                   onSave={async (val) => {
                                     await base44.entities.ServiceLineItem.update(line.id, { contractor_notes: val });
                                     queryClient.invalidateQueries({ queryKey: ['customLines'] });
                                   }}
                                 />
                               </td>
                               <td className="px-4 py-3 text-right w-40 shrink-0 sticky right-0 bg-card z-10 border-l border-border/60">
                                 <div className="flex gap-1.5 justify-end flex-wrap">
                                  {line.approval_status === 'Pending' && (
                                    <>
                                      <Button size="sm" variant="outline" className="h-7 text-xs gap-1 text-emerald-600 border-emerald-200 hover:bg-emerald-50 whitespace-nowrap" onClick={() => handleApprove(line)}>
                                        <Check className="w-3 h-3" /> Approve
                                      </Button>
                                      <Button size="sm" variant="outline" className="h-7 text-xs gap-1 text-red-600 border-red-200 hover:bg-red-50 whitespace-nowrap" onClick={() => handleReject(line)}>
                                        <X className="w-3 h-3" /> Reject
                                      </Button>
                                    </>
                                  )}
                                  {isAdmin && line.approval_status === 'Approved' && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-7 text-xs gap-1 text-amber-600 border-amber-200 hover:bg-amber-50 whitespace-nowrap"
                                      title="Return this line item to the pending approval queue"
                                      onClick={() => setUnapproveLine(line)}
                                    >
                                      <RotateCcw className="w-3 h-3" /> Unapprove
                                    </Button>
                                  )}
                                  {isAdmin && (
                                    <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-destructive hover:text-destructive hover:bg-destructive/10 shrink-0" onClick={() => handleDelete(line)}>
                                      <Trash2 className="w-3 h-3" />
                                    </Button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>

              {/* Mobile Card Layout */}
              <div className="lg:hidden space-y-3">
                {filtered.map(line => {
                  const qInfo = getQuoteInfo(line.quote_id);
                  return (
                    <Card key={line.id} className="p-4">
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="font-semibold text-sm">{line.line_item_name}</div>
                            <div className="text-xs text-muted-foreground mt-1">{line.description}</div>
                          </div>
                          <ApprovalPill status={line.approval_status} />
                        </div>
                        <div className="grid grid-cols-2 gap-3 text-xs">
                          <div>
                            <p className="text-muted-foreground">Customer</p>
                            <p className="font-medium">{qInfo?.customer_name || '—'}</p>
                          </div>
                          <div>
                            <p className="text-muted-foreground">Sales Rep</p>
                            <p className="font-medium">{repDisplay(qInfo, line)}</p>
                          </div>
                          <div>
                            <p className="text-muted-foreground">Unit Price</p>
                            <p className="font-medium">{formatCurrency(line.unit_price)}</p>
                          </div>
                          <div>
                            <p className="text-muted-foreground">Date</p>
                            <p className="font-medium">{line.created_date ? format(new Date(line.created_date), 'MMM d') : '—'}</p>
                          </div>
                          <div>
                            <p className="text-muted-foreground">Approved By</p>
                            <p className="font-medium">{(line.approval_status === 'Approved' || line.approval_status === 'Rejected') ? (resolveName(line.approved_by) || '—') : '—'}</p>
                          </div>
                          </div>
                          <div className="flex items-center gap-1.5 pt-1">
                            <span className="text-xs text-muted-foreground">Comments:</span>
                            <CommentPopover
                              comment={line.contractor_notes}
                              onSave={async (val) => {
                                await base44.entities.ServiceLineItem.update(line.id, { contractor_notes: val });
                                queryClient.invalidateQueries({ queryKey: ['customLines'] });
                              }}
                            />
                            {line.contractor_notes && <span className="text-xs text-muted-foreground italic truncate max-w-[140px]">{line.contractor_notes}</span>}
                          </div>
                        <div className="flex gap-2 pt-2 border-t">
                          {line.approval_status === 'Pending' && (
                            <>
                              <Button size="sm" className="flex-1 h-8 text-xs gap-1 text-emerald-600 border-emerald-200 hover:bg-emerald-50 bg-emerald-50 border" onClick={() => handleApprove(line)}>
                                <Check className="w-3 h-3" /> Approve
                              </Button>
                              <Button size="sm" className="flex-1 h-8 text-xs gap-1 text-red-600 border-red-200 hover:bg-red-50 bg-red-50 border" onClick={() => handleReject(line)}>
                                <X className="w-3 h-3" /> Reject
                              </Button>
                            </>
                          )}
                          {isAdmin && line.approval_status === 'Approved' && (
                            <Button size="sm" variant="outline" className="flex-1 h-8 text-xs gap-1 text-amber-600 border-amber-200 hover:bg-amber-50" onClick={() => setUnapproveLine(line)}>
                              <RotateCcw className="w-3 h-3" /> Unapprove
                            </Button>
                          )}
                          {isAdmin && (
                            <Button size="sm" variant="ghost" className="h-8 text-destructive hover:text-destructive hover:bg-destructive/10" onClick={() => handleDelete(line)}>
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          )}
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </TabsContent>
        <TabsContent value="po-approvals">
          <POPendingApprovals filter={filter} />
        </TabsContent>

        {isAdmin && (
          <TabsContent value="qa-signoffs">
            <QASignoffsTab onDecided={refetchPendingSignoffs} />
          </TabsContent>
        )}

        {(isAdmin || isSalesManager) && (
          <TabsContent value="reactivation-requests">
            <ReactivationRequestsTab search={search} filter={filter} />
          </TabsContent>
        )}

        {isAdmin && (
          <TabsContent value="catalog-suggestions">
            <ServiceCatalogSuggestionsPanel />
          </TabsContent>
        )}

        <TabsContent value="scope-reviews">
          {scopeReviewsLoading ? (
            <div className="flex justify-center py-20">
              <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
            </div>
          ) : filteredScopeReviews.length === 0 ? (
            <Card className="p-12 text-center">
              <HardHat className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
              <p className="text-muted-foreground">No scope reviews found</p>
              <p className="text-xs text-muted-foreground mt-1">Total loaded: {scopeReviews.length} · Filter: {filter}</p>
            </Card>
          ) : (
            <div className="space-y-3">
              {filteredScopeReviews.map(review => (
                <Card key={review.id} className="p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`px-2 py-0.5 rounded text-xs font-bold ${
                          review.trade === 'Labour' ? 'bg-red-50 text-red-700' :
                          review.trade === 'Plumbing' ? 'bg-violet-50 text-violet-700' :
                          review.trade === 'Electrical' ? 'bg-orange-50 text-orange-700' :
                          'bg-emerald-50 text-emerald-700'
                        }`}>{review.trade}</span>
                        <span className="font-semibold text-sm">{review.customer_name}</span>
                        {review.quote_number && <span className="text-xs text-muted-foreground">{review.quote_number}</span>}
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                          review.status === 'Pending' ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                          review.status === 'Approved' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                          'bg-red-50 text-red-700 border border-red-200'
                        }`}>{review.status}</span>
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground space-y-0.5">
                        {review.renovation_type && <div>Renovation: {review.renovation_type}</div>}
                        {review.customer_address && <div>{review.customer_address}</div>}
                        <div>Requested by: {review.requested_by_name || review.requested_by_email} · {review.created_date ? format(new Date(review.created_date), 'MMM d, yyyy h:mm a') : '—'}</div>
                        {review.status !== 'Pending' && (
                          <div>Reviewed by: {resolveName(review.reviewed_by_email) || '—'}{review.reviewed_at ? ` · ${format(new Date(review.reviewed_at), 'MMM d, yyyy h:mm a')}` : ''}</div>
                        )}
                         <div className="flex items-center gap-1.5 mt-1">
                           <span className="text-xs">Admin Notes:</span>
                           <CommentPopover
                             comment={review.admin_notes}
                             onSave={async (val) => {
                               await base44.entities.ScopeReview.update(review.id, { admin_notes: val });
                               refetchScopeReviews();
                             }}
                           />
                           {review.admin_notes && <span className="italic text-foreground/70 truncate max-w-[160px]">{review.admin_notes}</span>}
                         </div>
                        {(() => {
                          const nm = getNetMargin(review.quote_id);
                          if (!nm) return null;
                          const color = nm.margin >= 30 ? 'text-emerald-700' : nm.margin >= 15 ? 'text-amber-700' : 'text-red-700';
                          return (
                            <div className={`mt-1 font-semibold ${color}`}>
                              Gross Margin (after HD fees): {nm.margin.toFixed(1)}%
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                    <div className="flex flex-col gap-2 shrink-0">
                      {review.status === 'Pending' && isAdmin && (
                        <div className="flex gap-1.5">
                          <Button size="sm" variant="outline" className="h-7 text-xs gap-1 text-emerald-600 border-emerald-200 hover:bg-emerald-50"
                            disabled={loadingReviewQuote === review.id}
                            onClick={() => openScopeReviewDrawer(review)}>
                            <Check className="w-3 h-3" /> {loadingReviewQuote === review.id ? 'Loading...' : 'Review & Approve'}
                          </Button>
                          <Button size="sm" variant="outline" className="h-7 text-xs gap-1 text-red-600 border-red-200 hover:bg-red-50"
                            onClick={() => handleScopeReviewAction(review, 'Rejected')}>
                            <X className="w-3 h-3" /> Reject
                          </Button>
                        </div>
                      )}
                      {review.status !== 'Pending' && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs gap-1 whitespace-nowrap"
                          onClick={() => window.open(`/quote/${review.quote_id}`, '_blank')}
                        >
                          <ExternalLink className="w-3 h-3" /> Open Quote
                        </Button>
                      )}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Scope Review Drawer with approve/reject bar */}
      {scopeReviewDrawer && (
        <>
          <ScopeSlidePanel
            quote={scopeReviewDrawer.quote}
            materialLineItems={[]}
            onSendGeneralLabour={() => {}}
            onClose={() => setScopeReviewDrawer(null)}
          />
          {/* Floating approve/reject action bar pinned above the panel */}
          <div className="fixed bottom-0 right-0 z-[60] w-full max-w-3xl bg-background border-t border-border px-5 py-3 flex items-center justify-between gap-3 shadow-lg">
            <div className="text-sm font-medium text-muted-foreground">
              <span className="font-bold text-foreground">{scopeReviewDrawer.review.trade}</span> scope review for <span className="font-bold text-foreground">{scopeReviewDrawer.review.customer_name}</span>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" className="gap-1.5 text-red-600 border-red-200 hover:bg-red-50"
                disabled={savingReview}
                onClick={() => handleScopeReviewAction(scopeReviewDrawer.review, 'Rejected')}>
                <X className="w-4 h-4" /> Reject
              </Button>
              <Button size="sm" className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                disabled={savingReview}
                onClick={() => handleScopeReviewAction(scopeReviewDrawer.review, 'Approved')}>
                <Check className="w-4 h-4" /> {savingReview ? 'Approving...' : 'Approve'}
              </Button>
            </div>
          </div>
        </>
      )}

      <Dialog open={!!approveDialog} onOpenChange={() => setApproveDialog(null)}>
        <DialogContent className="w-[95vw] max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Approve Custom Line</DialogTitle>
          </DialogHeader>
          <div className="flex justify-end mb-4">
            <Button
              variant="outline"
              onClick={() => navigate(`/quote-preview/${approveDialog?.quote_id}`)}
              className="gap-2"
            >
              <ExternalLink className="w-4 h-4" /> View Quote Preview
            </Button>
          </div>
          <div className="space-y-4">
            <div>
              <Label>Line Item Name</Label>
              <Input
                value={approveName}
                onChange={e => setApproveName(e.target.value)}
                placeholder="Enter line item name"
              />
              <p className="text-xs text-muted-foreground mt-1">Edits here are saved to the quote line when you approve.</p>
            </div>
            {!approveDialog?.is_custom && (
              <div>
                <Label>Description</Label>
                <Input
                  value={approveDescription}
                  onChange={e => setApproveDescription(e.target.value)}
                  placeholder="Enter description"
                />
              </div>
            )}
            <div>
              <Label>Approved Unit Price</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={approvePrice}
                onChange={e => setApprovePrice(parseFloat(e.target.value) || 0)}
              />
              <p className="text-xs text-muted-foreground mt-1">Original: {formatCurrency(approveDialog?.unit_price)}</p>
            </div>
            <div>
              <Label>Assigned Scopes</Label>
              <div className="space-y-3 mt-1">
                {['Labour', 'Plumbing', 'Electrical', 'HVAC'].map(scope => (
                  <div key={scope} className="flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="flex items-center gap-2 cursor-pointer w-28 shrink-0">
                        <input
                          type="checkbox"
                          checked={approveScopes.includes(scope)}
                          onChange={e => {
                            if (e.target.checked) {
                              setApproveScopes(prev => [...prev, scope]);
                            } else {
                              setApproveScopes(prev => prev.filter(s => s !== scope));
                              setScopeLabourPrices(prev => { const next = { ...prev }; delete next[scope]; return next; });
                            }
                          }}
                          className="rounded border-input"
                        />
                        <span className="text-sm">{scope}</span>
                      </label>
                      {approveScopes.includes(scope) && (
                        <div className="flex items-center gap-1.5 flex-1">
                          <span className="text-xs text-muted-foreground shrink-0">{scope} $</span>
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            className="h-7 text-xs"
                            placeholder="0.00"
                            value={scopeLabourPrices[scope] || ''}
                            onChange={e => setScopeLabourPrices(prev => ({ ...prev, [scope]: parseFloat(e.target.value) || 0 }))}
                          />
                        </div>
                      )}
                    </div>
                    {approveScopes.includes(scope) && (
                      <div className="pl-7 w-full">
                        <Textarea
                          value={scopeDescription[scope] || ''}
                          onChange={e => setScopeDescription(prev => ({ ...prev, [scope]: e.target.value }))}
                          placeholder={`${scope} scope description...`}
                          rows={2}
                          className="text-xs w-full"
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
          {/* Attachments Viewer */}
          {quoteAttachments.length > 0 && (
            <div className="border rounded-lg overflow-hidden">
              <div className="flex items-center justify-between px-3 py-2 bg-muted/50 border-b">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Paperclip className="w-3.5 h-3.5" />
                  Attachments ({quoteAttachments.length})
                </div>
                <div className="flex items-center gap-1">
                  {quoteAttachments.length > 1 && (
                    <>
                      <button
                        onClick={() => setAttachmentIdx(i => Math.max(0, i - 1))}
                        disabled={attachmentIdx === 0}
                        className="p-0.5 rounded hover:bg-muted disabled:opacity-30"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <span className="text-xs text-muted-foreground px-1">{attachmentIdx + 1} / {quoteAttachments.length}</span>
                      <button
                        onClick={() => setAttachmentIdx(i => Math.min(quoteAttachments.length - 1, i + 1))}
                        disabled={attachmentIdx === quoteAttachments.length - 1}
                        className="p-0.5 rounded hover:bg-muted disabled:opacity-30"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </>
                  )}
                  <a
                    href={quoteAttachments[attachmentIdx]?.file_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ml-1 p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                    title="Open in new tab"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
              <div className="text-xs text-muted-foreground px-3 py-1.5 border-b bg-muted/20 truncate">
                {quoteAttachments[attachmentIdx]?.file_name}
              </div>
              {(() => {
                const att = quoteAttachments[attachmentIdx];
                if (!att) return null;
                const isImage = att.file_type?.startsWith('image/') || /\.(png|jpg|jpeg|gif|webp|svg)$/i.test(att.file_name);
                const isPDF = att.file_type === 'application/pdf' || /\.pdf$/i.test(att.file_name);
                if (isImage) {
                  return (
                    <div className="bg-muted/30 flex items-center justify-center p-3 min-h-[200px]">
                      <img src={att.file_url} alt={att.file_name} className="max-w-full max-h-[300px] object-contain rounded" />
                    </div>
                  );
                }
                if (isPDF) {
                  return <iframe src={att.file_url} className="w-full h-[300px] border-0" title={att.file_name} />;
                }
                return (
                  <div className="flex flex-col items-center justify-center py-8 gap-2 text-muted-foreground bg-muted/20">
                    <Paperclip className="w-8 h-8 opacity-40" />
                    <p className="text-xs">Preview not available</p>
                    <a href={att.file_url} target="_blank" rel="noopener noreferrer" className="text-xs text-primary underline">Download file</a>
                  </div>
                );
              })()}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setApproveDialog(null)} disabled={approvingLine}>Cancel</Button>
            <Button onClick={confirmApprove} disabled={approvingLine} className="gap-2">
              {approvingLine ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              {approvingLine ? 'Approving...' : 'Confirm Approval'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <UnapproveConfirmDialog
        open={!!unapproveLine}
        itemType="custom line approval"
        itemLabel={unapproveLine?.line_item_name || ''}
        onConfirm={() => handleUnapprove(unapproveLine)}
        onCancel={() => setUnapproveLine(null)}
      />
    </div>
  );
}