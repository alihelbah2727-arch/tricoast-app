import React, { useState, useMemo, useEffect, Suspense } from 'react';
import { lazyRetry as lazy } from '@/lib/lazyRetry';
import { useQuery, useInfiniteQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, FileText, GitMerge, PenLine, Activity, Hammer, Wand2, MoreVertical, LayoutTemplate, ChevronDown, ChevronRight, Loader2, MinusCircle, Trash2, Archive, ClipboardList } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import LoadTemplateDialog from '@/components/quote/LoadTemplateDialog';
import NewQuoteDialog from '@/components/quote/NewQuoteDialog';
import DrawingPad from '@/components/leads/DrawingPad';
import MergeQuotesDialog from '@/components/MergeQuotesDialog';
import QuoteRow from '@/components/quote/QuoteTableRow';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuCheckboxItem } from '@/components/ui/dropdown-menu';
import QuotesFilterMenu from '@/components/quote/QuotesFilterMenu';
import MyApprovalsPanel from '@/components/quote/MyApprovalsPanel';
import ApprovalQueueList from '@/components/approvals/ApprovalQueueList';
import DataLoadErrorNotice from '@/components/shared/DataLoadErrorNotice';
import { formatCurrency, generateQuoteNumber, getAddOnType } from '@/lib/quoteUtils';
import { buildChildQuotesByParent } from '@/lib/purchasingAddOnLink';
import { evaluateDocumentationStatus, canMarkSoldWithImages, SOLD_REQUIRES_IMAGE_MESSAGE } from '@/lib/attachmentUtils';
import { computeArchivedSet } from '@/lib/jobArchived';
import { fetchCompleteRecords } from '@/lib/kpiFetch';
import { useScopedQuoteReports } from '@/lib/useScopedQuoteReports';
import DeletedArchiveTab from '@/components/quote/DeletedArchiveTab';
import useQuoteEngagement from '@/lib/useQuoteEngagement';
import LifecycleArchiveTab from '@/components/quote/LifecycleArchiveTab';
import { useLanguage } from '@/lib/LanguageContext';
import { toast } from 'sonner';

// Lazy-load the inline preview modal so the standalone /quotes page (which
// never opens it) doesn't pay for it in its bundle.
const QuotePreviewModal = lazy(() => import('@/components/sales/QuotePreviewModal'));

// New UI: quotes are picked by where they stand (what needs doing), not by raw status.
// One row of tabs with counts, for every role that sees more than sold jobs. The exact
// status (New, Pending, Merged, Cancelled...) is still in the Filters panel.
const QUOTE_TABS = [
  { id: 'All', label: 'All quotes', hint: 'Every active quote' },
  { id: 'group:drafts', label: 'To send', statuses: ['New', 'Pending'], hint: 'Written, not sent to the customer yet' },
  { id: 'group:approval', label: 'Waiting for approval', managerLabel: 'To approve', approval: true, hint: 'Sent to a manager for approval and not decided yet' },
  { id: 'group:waiting', label: 'Waiting on customer', statuses: ['Sent'], hint: 'Sent; the customer has not signed yet' },
  { id: 'group:signed', label: 'Signed', statuses: ['Sold', 'Sold Paid in Full'], hint: 'Sold jobs' },
];
const TAB_IDS = QUOTE_TABS.map((g) => g.id);
const QUOTE_STATUSES = ['New', 'Pending', 'Sent', 'Sold', 'Sold Paid in Full', 'Merged', 'Cancelled'];

// One page of quotes per read. The table shows 15 rows, so a page is plenty for
// browse + sort + add-on folding — and a search is filtered server-side ($regex)
// and PAGED, so every matching quote stays reachable through "Load more"
// instead of one huge read that used to be a rate-limit spike. The exact number
// of matches is read as a server-side count, never downloaded.
const QUOTE_PAGE_SIZE = 50;
// The CSV export is an explicit action and may page through the whole match set;
// this bound keeps it finite (20 × 500 records) even with every filter wide open.
const EXPORT_MAX_PAGES = 20;



