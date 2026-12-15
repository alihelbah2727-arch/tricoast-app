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
import { useManagerScope } from '@/lib/managerRegions';
import ManagerRegionSwitch from '@/components/ManagerRegionSwitch';
import WaitBadge from '@/components/WaitBadge';
import { formatPersonName } from '@/lib/displayName';

// New UI: the page opens on what is waiting; decided items are one click away.
const FILTERS = [
  { id: 'Pending', label: 'Waiting' },
  { id: 'Approved', label: 'Approved' },
  { id: 'Rejected', label: 'Rejected' },
  { id: 'All', label: 'All' },
];
const GROUPS_PAGE = 25;

export default function Approvals() {
  const navigate = useNavigate();
  const [filter, setFilter] = useState('Pending');
  const [shownGroups, setShownGroups] = useState(GROUPS_PAGE);
  // New UI: Team today links straight to a tab (?tab=lines, ?tab=reactivation-requests)
  const [activeTab, setActiveTab] = useState(() => {
    try { return new URLSearchParams(window.location.search).get('tab') || 'quotes'; } catch { return 'quotes'; }
  });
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
  // A sales manager sees their own regions, or all of them (src/lib/managerRegions.js).
  const scope = useManagerScope(user);

  // Kept fresh: a custom line can be submitted, approved or rejected from the quote
  // builder, another approver's session, or an automation while this page is open.
  const LINE_FIELDS = ['id', 'created_date', 'updated_date', 'quote_id', 'line_item_name', 'description', 'contractor_notes', 'quantity', 'unit_price', 'is_custom', 'is_optional', 'approval_status', 'approved_by', 'approved_at', 'assigned_scopes', 'scope_labour_prices', 'scope_description', 'include_management_fee'];
  const { data: recentLines = [], isLoading } = useQuery({
    queryKey: ['customLines'],
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const p = await base44.entities.ServiceLineItem.filter({ is_custom: true, approval_status: { $ne: 'N/A' } }, { sort: '-created_date', limit: 500, fields: LINE_FIELDS });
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

  const { data: quotes = [], isSuccess: quotesLoaded } = useQuery({
    queryKey: ['allQuotes'],
    queryFn: async () => {
      const p = await base44.entities.Quote.list({ sort: '-created_date', limit: 500, fields: APPROVAL_QUOTE_FIELDS });
      return Array.isArray(p) ? p : (p.items || []);
    },
  });

  // Custom line items may belong to quotes that fall outside the 500 most-recently-updated
  // quotes above (e.g. an old, already-approved quote). Backfill the specific quotes those
  // lines reference so Customer / Sales Rep columns resolve instead of showing "—".
  // New UI: waiting lines are loaded on their own with no cap. The list above holds only
  // the newest 500 custom lines, so an older line still waiting for a decision was never shown.
  const { data: waitingLines = [] } = useQuery({
    queryKey: ['customLines', 'waiting'],
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const p = await base44.entities.ServiceLineItem.filter({ is_custom: true, approval_status: 'Pending' }, { sort: '-created_date', limit: 2000, fields: LINE_FIELDS });
      return Array.isArray(p) ? p : (p.items || []);
    },
  });
  // Refreshes both line lists (the key prefix matches both).
  const refetchAllLines = () => queryClient.invalidateQueries({ queryKey: ['customLines'] });
  const allLines = useMemo(() => {
    const byId = new Map(recentLines.map((l) => [l.id, l]));
    for (const l of waitingLines) if (!byId.has(l.id)) byId.set(l.id, l);
    return [...byId.values()];
  }, [recentLines, waitingLines]);

  const customLineQuoteIds = useMemo(
    () => [...new Set(allLines.map((l) => l.quote_id).filter(Boolean))],
    [allLines]
  );
  // New UI: the quotes behind waiting lines are looked up first, on their own (a few),
  // and the rest (often ~200, slow) separately, so the default Waiting view is not held up.
  const quoteIdSet = useMemo(() => new Set(quotes.map((q) => q.id)), [quotes]);
  const missingPendingIds = useMemo(
    () => [...new Set(allLines.filter((l) => l.approval_status === 'Pending').map((l) => l.quote_id))]
      .filter((id) => id && !quoteIdSet.has(id)).sort(),
    [allLines, quoteIdSet]
  );
  const missingOtherIds = useMemo(() => {
    const pend = new Set(missingPendingIds);
    return customLineQuoteIds.filter((id) => !quoteIdSet.has(id) && !pend.has(id)).sort();
  }, [customLineQuoteIds, quoteIdSet, missingPendingIds]);
  // In batches of 25 sent together: one request with ~200 ids took about 20s locally.
  const fetchQuotesById = async (ids) => {
    const batches = [];
    for (let i = 0; i < ids.length; i += 25) batches.push(ids.slice(i, i + 25));
    const parts = await Promise.all(batches.map(async (batch) => {
      const p = await base44.entities.Quote.filter({ id: { $in: batch } }, { limit: 50, fields: APPROVAL_QUOTE_FIELDS });
      return Array.isArray(p) ? p : (p.items || []);
    }));
    return parts.flat();
  };
  // Only once the main list has loaded (before, the lookup started over when it arrived),
  // and the previous result is kept while a refresh runs. An error counts as done, so
  // the tab never spins forever (those lines then show without customer details).
  const pendingLookup = useQuery({
    queryKey: ['customLineQuotes', 'pending', missingPendingIds.join(',')],
    queryFn: () => fetchQuotesById(missingPendingIds),
    enabled: quotesLoaded && missingPendingIds.length > 0,
    placeholderData: (prev) => prev,
    retry: 1,
  });
  const otherLookup = useQuery({
    queryKey: ['customLineQuotes', 'other', missingOtherIds.join(',')],
    queryFn: () => fetchQuotesById(missingOtherIds),
    enabled: quotesLoaded && missingOtherIds.length > 0,
    placeholderData: (prev) => prev,
    retry: 1,
  });
  const lookupDone = (ids, q) => ids.length === 0 || q.isSuccess || q.isError;
  const extraQuotes = useMemo(
    () => [...(pendingLookup.data || []), ...(otherLookup.data || [])],
    [pendingLookup.data, otherLookup.data]
  );
  // A line's region is only known once its quote is; until then a manager's
  // region filter waits instead of showing every line. The Waiting view needs only
  // the pending lookup; the other views need both.
  const quotesResolved = quotesLoaded && lookupDone(missingPendingIds, pendingLookup)
    && (filter === 'Pending' || lookupDone(missingOtherIds, otherLookup));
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

  const lineInScope = (line) => {
    if (!scope.filtering) return true;
    if (!quotesResolved) return false;
    return scope.inScope(getQuoteInfo(line.quote_id)?.region);
  };
  const filtered = allLines.filter(line => {
    if (line.approval_status === 'N/A') return false;
    if (!lineInScope(line)) return false;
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

  // Counts follow the region switch, so every count matches the list it labels.
  const pendingLineCount = allLines.filter(l => l.approval_status === 'Pending' && lineInScope(l)).length;
  const pendingQuotesShown = pendingQuotes.filter((q) => scope.inScope(q.region));
  const pendingReopenShown = pendingReactivationRequests.filter((r) => scope.inScope(r.region));

  // Custom lines, one group per quote. Waiting: the quote whose line has waited longest
  // first. History: the newest first.
  const lineGroups = (() => {
    const byQuote = new Map();
    for (const line of filtered) {
      const key = line.quote_id || line.id;
      if (!byQuote.has(key)) byQuote.set(key, { quoteId: line.quote_id || null, lines: [], oldestPending: null, newest: '' });
      const g = byQuote.get(key);
      g.lines.push(line);
      if (line.approval_status === 'Pending' && line.created_date && (!g.oldestPending || line.created_date < g.oldestPending)) g.oldestPending = line.created_date;
      if ((line.created_date || '') > g.newest) g.newest = line.created_date || '';
    }
    const list = [...byQuote.values()];
    if (filter === 'Pending') list.sort((a, b) => String(a.oldestPending || '').localeCompare(String(b.oldestPending || '')));
    else list.sort((a, b) => b.newest.localeCompare(a.newest));
    return list;
  })();
  const waitingTotal = pendingQuotesShown.length + pendingLineCount + pendingReopenShown.length + pendingPOApprovals.length
    + (isSalesManager ? 0 : pendingScopeReviews.length)
    + (isAdmin ? pendingSignoffs.length + pendingCatalogSuggestions.length : 0);

  // Opening the Custom Line Items tab re-reads the queue, so a decision made
  // elsewhere is reflected in the rows and the pending count right away.
  const handleTabChange = (value) => {
    setActiveTab(value);
    setShownGroups(GROUPS_PAGE);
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
      {/* New UI: title, one count, the region switch. The four number cards and the
          "Pending by sales rep" box were removed; each item shows how long it has waited. */}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Approvals</h1>
          <p className="text-sm text-muted-foreground" data-testid="approvals-waiting-total">
            {waitingTotal === 0 ? 'Nothing waiting for a decision' : `${waitingTotal} waiting for a decision`}
          </p>
        </div>
        <ManagerRegionSwitch scope={scope} />
      </div>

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
              key={f.id}
              onClick={() => { setFilter(f.id); setShownGroups(GROUPS_PAGE); }}
              data-testid={`approvals-filter-${f.id.toLowerCase()}`}
              aria-pressed={filter === f.id}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                filter === f.id
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground hover:bg-muted/80'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={handleTabChange} className="mt-2">
        <TabsList className="mb-6">
          <TabsTrigger value="quotes" className="gap-2">
            <ClipboardList className="w-4 h-4" />
            Quotes
            {pendingQuotesShown.length > 0 && (
              <span className="ml-1 bg-primary text-primary-foreground text-xs rounded-full px-1.5 py-0.5 font-bold">
                {pendingQuotesShown.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="lines" className="gap-2">
            <ShieldCheck className="w-4 h-4" />
            Custom lines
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
              Reopen requests
              {pendingReopenShown.length > 0 && (
                <span className="ml-1 bg-amber-500 text-white text-xs rounded-full px-1.5 py-0.5 font-bold">
                  {pendingReopenShown.length}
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
          <QuoteApprovalsTab search={search} filter={filter} inScope={scope.inScope} />
        </TabsContent>

        <TabsContent value="lines">
          {isLoading || !quotesResolved ? (
            <div className="flex justify-center py-20">
              <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
            </div>
          ) : lineGroups.length === 0 ? (
            <Card className="p-12 text-center">
              <ShieldCheck className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
              <p className="text-muted-foreground">{filter === 'Pending' ? 'No custom lines waiting for approval' : 'No custom lines found'}</p>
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

              {/* New UI: one card per quote, its custom lines inside. Approve opens the price
                  and trade dialog for each line, as before; there is no "approve all". */}
              <div className="space-y-3" data-testid="custom-line-groups">
                {lineGroups.slice(0, shownGroups).map(({ quoteId, lines, oldestPending }) => {
                  const qInfo = getQuoteInfo(quoteId);
                  return (
                    <Card key={quoteId || lines[0].id} className="overflow-hidden" data-testid="custom-line-group">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b bg-muted/40 px-4 py-2.5">
                        <span className="text-sm font-semibold text-foreground">{qInfo?.customer_name || 'Customer'}</span>
                        {qInfo?.quote_number && <span className="font-mono text-xs text-muted-foreground">{qInfo.quote_number}</span>}
                        <span className="text-xs text-muted-foreground">{formatPersonName(repDisplay(qInfo, lines[0]))}{qInfo?.region ? ` · ${qInfo.region}` : ''}</span>
                        <span className="ml-auto flex items-center gap-2">
                          {oldestPending && <WaitBadge since={oldestPending} />}
                          {quoteId && (
                            <Button size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs" onClick={() => navigate(`/quote/${quoteId}`)} title="Open the quote">
                              <ExternalLink className="h-3.5 w-3.5" /> Open quote
                            </Button>
                          )}
                        </span>
                      </div>
                      <ul className="divide-y">
                        {lines.map((line) => (
                          <li key={line.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3" data-testid="custom-line" data-status={line.approval_status}>
                            {isAdmin && (
                              <Checkbox className="mt-1" checked={selectedIds.has(line.id)} onCheckedChange={() => toggleSelect(line.id)} />
                            )}
                            <div className="min-w-[200px] flex-1">
                              <div className="text-sm font-medium text-foreground">{line.line_item_name}</div>
                              {line.description && <div className="line-clamp-3 text-xs text-muted-foreground">{line.description}</div>}
                              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                                <ApprovalPill status={line.approval_status} />
                                <span>asked {line.created_date ? format(new Date(line.created_date), 'MMM d') : '—'}</span>
                                {(line.approval_status === 'Approved' || line.approval_status === 'Rejected') && (
                                  <span title={line.approved_by}>· by {resolveName(line.approved_by) || '—'}{line.approved_at ? `, ${format(new Date(line.approved_at), 'MMM d')}` : ''}</span>
                                )}
                                <span className="inline-flex items-center gap-1">
                                  ·
                                  <CommentPopover
                                    comment={line.contractor_notes}
                                    onSave={async (val) => {
                                      await base44.entities.ServiceLineItem.update(line.id, { contractor_notes: val });
                                      queryClient.invalidateQueries({ queryKey: ['customLines'] });
                                    }}
                                  />
                                  {line.contractor_notes && <span className="max-w-[220px] truncate italic">{line.contractor_notes}</span>}
                                </span>
                              </div>
                            </div>
                            <div className="w-24 text-right text-sm font-semibold tabular-nums text-foreground">{formatCurrency(line.unit_price)}</div>
                            <div className="flex w-full flex-wrap justify-end gap-1.5 sm:w-auto">
                              {line.approval_status === 'Pending' && (
                                <>
                                  <Button size="sm" variant="outline" className="h-8 gap-1 text-xs text-emerald-700 border-emerald-300 hover:bg-emerald-50 dark:text-emerald-300 dark:border-emerald-500/40 dark:hover:bg-emerald-500/10" onClick={() => handleApprove(line)}>
                                    <Check className="w-3.5 h-3.5" /> Approve
                                  </Button>
                                  <Button size="sm" variant="outline" className="h-8 gap-1 text-xs text-red-700 border-red-300 hover:bg-red-50 dark:text-red-300 dark:border-red-500/40 dark:hover:bg-red-500/10" onClick={() => handleReject(line)}>
                                    <X className="w-3.5 h-3.5" /> Reject
                                  </Button>
                                </>
                              )}
                              {isAdmin && line.approval_status === 'Approved' && (
                                <Button size="sm" variant="outline" className="h-8 gap-1 text-xs text-amber-700 border-amber-300 hover:bg-amber-50 dark:text-amber-300" title="Return this line item to the pending approval queue" onClick={() => setUnapproveLine(line)}>
                                  <RotateCcw className="w-3.5 h-3.5" /> Unapprove
                                </Button>
                              )}
                              {isAdmin && (
                                <Button size="sm" variant="ghost" className="h-8 w-8 p-0 text-destructive hover:text-destructive hover:bg-destructive/10" title="Delete this line" onClick={() => handleDelete(line)}>
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </Card>
                  );
                })}
              </div>
              {lineGroups.length > shownGroups && (
                <div className="mt-3 text-center">
                  <Button variant="outline" size="sm" onClick={() => setShownGroups((n) => n + GROUPS_PAGE)} data-testid="approvals-show-more">
                    Show {Math.min(GROUPS_PAGE, lineGroups.length - shownGroups)} more of {lineGroups.length - shownGroups} quotes
                  </Button>
                </div>
              )}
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
            <ReactivationRequestsTab search={search} filter={filter} inScope={scope.inScope} />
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