export default function QuotesDashboard({ hideSearch = false, openInline = false, externalSearch, externalStatus }) {
  const { t, tp, label, formatNumber: formatCount, formatCurrency: formatMoney } = useLanguage();
  const [search, setSearch] = useState(() => {
    try { return sessionStorage.getItem('quotesSearch') || ''; } catch { return ''; }
  });
  useEffect(() => {
    try { sessionStorage.setItem('quotesSearch', search); } catch {}
  }, [search]);
  const [statusFilter, setStatusFilter] = useState('All');
  // When embedded in the Sales dashboard, the global search + quick status
  // filter above the tabs drive this list. Sync them into local state so the
  // server-side filter query and the in-tab filter bar both reflect them.
  useEffect(() => {
    if (externalSearch !== undefined) setSearch(externalSearch);
  }, [externalSearch]);
  useEffect(() => {
    if (externalStatus !== undefined) setStatusFilter(externalStatus);
  }, [externalStatus]);
  const [serverSort, setServerSort] = useState('-created_date');
  const [regionFilter, setRegionFilter] = useState('All');
  const [salesRepFilter, setSalesRepFilter] = useState('All');
  const [siteVisitFilter, setSiteVisitFilter] = useState('All');
  // Merging quotes is hidden for now — flip to true to bring the entry points back.
  const MERGE_QUOTES_ENABLED = false;
  const [mergeDialogOpen, setMergeDialogOpen] = useState(false);
  const [sketchPadOpen, setSketchPadOpen] = useState(false);
  const [showNewQuotePrompt, setShowNewQuotePrompt] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [showInactive, setShowInactive] = useState(false);
  const [showDeleted, setShowDeleted] = useState(false);
  const [showLifecycleArchived, setShowLifecycleArchived] = useState(false);
  const [showLifecycleTrash, setShowLifecycleTrash] = useState(false);
  const [showMyApprovals, setShowMyApprovals] = useState(false);
  const [groupByCustomer, setGroupByCustomer] = useState(false);
  const [expandedCustomers, setExpandedCustomers] = useState({});
  const [contractTypeFilter, setContractTypeFilter] = useState('All');
  const [privateLeadFilter, setPrivateLeadFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [creditBackDialog, setCreditBackDialog] = useState(null); // { newQuoteId, parentServices }
  const [selectedCreditIds, setSelectedCreditIds] = useState(new Set());
  const [selectedQuoteIds, setSelectedQuoteIds] = useState(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [inlinePreviewId, setInlinePreviewId] = useState(null); // quote id for the inline preview modal (Sales Dashboard only)
  // When embedded in the Sales Dashboard, quote rows open a modal instead of
  // navigating to the full editor page.
  const onOpenQuote = openInline ? (qq) => setInlinePreviewId(qq.id) : undefined;
  const [showSeparateAddOns, setShowSeparateAddOns] = useState(() => {
    try { return sessionStorage.getItem('quotes-separate-addons') === '1'; } catch { return false; }
  });
  useEffect(() => { try { sessionStorage.setItem('quotes-separate-addons', showSeparateAddOns ? '1' : '0'); } catch {} }, [showSeparateAddOns]);
  const [expandedParents, setExpandedParents] = useState(() => new Set());
  const toggleParentExpand = (id) => setExpandedParents(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const navigate = useNavigate();

  // Effective charged amount for a material line item — materials store their
  // value across several fields (price_per_unit_sold, total_allowance,
  // unit_price, retail), so consider any positive one when offering credits.
  const materialCreditAmount = (m) => {
    const qty = m.quantity || 1;
    if ((m.price_per_unit_sold || 0) > 0) return m.price_per_unit_sold * qty;
    if ((m.total_allowance || 0) > 0) return m.total_allowance;
    if ((m.unit_price || 0) > 0) return m.unit_price * qty;
    if ((m.retail || 0) > 0) return m.retail * qty;
    return 0;
  };
  const queryClient = useQueryClient();

  // The quotes list is an infinite query, so its cached data is a `{ pages }`
  // object — not the flat array this list used to hold. Patch whichever shape is
  // cached so a status / pin / active change shows on the row immediately instead
  // of waiting for the refetch: a control that looks dead is what makes people
  // click it a second time.
  const patchCachedQuotes = (quoteId, patch) => {
    queryClient.setQueriesData({ queryKey: ['quotes'] }, (old) => {
      const apply = (q) => (q.id === quoteId ? { ...q, ...patch } : q);
      if (Array.isArray(old)) return old.map(apply);
      if (old && Array.isArray(old.pages)) {
        return { ...old, pages: old.pages.map(p => ({ ...p, items: (p.items || []).map(apply) })) };
      }
      return old;
    });
  };

  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const isFinance = user?.role === 'finance' || user?.role === 'contract_admin';
  const isSalesManager = user?.role === 'sales_manager';
  const isEstimator = user?.role === 'scheduling';
  const isSalesRep = user?.role === 'user';
  const isPurchaser = user?.role === 'po_orderer';
  const isConsultant = user?.role === 'consultant';
  const isDataAdmin = user?.role === 'data_admin';
  // QuoteReports for the archive rules are wired in below, once the loaded
  // quotes are known (see loadedQuoteIds / reportMap).

  // Debounce the search term so a finished search starts ONE new page read —
  // not a read per keystroke.
  const [searchDebounced, setSearchDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setSearchDebounced(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  // The user list is read here, above the filter query: the rep filter resolves a
  // rep NAME to an email, so the query builder needs this list already in hand.
  const { data: allUsers = [] } = useQuery({
    queryKey: ['allUsers-dashboard'],
    queryFn: async () => {
      const res = await base44.functions.invoke('listAllUsers', {});
      return res.data?.users || [];
    },
    enabled: !!user && (isAdmin || isSalesManager),
  });

  // The rep picked in the filter bar resolves to one rep identity once, and both
  // the server filter and the on-screen rows use that same identity. Quote records
  // store the rep in two forms (a login email and a display name, which are not
  // always spelled the same), so an email match OR any known name form counts.
  const repFilter = useMemo(() => {
    if (salesRepFilter === 'All') return null;
    const wanted = String(salesRepFilter || '').trim().toLowerCase();
    if (!wanted) return null;
    const repUser = allUsers.find(u =>
      String(u.full_name || '').trim().toLowerCase() === wanted ||
      String(u.email || '').trim().toLowerCase() === wanted
    );
    const email = String(repUser?.email || (wanted.includes('@') ? wanted : '')).trim().toLowerCase();
    const localPart = email ? email.split('@')[0] : '';
    const nameForms = [wanted, localPart, String(repUser?.full_name || '').trim().toLowerCase()].filter(Boolean);
    return { email, nameForms: [...new Set(nameForms)] };
  }, [salesRepFilter, allUsers]);

  // The server-side query for this list, built in one place and shared by the
  // paged list read, the exact match count and the on-demand CSV export, so all
  // three always agree. A search is filtered server-side ($regex), so matching
  // quotes are found across the whole history: the list pages through them (see
  // QUOTE_PAGE_SIZE) rather than downloading a capped pool, and the count gives
  // the complete number of matches without transferring a single record.
  const buildQuoteQuery = (statusKey) => {
    const filterQuery = {};
    if (isSalesRep) filterQuery.sales_rep_email = user?.email;
    if (isPurchaser || isEstimator) filterQuery.status = 'Sold';
    const group = QUOTE_TABS.find((g) => g.id === statusKey && (g.statuses || g.approval));
    if (group?.statuses) filterQuery.status = group.statuses.length === 1 ? group.statuses[0] : { $in: group.statuses };
    else if (group?.approval) filterQuery.approval_status = 'pending_approval';
    else if (statusKey !== 'All' && !isPurchaser && !isEstimator) filterQuery.status = statusKey;
    if (isAdmin && regionFilter !== 'All') filterQuery.region = regionFilter;
    // A sales manager only sees their own regions. The list is rebuilt as plain
    // region names before it is sent: a stored value that is not a plain string
    // would be placed where the database expects a list of values, and that
    // rejects the whole query ("Invalid query") so the list loads nothing.
    if (isSalesManager && regionFilter !== 'All') {
      filterQuery.region = regionFilter;
    } else if (isSalesManager) {
      const managedRegions = (Array.isArray(user?.managed_regions) ? user.managed_regions : [])
        .map((r) => (typeof r === 'string' ? r.trim() : ''))
        .filter(Boolean);
      if (managedRegions.length) filterQuery.region = { $in: managedRegions };
    }
    if ((isAdmin || isSalesManager) && repFilter) {
      if (repFilter.email) {
        filterQuery.sales_rep_email = repFilter.email;
      } else {
        filterQuery.sales_rep_name = salesRepFilter;
      }
    }
    if (siteVisitFilter === 'Booked') filterQuery.site_visit_date = { $exists: true, $ne: null };
    // Only real values go into the list — an undefined entry is dropped on the way
    // out and leaves the database with a list it cannot read.
    else if (siteVisitFilter === 'Not Booked') filterQuery.site_visit_date = { $in: [null] };
    // Cancelled jobs are inactive — surface them only when explicitly filtering for Cancelled
    filterQuery.is_active = (statusKey === 'Cancelled' || showInactive) ? false : true;
    // Soft-deleted (archived) quotes live in the Deleted Archive tab — never in active lists.
    filterQuery.is_deleted = { $ne: true };
    // Auto-archived (60 days unsold) and auto-trashed (6 months unsold) quotes live in
    // their own views — excluded server-side ($nin) before fetching, not filtered out
    // after a full-list read. Existing records without lifecycle_state are treated as
    // active by $nin, so nothing already in the system disappears.
    filterQuery.lifecycle_state = { $nin: ['archived', 'trashed'] };
    // Search server-side with $regex so only matching records are ever fetched.
    // The search box reads the customer's name only (first or last), never other
    // quote fields — a name search stays a name search.
    const escapedSearch = String(searchDebounced || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // The case-insensitive option is only ever sent together with a real pattern:
    // an option on its own is an invalid query the database refuses outright.
    if (escapedSearch) {
      filterQuery.customer_name = { $regex: escapedSearch, $options: 'i' };
    }
    const conditions = [];
    if (contractTypeFilter === 'Regular') conditions.push({ $or: [{ parent_quote_id: { $in: [null, ''] } }, { parent_quote_id: { $exists: false } }] });
    if (contractTypeFilter === 'Add-On') conditions.push({ parent_quote_id: { $exists: true, $nin: [null, ''] } });
    if (contractTypeFilter === 'AFS') conditions.push({ renovation_type: 'AFS Add-on' });
    if (contractTypeFilter === 'Credit') conditions.push({ parent_quote_id: { $exists: true, $nin: [null, ''] }, service_total: { $lt: 0 }, renovation_type: { $ne: 'AFS Add-on' } });
    if (privateLeadFilter !== 'All') conditions.push({ is_private: privateLeadFilter === 'Private' ? true : { $ne: true } });
    if (dateFrom || dateTo) {
      const range = { ...(dateFrom ? { $gte: dateFrom } : {}), ...(dateTo ? { $lte: dateTo } : {}) };
      const createdRange = { ...(dateFrom ? { $gte: dateFrom + 'T00:00:00' } : {}), ...(dateTo ? { $lte: dateTo + 'T23:59:59.999Z' } : {}) };
      conditions.push({ $or: [
        { quote_date: range },
        { $and: [{ $or: [{ quote_date: { $in: [null, ''] } }, { quote_date: { $exists: false } }] }, { created_date: createdRange }] },
      ] });
    }
    if (conditions.length) filterQuery.$and = conditions;
    return filterQuery;
  };
  const quoteFilterQuery = useMemo(() => buildQuoteQuery(statusFilter), [contractTypeFilter, privateLeadFilter, dateFrom, dateTo, user, isSalesRep, isPurchaser, isEstimator, statusFilter, regionFilter, salesRepFilter, repFilter, siteVisitFilter, showInactive, searchDebounced, isAdmin, isSalesManager]);

  const {
    data: quotesPages,
    isLoading,
    isError: quotesError,
    isFetching: quotesFetching,
    refetch: refetchQuotes,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    // `searchDebounced` is in the queryKey: a completed search starts a fresh
    // first page for the new term, so older quotes are searched server-side.
    queryKey: ['quotes', user?.email, quoteFilterQuery, serverSort],
    queryFn: ({ pageParam }) => {
      if (!user) return { items: [], next_cursor: null, has_more: false };
      return base44.entities.Quote.filter(quoteFilterQuery, {
        sort: serverSort,
        limit: QUOTE_PAGE_SIZE,
        ...(pageParam ? { cursor: pageParam } : {}),
      });
    },
    initialPageParam: null,
    getNextPageParam: (lastPage) => (lastPage?.has_more ? lastPage.next_cursor : undefined),
    enabled: !!user,
    refetchOnWindowFocus: false,
    // Changing a filter swaps the query key. Keeping the previous page on
    // screen while the new one loads means a busy or rate-limited minute shows
    // the last good list (with a notice) instead of an empty "No quotes found"
    // screen or a blank panel.
    placeholderData: keepPreviousData,
  });

  const quotes = useMemo(
    () => (quotesPages?.pages || []).flatMap(page => page?.items || []),
    [quotesPages],
  );

  // Reports are read for exactly the quotes on screen, scoped and chunked.
  // A fixed newest-300 slice of the whole table missed the P3-verified reports
  // of older jobs, so those jobs were never marked archived and stayed in the
  // active list. Rules, roles and permissions are unchanged — only the input is.
  const canReadReports = !!user && (isAdmin || isEstimator || isFinance);
  const loadedQuoteIds = useMemo(() => quotes.map((q) => q.id), [quotes]);
  const reports = useScopedQuoteReports(loadedQuoteIds, canReadReports);

  const reportMap = useMemo(() => {
    const map = {};
    reports.forEach(r => { map[r.quote_id] = r; });
    return map;
  }, [reports]);

  // How many quotes match the current filters, as ONE server-side count: the
  // list never downloads the whole match set just to know how big it is.
  const { data: matchCount = null } = useQuery({
    queryKey: ['quotes-match-count', user?.email, quoteFilterQuery],
    queryFn: () => base44.entities.Quote.count(quoteFilterQuery),
    enabled: !!user,
    refetchOnWindowFocus: false,
  });

  // Archived jobs on the quotes table: only quotes archived by hand from the
  // Scheduling Hub (add-ons inherit their parent). A sold job is never
  // auto-archived here — being Sold / paid in full does not remove it from the
  // quotes list, it only changes the status shown.
  const archivedSet = useMemo(
    () => computeArchivedSet(quotes, reports, { includeSold: false }),
    [quotes, reports],
  );

  // Lead number map removed — not worth loading 500 leads just for booking IDs in the table.
  // The quote's lead_id is shown as-is when needed.
  const leadNumberMap = useMemo(() => ({}), []);

  // Customer records exist on this page for one action only — "Export
  // Customers" — so they are read when that action is used, not on every visit:
  // a 500-record read was being paid for on every open of the Quotes list, for a
  // button most visits never press.
  const { refetch: refetchCustomersForExport } = useQuery({
    queryKey: ['customers-export'],
    queryFn: () => base44.entities.Customer.list('-created_date', 500),
    enabled: false,
  });

  // Unfiltered quote list for the merge dialog — must include all active non-merged quotes regardless of current UI filters
  const { data: allMergeableQuotes = [] } = useQuery({
    queryKey: ['quotes-for-merge', user?.email],
    queryFn: () => {
      const q = { is_active: true, is_deleted: { $ne: true }, lifecycle_state: { $nin: ['archived', 'trashed'] } };
      if (isSalesRep) q.sales_rep_email = user.email;
      return base44.entities.Quote.filter(q, '-created_date', 1000);
    },
    enabled: !!user && mergeDialogOpen,
  });

  // Merged-result quotes (the combined quote that carries merged_from_quote_ids).
  // Loaded only when the Merged filter is active so the Type column can show the
  // set of renovation types that were merged together for each source quote.
  const { data: mergedResultQuotes = [] } = useQuery({
    queryKey: ['merged-result-quotes', user?.email],
    queryFn: () => base44.entities.Quote.filter({ merged_from_quote_ids: { $ne: [] }, is_deleted: { $ne: true }, lifecycle_state: { $nin: ['archived', 'trashed'] } }, '-created_date', 1000),
    enabled: !!user && statusFilter === 'Merged',
  });

  // sourceQuoteId → array of renovation types that were merged together (siblings + self)
  const mergedTypesMap = useMemo(() => {
    const map = {};
    // reno type for each currently-loaded Merged source quote
    const sourceTypeMap = {};
    quotes.forEach(q => { if (q.status === 'Merged') sourceTypeMap[q.id] = q.renovation_type; });
    mergedResultQuotes.forEach(rq => {
      const ids = rq.merged_from_quote_ids || [];
      if (!ids.length) return;
      const types = new Set();
      ids.forEach(id => {
        const t = sourceTypeMap[id] || quotes.find(q => q.id === id)?.renovation_type;
        if (t) types.add(t);
      });
      ids.forEach(id => { if (types.size > 0) map[id] = Array.from(types); });
    });
    return map;
  }, [mergedResultQuotes, quotes]);

  // A quote cannot be saved without a customer name, and legacy/imported quotes
  // can carry a blank one. Copying that blank value made Duplicate and Add-on
  // fail with a raw "customer_name: Field required" error, so check it up front
  // and tell the rep what to fix instead.
  const customerNameForCopy = (quote) => {
    const name = (quote?.customer_name || '').trim();
    if (!name) {
      throw new Error('This quote has no customer name yet. Open the quote, add the customer name, then try again.');
    }
    return name;
  };

  const duplicateMutation = useMutation({
    mutationFn: async (quote) => {
      const customer_name = customerNameForCopy(quote);
      const { id, created_date, updated_date, created_by_id,
        rep_signature, rep_signature_date,
        customer_signature, customer_signature_date, customer_printed_name,
        signed_contract_url, signed_contract_uploaded_by, signed_contract_uploaded_date,
        approval_status, approval_notes, approved_by, approval_requested_at,
        scheduling_notified, scheduling_ready, scheduling_ready_checked_at, scheduling_ready_missing,
        trade_start_dates, materials_completion_notified,
        merged_from_quote_ids,
        ...rest } = quote;
      const newQuote = await base44.entities.Quote.create({
        ...rest,
        customer_name,
        quote_number: generateQuoteNumber(),
        status: 'New',
        quote_date: new Date().toISOString().split('T')[0],
        approval_status: 'not_required',
        // A duplicate is a standalone quote — it must not inherit the merge or
        // add-on linkage of the record it was copied from.
        merged_from_quote_ids: [],
        parent_quote_id: '',
      });
      // Read every line (paged, never silently capped) and copy them in parallel so
      // a big quote duplicates complete and quickly — the old one-at-a-time loop
      // could stop halfway and leave a duplicate with only part of the scope.
      const services = await fetchCompleteRecords('ServiceLineItem', { quote_id: id });
      await Promise.all(services.map((s) => {
        const { id: sid, created_date: scd, updated_date: sud, created_by: scb, ...sRest } = s;
        return base44.entities.ServiceLineItem.create({ ...sRest, quote_id: newQuote.id });
      }));
      // Copy every material line item, resetting PO/fulfillment state so the
      // duplicate is a fresh quote rather than a snapshot of the original's
      // purchasing. Written one record at a time: a bulk write returns before the
      // new rows are readable by quote_id, which left the copied materials
      // invisible to the duplicate's own materials list.
      const materials = await fetchCompleteRecords('MaterialLineItem', { quote_id: id });
      await Promise.all(materials.map((m) => {
        const {
          id: mid, created_date: mcd, updated_date: mud, created_by: mcb,
          material_order_id, po_sent_date, po_sent_to,
          online_order_status, online_order_date, eta, eta_change_reason,
          received_on_site, rough_material_list_id, needs_review, review_reason,
          ...mRest
        } = m;
        return base44.entities.MaterialLineItem.create({
          ...mRest,
          quote_id: newQuote.id,
          online_order_status: 'N/A',
          received_on_site: false,
        });
      }));
      const attachments = await fetchCompleteRecords('QuoteAttachment', { quote_id: id });
      await Promise.all(attachments.map((a) => {
        const { id: aid, created_date: acd, updated_date: aud, created_by_id: acbi, ...aRest } = a;
        return base44.entities.QuoteAttachment.create({ ...aRest, quote_id: newQuote.id });
      }));
      return newQuote;
    },
    onSuccess: (newQuote) => {
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      // Open the duplicate itself so the rep keeps working on the new record
      // instead of the original quote it was copied from.
      if (newQuote?.id) navigate(`/quote/${newQuote.id}`);
    },
    onError: (err) => toast.error(err?.message || 'The quote could not be duplicated completely.'),
  });

  const addOnMutation = useMutation({
    mutationFn: async (quote) => {
      const customer_name = customerNameForCopy(quote);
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
        customer_name,
        quote_number: generateQuoteNumber(),
        parent_quote_id: id,
        status: 'Pending',
        quote_date: new Date().toISOString().split('T')[0],
        approval_status: 'not_required',
        merged_from_quote_ids: [],
        service_total: 0, material_total: 0, management_fee: 0, subtotal: 0, total: 0, monthly_loan_estimate: 0, commission_amount: 0,
      });
      const services = await fetchCompleteRecords('ServiceLineItem', { quote_id: id });
      await Promise.all(services.map((s) => {
        const { id: sid, created_date: scd, updated_date: sud, created_by: scb, ...sRest } = s;
        return base44.entities.ServiceLineItem.create({ ...sRest, quote_id: newQuote.id });
      }));
      const materials = await fetchCompleteRecords('MaterialLineItem', { quote_id: id });
      await Promise.all(materials.map((m) => {
        const { id: mid, created_date: mcd, updated_date: mud, created_by: mcb, ...mRest } = m;
        return base44.entities.MaterialLineItem.create({ ...mRest, quote_id: newQuote.id });
      }));
      // Return parent services + materials so we can show the credit dialog
      return { newQuote, parentServices: services, parentMaterials: materials };
    },
    onSuccess: ({ newQuote, parentServices, parentMaterials }) => {
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      const billableServices = parentServices.filter(s => s.line_item_name && !s.is_optional && (s.unit_price || 0) > 0);
      const billableMaterials = (parentMaterials || []).filter(m => m.material && materialCreditAmount(m) > 0);
      if (billableServices.length > 0 || billableMaterials.length > 0) {
        setSelectedCreditIds(new Set());
        setCreditBackDialog({ newQuoteId: newQuote.id, parentServices: billableServices, parentMaterials: billableMaterials });
      } else {
        navigate(`/quote/${newQuote.id}`);
      }
    },
    onError: (err) => toast.error(err?.message || 'The add-on quote could not be created.'),
  });

  const deleteMutation = useMutation({
    mutationFn: (quoteId) => base44.functions.invoke('archiveQuote', { quote_id: quoteId }),
    onSuccess: (res) => {
      const count = res?.data?.archived ?? 1;
      toast.success(`Quote moved to the Deleted Archive${count > 1 ? ` (${count} quotes)` : ''}`);
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      queryClient.invalidateQueries({ queryKey: ['deleted-quotes'] });
    },
    onError: (e) => toast.error(e?.response?.data?.error || e?.message || 'Could not delete quote'),
  });

  const bulkDeleteMutation = useMutation({
    mutationFn: (ids) => base44.functions.invoke('archiveQuote', { quote_ids: ids }),
    onSuccess: (res, ids) => {
      const count = res?.data?.archived ?? ids.length;
      toast.success(`${ids.length} quote${ids.length !== 1 ? 's' : ''} moved to the Deleted Archive${count !== ids.length ? ` (${count} total)` : ''}`);
      setSelectedQuoteIds(new Set());
      setBulkDeleteOpen(false);
      queryClient.invalidateQueries({ queryKey: ['quotes'] });
      queryClient.invalidateQueries({ queryKey: ['deleted-quotes'] });
    },
    onError: (e) => toast.error(e?.response?.data?.error || e?.message || 'Could not delete quotes'),
  });

  const toggleQuoteSelect = (id) => setSelectedQuoteIds(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const clearQuoteSelection = () => setSelectedQuoteIds(new Set());

  const togglePinMutation = useMutation({
    mutationFn: ({ quoteId, pinned }) => base44.entities.Quote.update(quoteId, {
      pinned,
      pinned_at: pinned ? new Date().toISOString() : null,
    }),
    onMutate: async ({ quoteId, pinned }) => {
      await queryClient.cancelQueries({ queryKey: ['quotes'] });
      const previousQuotes = queryClient.getQueriesData({ queryKey: ['quotes'] });
      patchCachedQuotes(quoteId, { pinned, pinned_at: pinned ? new Date().toISOString() : null });
      return { previousQuotes };
    },
    onError: (_err, _vars, context) => {
      if (context?.previousQuotes) {
        context.previousQuotes.forEach(([key, val]) => queryClient.setQueryData(key, val));
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['quotes'] }),
  });

  const updateStatusMutation = useMutation({
    mutationFn: async ({ quoteId, status, currentStatus }) => {
      // Prevent marking Sold without a signed contract
      if (status === 'Sold' || status === 'Sold Paid in Full') {
        const q = quotes.find(x => x.id === quoteId);
        const signed = q && ((q.rep_signature && q.rep_signature_date && q.customer_signature && q.customer_signature_date) || q.signed_contract_url);
        if (!signed) throw new Error('Contract must be signed before marking as Sold');
        const alreadySold = currentStatus === 'Sold' || currentStatus === 'Sold Paid in Full';
        if (!alreadySold && !q?.parent_quote_id) {
          const imgs = await base44.entities.QuoteAttachment.filter({ quote_id: quoteId });
          if (!canMarkSoldWithImages(imgs, q)) throw new Error(SOLD_REQUIRES_IMAGE_MESSAGE);
        }
      }
      const updates = { status };
      const transitioningToSold = (status === 'Sold' || status === 'Sold Paid in Full') && currentStatus !== 'Sold' && currentStatus !== 'Sold Paid in Full';
      if (transitioningToSold) {
        updates.sold_date = new Date().toISOString().split('T')[0];
        const existing = quotes.find(x => x.id === quoteId);
        // Add-on/child quotes (AFS, regular add-ons, credit-back add-ons) skip
        // the documentation-completeness check — they never carry their own
        // drawings/SKUs, so they're never flagged and don't trigger the
        // "Notify on Documentation Flagged" workflow.
        if (!existing?.parent_quote_id) {
          const [atts, mats] = await Promise.all([
            base44.entities.QuoteAttachment.filter({ quote_id: quoteId }),
            base44.entities.MaterialLineItem.filter({ quote_id: quoteId }),
          ]);
          const doc = evaluateDocumentationStatus({ status, attachments: atts, materials: mats, prevNotes: existing?.documentation_notes });
          updates.documentation_status = doc.documentation_status;
          updates.documentation_notes = doc.documentation_notes;
        }
      }
      return base44.entities.Quote.update(quoteId, updates);
    },
    // Optimistically flip the status pill in the list before the server responds
    onMutate: async ({ quoteId, status, currentStatus }) => {
      const soldDate = (status === 'Sold' || status === 'Sold Paid in Full') && currentStatus !== 'Sold' && currentStatus !== 'Sold Paid in Full'
        ? new Date().toISOString().split('T')[0] : undefined;
      const optimistic = { id: quoteId, status, ...(soldDate ? { sold_date: soldDate } : {}) };
      await queryClient.cancelQueries({ queryKey: ['quotes'] });
      const previousQuotes = queryClient.getQueriesData({ queryKey: ['quotes'] });
      patchCachedQuotes(quoteId, optimistic);
      return { previousQuotes };
    },
    onError: (err, _vars, context) => {
      toast.error(err?.message || 'Failed to update status');
      if (context?.previousQuotes) {
        context.previousQuotes.forEach(([key, data]) => queryClient.setQueryData(key, data));
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['quotes'] }),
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

  const filtered = useMemo(() => {
    const searchLower = search.toLowerCase();
    const matches = quotes.filter(q => {
      // Name-only search: the customer's first or last name, nothing else.
      const matchSearch = !search || (q.customer_name || '').toLowerCase().includes(searchLower);
      const matchContractType = contractTypeFilter === 'All' ||
        (contractTypeFilter === 'Regular' && !q.parent_quote_id) ||
        (contractTypeFilter === 'Add-On' && !!q.parent_quote_id) ||
        (contractTypeFilter === 'AFS' && q.renovation_type === 'AFS Add-on') ||
        (contractTypeFilter === 'Credit' && !!q.parent_quote_id && (q.service_total || 0) < 0 && q.renovation_type !== 'AFS Add-on');
      const matchPrivate = privateLeadFilter === 'All' ||
        (privateLeadFilter === 'Private' && q.is_private === true) ||
        (privateLeadFilter === 'Not Private' && !q.is_private);
      const quoteDate = q.quote_date || (q.created_date ? q.created_date.slice(0, 10) : null);
      const matchDateFrom = !dateFrom || (quoteDate && quoteDate >= dateFrom);
      const matchDateTo = !dateTo || (quoteDate && quoteDate <= dateTo);
      const matchArchived = !archivedSet.has(q.id);
      // The selected rep must always be honoured on the rows on screen, so a
      // switch from one rep to another can never leave the previous rep's quotes
      // in view while the filtered page loads.
      const matchRep = !repFilter || (
        (!!repFilter.email && String(q.sales_rep_email || '').trim().toLowerCase() === repFilter.email) ||
        repFilter.nameForms.includes(String(q.sales_rep_name || '').trim().toLowerCase())
      );
      return matchSearch && matchContractType && matchPrivate && matchDateFrom && matchDateTo && matchArchived && matchRep;
    });
    // Preserve the database's order across cursor pages.
    return matches;
  }, [quotes, search, contractTypeFilter, privateLeadFilter, dateFrom, dateTo, archivedSet, repFilter]);

  const groupedByCustomer = useMemo(() => {
    if (!groupByCustomer) return null;
    const map = {};
    filtered.forEach(q => {
      const key = q.customer_name || 'Unknown';
      if (!map[key]) map[key] = [];
      map[key].push(q);
    });
    return Object.entries(map).sort((a, b) => a[0].localeCompare(b[0]));
  }, [filtered, groupByCustomer]);

  // Add-on folding (flat view only). Add-on/AFS quotes nest under their parent
  // job; a "Show add-ons separately" toggle restores the flat list.
  const folded = !showSeparateAddOns && !groupByCustomer;
  const childQuotesByParent = useMemo(() => folded ? buildChildQuotesByParent(filtered) : {}, [filtered, folded]);
  const flatList = useMemo(() => {
    if (!folded) return filtered;
    const parentIds = new Set(filtered.filter(q => !getAddOnType(q)).map(q => q.id));
    // Top-level = parents + orphan add-ons whose parent isn't in the filtered set
    // (e.g. a search matched the add-on but not its parent) so nothing is hidden.
    const topLevel = filtered.filter(q => !getAddOnType(q) || !parentIds.has(q.parent_quote_id));
    return topLevel;
  }, [filtered, folded, childQuotesByParent]);

  // Customer engagement for the rows on screen — one read for the whole page,
  // shown as a compact badge on each quote row.
  const engagementIds = useMemo(() => flatList.map(q => q.id), [flatList]);
  const engagementMap = useQuoteEngagement(engagementIds);
  // New UI: ONE "Show more" for the list. It used to be two controls: "Load more" read the
  // next 50 quotes from the server, but the table kept showing only the first 15 rows until
  // "Show all loaded" was also pressed, so loading looked like it did nothing. Now each press
  // shows 25 more rows and reads the next page from the server when the rows run out.
  const ROWS_STEP = 25;
  const [rowsShown, setRowsShown] = useState(ROWS_STEP);
  useEffect(() => { setRowsShown(ROWS_STEP); }, [quoteFilterQuery, serverSort]);
  useEffect(() => {
    if (rowsShown > flatList.length && hasNextPage && !isFetchingNextPage) fetchNextPage();
  }, [rowsShown, flatList.length, hasNextPage, isFetchingNextPage, fetchNextPage]);
  const moreRowsToShow = flatList.length > rowsShown || hasNextPage;

  // New UI: the approval tab is a list of cards (why each quote waits, what to check), oldest first.
  const onApprovalTab = statusFilter === 'group:approval';
  const approvalQueue = useMemo(() => (onApprovalTab
    ? filtered.filter((q) => q.approval_status === 'pending_approval')
      .sort((a, b) => String(a.approval_requested_at || '').localeCompare(String(b.approval_requested_at || '')))
    : []), [onApprovalTab, filtered]);

  // New UI: how many quotes each tab holds, with the other filters applied: one server
  // count per tab, never a download of the quotes themselves.
  const showTabs = !hideSearch && !isPurchaser && !isEstimator;
  const tabQueries = useMemo(() => QUOTE_TABS.map((g) => [g.id, buildQuoteQuery(g.id)]), [quoteFilterQuery]);
  const { data: groupCounts = null } = useQuery({
    queryKey: ['quote-tab-counts', user?.email, tabQueries],
    queryFn: async () => {
      const out = {};
      await Promise.all(tabQueries.map(async ([id, q]) => { try { out[id] = await base44.entities.Quote.count(q); } catch { /* a count that fails just shows no number */ } }));
      return out;
    },
    enabled: !!user && showTabs,
    staleTime: 60000,
    refetchOnWindowFocus: false,
  });

  const allQuotesSelected = filtered.length > 0 && filtered.every(q => selectedQuoteIds.has(q.id));
  // Declared below `filtered` on purpose: it reads the filtered list, so defining
  // it further up would reference a binding that is still uninitialized during
  // render (it only ever runs from a click, but the ordering was a trap).
  const selectAllQuotes = () => setSelectedQuoteIds(new Set(filtered.map(q => q.id)));

  const toggleCustomer = (name) => setExpandedCustomers(prev => ({ ...prev, [name]: !prev[name] }));

  const exportCSV = (rows, headers, filename) => {
    const escape = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [headers.map(escape).join(','), ...rows.map(r => headers.map(h => escape(r[h])).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  };

  // The export is an explicit action, so it may page through the WHOLE matching
  // set: the list never downloads it just to render, and the CSV never silently
  // stops at whatever happened to be loaded on screen.
  const exportQuotes = async () => {
    const headers = ['Quote #', 'Customer', 'Sales Rep', 'Region', 'Renovation Type', 'Status', 'Total', 'Quote Date'];
    const all = [];
    let cursor = null;
    for (let page = 0; page < EXPORT_MAX_PAGES; page += 1) {
      const res = await base44.entities.Quote.filter(quoteFilterQuery, {
        sort: '-created_date',
        limit: 500,
        ...(cursor ? { cursor } : {}),
      });
      all.push(...(res?.items || []));
      if (!res?.has_more || !res?.next_cursor) break;
      cursor = res.next_cursor;
    }
    exportCSV(all.map(q => ({ 'Quote #': q.quote_number, 'Customer': q.customer_name, 'Sales Rep': q.sales_rep_name, 'Region': q.region, 'Renovation Type': q.renovation_type, 'Status': q.status, 'Total': q.total ?? 0, 'Quote Date': q.quote_date })), headers, `quotes-${new Date().toISOString().split('T')[0]}.csv`);
    toast.success(`${all.length} quote${all.length === 1 ? '' : 's'} exported`);
  };

  const exportCustomers = async () => {
    const headers = ['Name', 'Email', 'Phone', 'Address', 'Region', 'Assigned Rep'];
    const res = await refetchCustomersForExport();
    const rows = res?.data || [];
    exportCSV(rows.map(c => ({ 'Name': c.name, 'Email': c.email, 'Phone': c.phone, 'Address': c.address, 'Region': c.region, 'Assigned Rep': c.assigned_to_name })), headers, `customers-${new Date().toISOString().split('T')[0]}.csv`);
    toast.success(`${rows.length} customer${rows.length === 1 ? '' : 's'} exported`);
  };

  // New UI (owner, 2026-12-14): Inactive, Auto-Archived, Trash and Deleted Archive are one
  // "Closed & archived" view, with a row to pick which list. Each role keeps the lists it had.
  const closedKinds = [
    !isDataAdmin && !isSalesRep && !isConsultant && { id: 'inactive', label: t('quotes.inactiveQuotes') },
    (isAdmin || isSalesManager || isConsultant || isSalesRep) && { id: 'archived', label: t('quotes.autoArchived') },
    (isAdmin || isSalesManager) && { id: 'trash', label: t('quotes.trash') },
    isAdmin && { id: 'deleted', label: t('quotes.deletedArchive') },
  ].filter(Boolean);
  const closedView = showInactive ? 'inactive' : showLifecycleArchived ? 'archived' : showLifecycleTrash ? 'trash' : showDeleted ? 'deleted' : null;
  const openClosed = (kind) => {
    setShowInactive(kind === 'inactive');
    setShowLifecycleArchived(kind === 'archived');
    setShowLifecycleTrash(kind === 'trash');
    setShowDeleted(kind === 'deleted');
    if (kind) setShowMyApprovals(false);
  };

  const showMainView = !showDeleted && !showLifecycleArchived && !showLifecycleTrash;

  return (
    <div>
      {/* Header: title and count on the left, the main actions on the right. Everything
          used less often is in the ⋮ menu. */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-bold text-foreground">{t('quotes.title')}</h1>
          <p className="text-sm text-muted-foreground" data-testid="quotes-count">
            {/* How many quotes this view actually matches, read as ONE server-side
                count — never the number of rows loaded so far, which a paged list
                makes look like a total. */}
            {showMyApprovals ? 'Your items sent for approval.' : (
            <>
            {typeof matchCount === 'number'
              ? `${formatCount(matchCount)} ${showInactive ? t('quotes.inactiveQuotes') : t('quotes.activeQuotes')}`
              : `${formatCount(flatList.length)} ${showInactive ? t('quotes.inactiveQuotes') : t('quotes.activeQuotes')} — ${t('quotes.loadedSoFar', { n: formatCount(flatList.length) })}`}
            {typeof matchCount === 'number' && hasNextPage ? ` · ${t('quotes.loadedSoFar', { n: formatCount(flatList.length) })}` : ''}
            </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!isPurchaser && !isDataAdmin && (
            <Button data-tour="create-quote-btn" onClick={() => setShowNewQuotePrompt(true)} className="gap-2 shadow-lg shadow-primary/20">
              <Plus className="w-4 h-4" /> {t('quotes.newQuote')}
            </Button>
          )}
          {/* New UI: managers and admins approve on the Approvals page; My Approvals is the
              consultant's own list of what they sent for approval. */}
          {(isAdmin || isSalesManager) && (
            <Button variant="outline" data-testid="open-approvals" onClick={() => navigate('/approvals')} className="gap-2">
              <ClipboardList className="w-4 h-4" /> {t('quotes.approvalsPage')}
            </Button>
          )}
          {(isConsultant || isSalesRep) && !isAdmin && !isSalesManager && (
            <Button
              variant="outline"
              data-testid="my-approvals-btn"
              onClick={() => { setShowMyApprovals(v => !v); openClosed(null); }}
              className={`gap-2 ${showMyApprovals ? 'border-primary text-primary bg-primary/5' : ''}`}
            >
              <ClipboardList className="w-4 h-4" /> {showMyApprovals ? t('quotes.title') : t('quotes.myApprovals')}
            </Button>
          )}

          {/* ⋮ More: views, tools and exports */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon" className="w-9 h-9" data-testid="quotes-more-menu" aria-label="More">
                <MoreVertical className="w-4 h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              {closedKinds.length > 0 && (
                <>
                  <DropdownMenuLabel className="text-xs text-muted-foreground">{t('quotes.closedArchived')}</DropdownMenuLabel>
                  {closedKinds.map((k) => (
                    <DropdownMenuItem key={k.id} data-testid={`menu-closed-${k.id}`} onClick={() => openClosed(k.id)}>
                      <Archive className="w-4 h-4 mr-2" /> {k.label}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuLabel className="text-xs text-muted-foreground">View</DropdownMenuLabel>
              <DropdownMenuCheckboxItem checked={groupByCustomer} onCheckedChange={(v) => setGroupByCustomer(!!v)} data-testid="menu-group-customer">
                {t('quotes.groupByCustomer')}
              </DropdownMenuCheckboxItem>
              {!groupByCustomer && (
                <DropdownMenuCheckboxItem checked={showSeparateAddOns} onCheckedChange={(v) => setShowSeparateAddOns(!!v)} data-testid="menu-separate-addons">
                  {t('quotes.showAddOnsSeparately')}
                </DropdownMenuCheckboxItem>
              )}
              <DropdownMenuSeparator />
              {(isAdmin || isSalesManager || isConsultant || isSalesRep) && (
                <DropdownMenuItem onClick={() => setSketchPadOpen(true)}>
                  <PenLine className="w-4 h-4 mr-2" /> {t('quotes.designSketch')}
                </DropdownMenuItem>
              )}
              {MERGE_QUOTES_ENABLED && !isDataAdmin && (
                <DropdownMenuItem onClick={() => setMergeDialogOpen(true)}>
                  <GitMerge className="w-4 h-4 mr-2" /> {t('quotes.mergeQuotes')}
                </DropdownMenuItem>
              )}
              {(isAdmin || isEstimator || isFinance) && (
                <>
                  <DropdownMenuItem onClick={exportQuotes}><FileText className="w-4 h-4 mr-2" /> {t('quotes.exportQuotes')}</DropdownMenuItem>
                  <DropdownMenuItem onClick={exportCustomers}><FileText className="w-4 h-4 mr-2" /> {t('quotes.exportCustomers')}</DropdownMenuItem>
                  <div className="h-px bg-muted my-1" />
                </>
              )}
              {(isAdmin || isSalesManager || isFinance) && (
                <DropdownMenuItem onClick={() => navigate('/visualizer/photo')}>
                  <Wand2 className="w-4 h-4 mr-2" /> {t('quotes.roomVisualizer')}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => navigate('/quote-engagement')}>
                <Activity className="w-4 h-4 mr-2" /> {t('quotes.quoteEngagement')}
              </DropdownMenuItem>
              {(isAdmin || isPurchaser || isDataAdmin || isFinance) && (
                <DropdownMenuItem onClick={() => navigate('/rough-materials-advisor')}>
                  <Hammer className="w-4 h-4 mr-2" /> {t('quotes.roughMaterialsAdvisor')}
                </DropdownMenuItem>
              )}
              <>
                <div className="h-px bg-muted my-1" />
                <DropdownMenuItem onClick={() => navigate('/template-library')}>
                  <LayoutTemplate className="w-4 h-4 mr-2" /> {t('quotes.templateLibrary')}
                </DropdownMenuItem>
              </>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {showMainView && !showMyApprovals && (
        <>
          {showTabs && !closedView && (
            <div className="mb-3 flex flex-wrap items-center gap-2" role="tablist" aria-label="Which quotes" data-testid="quote-group-switch">
              {QUOTE_TABS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  role="tab"
                  data-testid={`quote-tab-${g.id.replace('group:', '')}`}
                  aria-selected={statusFilter === g.id}
                  title={g.hint}
                  onClick={() => setStatusFilter(g.id)}
                  className={`rounded-full border px-3.5 py-1.5 text-sm font-semibold transition-colors ${statusFilter === g.id ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:bg-muted'}`}
                >
                  {(isAdmin || isSalesManager) && g.managerLabel ? g.managerLabel : g.label}{groupCounts && groupCounts[g.id] !== undefined ? ` (${formatCount(groupCounts[g.id])})` : ''}
                </button>
              ))}
            </div>
          )}
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {!hideSearch && (
              <div className="relative min-w-[220px] flex-1 max-w-xl">
                <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input placeholder={label('Search by customer name...')} value={search} onChange={(e) => setSearch(e.target.value)} className="h-9 pl-8 text-sm" data-testid="quote-search" />
              </div>
            )}
            <QuotesFilterMenu
              filters={{ statusFilter, contractTypeFilter, privateLeadFilter, siteVisitFilter, salesRepFilter, regionFilter, dateFrom, dateTo, serverSort }}
              set={{ statusFilter: setStatusFilter, contractTypeFilter: setContractTypeFilter, privateLeadFilter: setPrivateLeadFilter, siteVisitFilter: setSiteVisitFilter, salesRepFilter: setSalesRepFilter, regionFilter: setRegionFilter, dateFrom: setDateFrom, dateTo: setDateTo, serverSort: setServerSort }}
              tabIds={TAB_IDS}
              allSalesReps={allSalesReps} allRegions={allRegions}
              showRep={isAdmin || isSalesManager} showRegion={isAdmin || isSalesManager}
              hideStatus={hideSearch}
              onClear={() => { if (!hideSearch && !TAB_IDS.includes(statusFilter)) setStatusFilter('All'); setRegionFilter('All'); setSalesRepFilter('All'); setSiteVisitFilter('All'); setContractTypeFilter('All'); setPrivateLeadFilter('All'); setDateFrom(''); setDateTo(''); setServerSort('-created_date'); }}
            />
          </div>
        </>
      )}

      {closedView && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-50 px-3 py-2 dark:bg-amber-950/30" role="tablist" aria-label={t('quotes.closedArchived')} data-testid="closed-bar">
          <Archive className="h-4 w-4 text-amber-700 dark:text-amber-300" />
          <span className="mr-1 text-sm font-medium text-amber-800 dark:text-amber-200">{t('quotes.closedArchived')}:</span>
          {closedKinds.map((k) => (
            <button key={k.id} type="button" role="tab" aria-selected={closedView === k.id} data-testid={`closed-view-${k.id}`} onClick={() => openClosed(k.id)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${closedView === k.id ? 'border-primary bg-primary text-primary-foreground' : 'bg-background text-foreground hover:bg-muted'}`}>
              {k.label}
            </button>
          ))}
          <Button size="sm" variant="outline" className="ml-auto h-8" data-testid="closed-archived-btn" onClick={() => openClosed(null)}>
            {t('quotes.backToActive')}
          </Button>
        </div>
      )}
      {showDeleted ? (
        <DeletedArchiveTab />
      ) : showLifecycleArchived ? (
        <LifecycleArchiveTab state="archived" />
      ) : showLifecycleTrash ? (
        <LifecycleArchiveTab state="trashed" />
      ) : showMyApprovals ? (
        <MyApprovalsPanel user={user} />
      ) : (
        <React.Fragment>


      {/* Bulk selection action bar (admin only) */}
      {isAdmin && selectedQuoteIds.size > 0 && (
        <div className="flex items-center gap-3 mb-3 p-3 rounded-lg border border-destructive/30 bg-destructive/5">
          <Trash2 className="w-4 h-4 text-destructive shrink-0" />
          <span className="text-sm font-medium">{t('quotes.selected', { n: selectedQuoteIds.size })}</span>
          <button onClick={clearQuoteSelection} className="text-xs text-muted-foreground hover:underline">{t('common.clear')}</button>
          <Button variant="destructive" size="sm" className="ml-auto gap-1.5" onClick={() => setBulkDeleteOpen(true)}>
            <Trash2 className="w-3.5 h-3.5" /> {t('quotes.deleteSelected')}
          </Button>
        </div>
      )}

      {/* Table */}
      {quotesError && (
        <DataLoadErrorNotice
          className="mb-3"
          title={t('quotes.refreshFailedTitle')}
          message={t('quotes.refreshFailedMessage')}
          onRetry={() => refetchQuotes()}
          retrying={quotesFetching}
        />
      )}
      {isLoading && quotes.length === 0 ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" /></div>
      ) : filtered.length === 0 && quotesError ? (
        // A read that failed is NOT an empty list. Saying "No quotes found" here
        // told people their quotes were gone when the system was merely busy.
        <Card className="p-12 text-center">
          <FileText className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">
            {t('quotes.loadFailed')}
          </p>
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <FileText className="w-12 h-12 text-muted-foreground/40 mx-auto mb-4" />
          <p className="text-muted-foreground">
            {search ? t('quotes.noneMatching', { search }) : t('quotes.noneFound')}
          </p>
          {!isSalesRep && !isConsultant && search && quotes.some(q => {
            const matchesSearch = (q.customer_name || '').toLowerCase().includes(search.toLowerCase());
            const isInactive = q.is_active === false;
            return matchesSearch && isInactive;
          }) && (
            <p className="text-xs text-muted-foreground mt-2">
              {t('quotes.someInactiveMatch')} <button onClick={() => setShowInactive(true)} className="text-primary hover:underline">{t('quotes.showInactive')}</button>
            </p>
          )}
          {search && isSalesRep && quotes.some(q => {
            const matchesSearch = (q.customer_name || '').toLowerCase().includes(search.toLowerCase());
            return matchesSearch && q.sales_rep_email !== user?.email;
          }) && (
            <p className="text-xs text-muted-foreground mt-2">
              {t('quotes.otherReps', { search })}
            </p>
          )}
          {search && (salesRepFilter !== 'All' || regionFilter !== 'All' || statusFilter !== 'All') && (
            <p className="text-xs text-muted-foreground mt-2">
              {t('quotes.tryClearingFilters')}
            </p>
          )}
        </Card>
      ) : onApprovalTab ? (
        <ApprovalQueueList
          quotes={approvalQueue}
          canApprove={isAdmin || isSalesManager}
          onReview={(q) => navigate(`/quote-preview/${q.id}?approve=true`)}
          onOpen={(q) => (onOpenQuote ? onOpenQuote(q) : navigate(`/quote/${q.id}`))}
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full table-fixed min-w-[800px]">
              <thead>
                <tr className="border-b bg-muted/50">
                  {isAdmin && (
                    <th className="text-left text-xs font-semibold text-muted-foreground px-1 py-3 w-8">
                      <Checkbox
                        checked={allQuotesSelected}
                        onCheckedChange={() => allQuotesSelected ? clearQuoteSelection() : selectAllQuotes()}
                        className="cursor-pointer"
                      />
                    </th>
                  )}
                  <th className="text-left text-xs font-semibold text-muted-foreground px-2 py-3 w-12"></th>
                  {!isPurchaser && !isDataAdmin && <th className="text-left text-xs font-semibold text-muted-foreground px-1 py-3 w-10">{t('quotes.actions')}</th>}
                  <th className="text-left text-xs font-semibold text-muted-foreground px-2 py-3 w-[165px]">{t('quotes.quoteNumber')}</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-2 py-3 w-[150px]">{t('quotes.customer')}</th>
                  {(isAdmin || isSalesManager || isEstimator || isFinance) && <th className="text-left text-xs font-semibold text-muted-foreground px-2 py-3 w-[110px]">{t('quotes.salesRep')}</th>}
                  <th className="text-left text-xs font-semibold text-muted-foreground px-2 py-3 w-[110px]">{t('quotes.notes')}</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-2 py-3 w-[110px]">{t('quotes.comments')}</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-2 py-3 w-[120px]">{t('quotes.type')}</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-2 py-3 w-[130px]">{t('quotes.status')}</th>
                  <th className="text-left text-xs font-semibold text-muted-foreground px-2 py-3 w-[100px]">{t('quotes.payments')}</th>
                  {!isPurchaser && <th className="text-right text-xs font-semibold text-muted-foreground px-2 py-3 w-[90px] sticky right-0 z-20 bg-muted border-l border-border">{t('quotes.total')}</th>}
                </tr>
              </thead>
              <tbody>
                {groupByCustomer && groupedByCustomer ? (
                  groupedByCustomer.map(([customerName, customerQuotes]) => {
                    const isExpanded = expandedCustomers[customerName];
                    const totalValue = customerQuotes.reduce((s, q) => s + (q.total || 0), 0);
                    return (
                      <React.Fragment key={customerName}>
                        {/* Group header row */}
                        <tr className="bg-muted/40 border-b cursor-pointer hover:bg-muted/60 transition-colors" onClick={() => toggleCustomer(customerName)}>
                          <td colSpan={99} className="px-3 py-2.5">
                            <div className="flex items-center gap-3">
                              {isExpanded ? <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />}
                              <span className="text-xs font-semibold">{customerName}</span>
                              <span className="text-xs text-muted-foreground bg-muted px-1.5 py-0.5 rounded-full">{customerQuotes.length} quote{customerQuotes.length !== 1 ? 's' : ''}</span>
                              {customerQuotes[0]?.customer_address && <span className="text-xs text-muted-foreground truncate">{customerQuotes[0].customer_address}</span>}
                              <span className="ml-auto text-xs font-semibold">{formatCurrency(totalValue)}</span>
                            </div>
                          </td>
                        </tr>
                        {/* Child quote rows */}
                        {isExpanded && customerQuotes.map(q => (
                          <QuoteRow key={q.id} q={q} isPurchaser={isPurchaser} isDataAdmin={isDataAdmin} isAdmin={isAdmin} isSalesManager={isSalesManager} isEstimator={isEstimator} isFinance={isFinance} isSalesRep={isSalesRep} navigate={navigate} duplicateMutation={duplicateMutation} addOnMutation={addOnMutation} deleteMutation={deleteMutation} updateStatusMutation={updateStatusMutation} togglePinMutation={togglePinMutation} reportMap={reportMap} indented selectable={isAdmin} selected={selectedQuoteIds.has(q.id)} onToggleSelect={toggleQuoteSelect} mergedTypes={mergedTypesMap[q.id]} engagement={engagementMap[q.id]} onOpenQuote={onOpenQuote} />
                        ))}
                      </React.Fragment>
                    );
                  })
                ) : (
                  flatList.slice(0, rowsShown).map(q => {
                    const isAddOn = !!getAddOnType(q);
                    const children = folded && !isAddOn ? (childQuotesByParent[q.id] || []) : [];
                    const hasChildren = children.length > 0;
                    const isExpanded = expandedParents.has(q.id);
                    return (
                      <React.Fragment key={q.id}>
                        <QuoteRow q={q} isPurchaser={isPurchaser} isDataAdmin={isDataAdmin} isAdmin={isAdmin} isSalesManager={isSalesManager} isEstimator={isEstimator} isFinance={isFinance} isSalesRep={isSalesRep} navigate={navigate} duplicateMutation={duplicateMutation} addOnMutation={addOnMutation} deleteMutation={deleteMutation} updateStatusMutation={updateStatusMutation} togglePinMutation={togglePinMutation} reportMap={reportMap} selectable={isAdmin} selected={selectedQuoteIds.has(q.id)} onToggleSelect={toggleQuoteSelect} mergedTypes={mergedTypesMap[q.id]} engagement={engagementMap[q.id]} addOnCount={hasChildren ? children.length : 0} expanded={isExpanded} onToggleExpand={() => toggleParentExpand(q.id)} onOpenQuote={onOpenQuote} />
                        {hasChildren && isExpanded && children.map(cq => (
                          <QuoteRow key={cq.id} q={cq} isPurchaser={isPurchaser} isDataAdmin={isDataAdmin} isAdmin={isAdmin} isSalesManager={isSalesManager} isEstimator={isEstimator} isFinance={isFinance} isSalesRep={isSalesRep} navigate={navigate} duplicateMutation={duplicateMutation} addOnMutation={addOnMutation} deleteMutation={deleteMutation} updateStatusMutation={updateStatusMutation} togglePinMutation={togglePinMutation} reportMap={reportMap} indented selectable={isAdmin} selected={selectedQuoteIds.has(cq.id)} onToggleSelect={toggleQuoteSelect} mergedTypes={mergedTypesMap[cq.id]} engagement={engagementMap[cq.id]} onOpenQuote={onOpenQuote} />
                        ))}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {/* How many rows are on screen out of the whole match (one server-side count), and one
          button for the next rows. Add-ons folded under their job and archived jobs are not
          rows of their own, so the shown count can stay below the match count. */}
      {groupByCustomer && !onApprovalTab && typeof matchCount === 'number' && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3" data-testid="quotes-list-footer">
          <p className="text-sm text-muted-foreground">{t('quotes.loadedSoFar', { n: formatCount(flatList.length) })} · {formatCount(matchCount)} quotes{!hasNextPage ? ' · all shown' : ''}</p>
          {hasNextPage && (
            <Button variant="outline" size="sm" onClick={() => fetchNextPage()} disabled={isFetchingNextPage} data-testid="quotes-show-more">
              {isFetchingNextPage ? t('common.loadingMore') : t('quotes.loadMore', { loaded: formatCount(flatList.length), total: formatCount(matchCount) })}
            </Button>
          )}
        </div>
      )}
      {!groupByCustomer && !onApprovalTab && flatList.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3" data-testid="quotes-list-footer">
          <p className="text-sm text-muted-foreground">
            Showing <span className="font-semibold text-foreground">{formatCount(Math.min(rowsShown, flatList.length))}</span>
            {typeof matchCount === 'number' ? <> of {formatCount(matchCount)} quotes</> : ' quotes'}
            {!moreRowsToShow ? ' · all shown' : ''}
          </p>
          {moreRowsToShow && (
            <Button variant="outline" size="sm" onClick={() => setRowsShown((n) => n + ROWS_STEP)} disabled={isFetchingNextPage && rowsShown > flatList.length} data-testid="quotes-show-more">
              {isFetchingNextPage && rowsShown > flatList.length ? t('common.loadingMore') : `Show ${ROWS_STEP} more`}
            </Button>
          )}
        </div>
      )}
      </React.Fragment>
      )}

      {/* Bulk Delete Confirmation */}
      <AlertDialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tp('quotes.moveManyTitle', selectedQuoteIds.size)}</AlertDialogTitle>
            <AlertDialogDescription>
              {tp('quotes.moveManyBody', selectedQuoteIds.size)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogCancel disabled={bulkDeleteMutation.isPending}>{t('common.cancel')}</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={bulkDeleteMutation.isPending}
            onClick={() => bulkDeleteMutation.mutate(Array.from(selectedQuoteIds))}
          >
            {bulkDeleteMutation.isPending ? t('quotes.archiving') : t('quotes.moveToArchive')}
          </AlertDialogAction>
        </AlertDialogContent>
      </AlertDialog>

      <MergeQuotesDialog open={mergeDialogOpen} onOpenChange={setMergeDialogOpen} quotes={allMergeableQuotes} />
      <DrawingPad open={sketchPadOpen} onClose={() => setSketchPadOpen(false)} onSave={() => setSketchPadOpen(false)} />
      <NewQuoteDialog open={showNewQuotePrompt} onOpenChange={setShowNewQuotePrompt} />

      {/* Credit Back Dialog — shown after generating an add-on */}
      <Dialog open={!!creditBackDialog} onOpenChange={(open) => { if (!open) { setCreditBackDialog(null); if (creditBackDialog) navigate(`/quote/${creditBackDialog.newQuoteId}`); } }}>
        <DialogContent className="max-w-2xl w-[95vw] flex flex-col max-h-[80vh]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <MinusCircle className="w-4 h-4 text-amber-600" /> {t('quotes.creditBack')}
            </DialogTitle>
          </DialogHeader>
          <div className="flex flex-col flex-1 overflow-hidden py-2 space-y-3">
            <p className="text-sm text-muted-foreground">
              {t('quotes.creditBackBody')}
            </p>
            <div className="border rounded-lg flex-1 overflow-y-auto divide-y">
              {creditBackDialog?.parentServices?.map(s => {
                const key = `s:${s.id}`;
                const checked = selectedCreditIds.has(key);
                return (
                  <label key={key} className="flex items-center gap-3 px-3 py-2.5 hover:bg-muted/40 cursor-pointer w-full overflow-hidden">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={val => {
                        setSelectedCreditIds(prev => { const next = new Set(prev); val ? next.add(key) : next.delete(key); return next; });
                      }}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-medium truncate">{s.line_item_name}</div>
                      {s.description && <div className="text-[10px] text-muted-foreground truncate">{s.description}</div>}
                    </div>
                    <div className="text-xs font-semibold text-right shrink-0 text-red-600 min-w-[70px]">
                      −${(s.unit_price * (s.quantity || 1)).toFixed(2)}
                    </div>
                  </label>
                );
              })}
              {creditBackDialog?.parentMaterials?.map(m => {
                const key = `m:${m.id}`;
                const checked = selectedCreditIds.has(key);
                const amount = materialCreditAmount(m);
                return (
                  <label key={key} className="flex items-center gap-3 px-3 py-2.5 hover:bg-muted/40 cursor-pointer w-full overflow-hidden">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={val => {
                        setSelectedCreditIds(prev => { const next = new Set(prev); val ? next.add(key) : next.delete(key); return next; });
                      }}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-medium truncate flex items-center gap-1.5">
                        {m.material}
                        <span className="text-[9px] uppercase tracking-wide px-1 py-0.5 rounded bg-blue-50 text-blue-600 border border-blue-100">Material</span>
                      </div>
                      {m.description && <div className="text-[10px] text-muted-foreground truncate">{m.description}</div>}
                    </div>
                    <div className="text-xs font-semibold text-right shrink-0 text-red-600 min-w-[70px]">
                      −${Math.abs(amount).toFixed(2)}
                    </div>
                  </label>
                );
              })}
            </div>
            {selectedCreditIds.size > 0 && (
              <p className="text-xs text-muted-foreground">
                {tp('quotes.creditCount', selectedCreditIds.size)}
              </p>
            )}
          </div>
          <DialogFooter className="gap-2">
            <button
              className="text-sm text-muted-foreground hover:text-foreground underline-offset-2 hover:underline"
              onClick={async () => {
                const { newQuoteId } = creditBackDialog;
                // Delete all copied service + material line items so the add-on starts with an empty list
                await Promise.all([
                  base44.entities.ServiceLineItem.deleteMany({ quote_id: newQuoteId }),
                  base44.entities.MaterialLineItem.deleteMany({ quote_id: newQuoteId }),
                ]);
                setCreditBackDialog(null);
                navigate(`/quote/${newQuoteId}`);
              }}
            >
              {t('quotes.skipCredits')}
            </button>
            <button
              disabled={selectedCreditIds.size === 0 || addOnMutation.isPending}
              onClick={async () => {
                const { newQuoteId, parentServices, parentMaterials } = creditBackDialog;
                // Clear all copied line items first
                await Promise.all([
                  base44.entities.ServiceLineItem.deleteMany({ quote_id: newQuoteId }),
                  base44.entities.MaterialLineItem.deleteMany({ quote_id: newQuoteId }),
                ]);
                // Add selected services as negative credits
                const toCreditServices = parentServices.filter(s => selectedCreditIds.has(`s:${s.id}`));
                for (const s of toCreditServices) {
                  const { id: sid, created_date, updated_date, created_by, ...sRest } = s;
                  await base44.entities.ServiceLineItem.create({
                    ...sRest,
                    quote_id: newQuoteId,
                    unit_price: -(s.unit_price || 0),
                    total_price: -(s.unit_price || 0) * (s.quantity || 1),
                    line_item_name: `CREDIT — ${s.line_item_name}`,
                    is_custom: true,
                    approval_status: 'N/A',
                  });
                }
                // Add selected materials as negative credits.
                // The credit value is stored solely in unit_price (negative); all other
                // price fields are zeroed so calculateQuoteTotals treats it as a raw
                // credit (no 55% markup) that reduces the balance — and can drive it negative.
                const toCreditMaterials = (parentMaterials || []).filter(m => selectedCreditIds.has(`m:${m.id}`));
                for (const m of toCreditMaterials) {
                  const { id: mid, created_date, updated_date, created_by, ...mRest } = m;
                  await base44.entities.MaterialLineItem.create({
                    ...mRest,
                    quote_id: newQuoteId,
                    unit_price: -materialCreditAmount(m),
                    material_allowance: 0,
                    retail: 0,
                    total_allowance: 0,
                    price_per_unit_sold: 0,
                    material: `CREDIT — ${m.material}`,
                    is_required: false,
                  });
                }
                setCreditBackDialog(null);
                navigate(`/quote/${newQuoteId}`);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-primary text-primary-foreground text-sm font-medium disabled:opacity-50 hover:bg-primary/90 transition-colors"
            >
              {t('quotes.applyCredits')}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <LoadTemplateDialog
        isOpen={selectedTemplate === 'pick'}
        onClose={() => setSelectedTemplate(null)}
        renovationType=""
        onLoad={(template) => { setSelectedTemplate(null); sessionStorage.setItem('pendingTemplate', JSON.stringify(template)); navigate('/quote/new'); }}
      />

      {/* Inline quote preview modal — only when embedded in the Sales Dashboard */}
      {openInline && inlinePreviewId && (
        <Suspense fallback={null}>
          <QuotePreviewModal quoteId={inlinePreviewId} onClose={() => setInlinePreviewId(null)} />
        </Suspense>
      )}
    </div>
  );
}