import { fetchCompleteRecords } from '@/lib/kpiFetch';
import React, { useState, useEffect, useMemo, useCallback, useRef, Suspense, lazy } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { isRateLimitError } from '@/lib/query-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useLanguage } from '@/lib/LanguageContext';
import useFrenchDomTranslation from '@/lib/i18n/useFrenchDomTranslation';
import { Send, FileSignature, Save, Eye, ArrowLeft, ChevronDown, ChevronRight, Loader2, Wrench, Hammer, FileDown, ClipboardList, Package, Paperclip, EyeOff, History, MessageSquare, Calculator, GitBranch, AlertCircle, CheckCircle2, PenLine, Wand2, BellRing, Upload, FileText, GitMerge, MoreHorizontal, UserCircle, Mail, Lock } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, DropdownMenuLabel } from '@/components/ui/dropdown-menu';
import DrawingPad from '@/components/leads/DrawingPad';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { CancelQuoteDialog } from '@/components/quote/CancelQuoteDialog';
import { useCommentSidebar } from '@/lib/CommentSidebarContext';
import useLateLineItems from '@/hooks/useLateLineItems';
import CalculatorDialog from '@/components/quote/CalculatorDialog';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import CustomerSection from '@/components/quote/CustomerSection';
import ServiceLines from '@/components/quote/ServiceLines';
import MaterialLines from '@/components/quote/MaterialLines';
import { prepareSectionSave, sectionOf } from '@/lib/quoteSections';
import { syncQuoteSections } from '@/lib/quoteSectionSync';
import useQuoteSections from '@/hooks/useQuoteSections';
import { buildTemplateServiceLines, buildTemplateMaterialLines } from '@/lib/quoteTemplateLines';
import CalculationsPanel from '@/components/quote/CalculationsPanel';
import CommissionPanel from '@/components/quote/CommissionPanel';
import ReportingPanel from '@/components/quote/ReportingPanel';
import AttachmentsPanel from '@/components/quote/AttachmentsPanel';
import SalesRepQuoteSummary from '@/components/quote/SalesRepQuoteSummary';
import StatusPill from '@/components/StatusPill';
import { generateQuoteNumber, calculateQuoteTotals, getCommission, getCommissionForQuote, REGION_TAX_RATES, CONSTRUCTION_ORDER, generateQuoteHTML, effectiveRenoType, resolveQuoteTotal, resolveQuoteTax, formatCurrency } from '@/lib/quoteUtils';
import { pickMergedTotals } from '@/lib/mergedQuoteTotals';
import { isCommissionLocked } from '@/lib/commissionPaidStatus';
import { useAuth } from '@/lib/AuthContext';
import { useServiceDescriptionPreferences, serviceKeyFor } from '@/lib/useServiceDescriptionPreferences';
import { useNavigationGuard } from '@/lib/NavigationGuardContext';
import ValidationErrorBanner from '@/components/ValidationErrorBanner';
import { useAutoSave } from '@/lib/useAutoSave';
import { formatDateISO } from '@/lib/dateUtils';
import { exportQuoteCsv } from '@/lib/quoteCsvExport';
import { usableQuoteRecord, shouldRetryEmptyQuote } from '@/lib/quoteLoad';
import { hasDrawingOrPhoto as hasDrawingOrPhotoAttachment, documentationIncompleteReason, canMarkSoldWithImages, SOLD_REQUIRES_IMAGE_MESSAGE } from '@/lib/attachmentUtils';
import QuoteActivityLog from '@/components/quote/QuoteActivityLog';
import QuoteActivityPanel from '@/components/quote/QuoteActivityPanel';
import QuoteComments from '@/components/quote/QuoteComments';
import QuoteVersionHistory from '@/components/quote/QuoteVersionHistory';
import SaveVersionDialog from '@/components/quote/SaveVersionDialog';
import { uploadQuoteVersionSnapshot } from '@/lib/quoteVersionSnapshot';
import RenovationVisualizer from '@/components/quote/RenovationVisualizer';
import SaveTemplateDialog from '@/components/quote/SaveTemplateDialog';
import LoadTemplateDialog from '@/components/quote/LoadTemplateDialog';
import ServiceCatalogDialog from '@/components/quote/ServiceCatalogDialog';
import QuoteStillNeeded from '@/components/quote/QuoteStillNeeded';
import CustomerViewDialog from '@/components/quote/CustomerViewDialog';
import ApprovalsPanel from '@/components/quote/ApprovalsPanel';
import { quoteSendBlock } from '@/lib/quoteSendRules';
import SoldReviewBanner from '@/components/quote/SoldReviewBanner';
import { quoteRequirements } from '@/lib/quoteRequirements';
import QuoteEngagementWidget from '@/components/quote/QuoteEngagementWidget';
import RoughMaterialsTab from '@/components/quote/RoughMaterialsTab';
import MergeQuotesDialog from '@/components/MergeQuotesDialog';
import AfsUpdateFromAddon from '@/components/quote/AfsUpdateFromAddon';
import MaterialAfsSidePanel from '@/components/quote/MaterialAfsSidePanel';
import JobActivityDrawer from '@/components/quote/JobActivityDrawer';
// New UI: "View Lead" opens the lead on top of the quote instead of leaving it.
const LeadDetailDialog = lazy(() => import('@/components/leads/LeadDetailDialog'));
import QuoteLabelEditor from '@/components/quote/QuoteLabelEditor';
import RepAssignPicker from '@/components/quote/RepAssignPicker';
import QuoteDetailsFields from '@/components/quote/QuoteDetailsFields';
import QuoteCatalog from '@/components/quote/catalog/QuoteCatalog';
import RenovationMismatchBanner from '@/components/quote/catalog/RenovationMismatchBanner';
import useRenovationCatalog from '@/hooks/useRenovationCatalog';
import SendMaterialListButton from '@/components/quote/SendMaterialListButton';
import HighMaterialCostBanner from '@/components/quote/HighMaterialCostBanner';
import QuoteEmailChain from '@/components/quote/QuoteEmailChain';
import ContractValueLockPanel from '@/components/quote/ContractValueLockPanel';
import QuoteBuilderTabs from '@/components/quote/QuoteBuilderTabs';
import QuoteBuilderApprovalBanners from '@/components/quote/QuoteBuilderApprovalBanners';
import QuoteBuilderLinkedJobs from '@/components/quote/QuoteBuilderLinkedJobs';


import { DEFAULT_RENO_TYPES, STATUSES, VALID_STATUSES, CANADIAN_REGIONS, PAYMENT_MILESTONE_FIELDS, GENERAL_PERMIT_ITEM_TOP } from '@/lib/quoteBuilderConstants';
import { buildLinePayloads, applySavedLineIds } from '@/lib/quoteSaveLines';
import { useApprovalDecisionSync } from '@/lib/approvalSync';

export default function QuoteBuilder({ id: idProp, afs: afsProp, addonId: addonIdProp, embedded, onExit }) {
  const params = useParams();
  const id = idProp ?? params.id;
  return <QuoteBuilderScreen key={id} id={id} afsProp={afsProp} addonIdProp={addonIdProp} embedded={embedded} onExit={onExit} />;
}

function QuoteBuilderScreen({ id, afsProp, addonIdProp, embedded, onExit }) {
  const isNew = id === 'new';
  const navigateReal = useNavigate();
  const exitNav = useCallback((path) => { onExit?.(path); }, [onExit]);
  const navigate = embedded ? exitNav : navigateReal;
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { preferences: descriptionPreferences, refresh: refreshDescriptionPreferences } = useServiceDescriptionPreferences();
  const isAdmin = user?.role === 'admin' || user?.role === 'finance' || user?.role === 'contract_admin';
  const isEstimator = user?.role === 'scheduling';
  const isSalesRep = user?.role === 'user';
  const isPOOrderer = user?.role === 'po_orderer';
  const isConsultant = user?.role === 'consultant';
  // Reassigning sales rep is restricted to admins & sales managers only
  const canEditRep = user?.role === 'admin' || user?.role === 'sales_manager';
  const queryClient = useQueryClient();

  const { t, label } = useLanguage();
  // French coverage for the builder's own markup while the region is Quebec.
  useFrenchDomTranslation();
  const [quote, setQuote_raw] = useState({
    quote_number: generateQuoteNumber(),
    customer_id: '', customer_name: '', customer_email: '', customer_phone: '', customer_address: '',
    store_number: '', store_name: '', district: '',
    renovation_type: '', sales_rep_name: '', sales_rep_email: '',
    quote_date: formatDateISO(new Date()),
    status: 'New', notes: '', optional_line_items: '',
    management_fee_enabled: false, materials_markup_pct: 0, tax_rate: 13,
  });
  const [serviceItems, setServiceItems_raw] = useState([]);
  const [materialItems, setMaterialItems_raw] = useState([]);
  const setServiceItems = useCallback((updater) => {
    setServiceItems_raw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      return next;
    });
    setHasUnsavedChanges(true); hasEditsRef.current = true;
  }, []);
  const setMaterialItems = useCallback((updater) => {
    setMaterialItems_raw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      return next;
    });
    setHasUnsavedChanges(true); hasEditsRef.current = true;
  }, []);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [servicesOpen, setServicesOpen] = useState(true);
  const [materialsOpen, setMaterialsOpen] = useState(true);
  const [reportingOpen, setReportingOpen] = useState(false);
  const [activeSection, setActiveSection] = useState('details');

  const scrollToSection = (sectionId) => {
    setActiveSection(sectionId);
    const el = document.getElementById(`section-${sectionId}`);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    // Expand relevant collapsibles
    if (sectionId === 'details') setDetailsOpen(true);
    if (sectionId === 'services') setServicesOpen(true);
    if (sectionId === 'materials') setMaterialsOpen(true);
    if (sectionId === 'reporting') setReportingOpen(true);
    // approvals, attachments, notes have no collapsible to open
    // Mark customer-reply notifications as read when the Communication tab is opened
    if (sectionId === 'communication') markRepliesSeen();
  };
  // Clears the "new customer replies" count. Called by the old Communication tab and by the new
  // UI's More → Emails, which replaced that tab.
  const markRepliesSeen = () => {
    const now = new Date().toISOString();
    try { localStorage.setItem(lastSeenKey, now); } catch {}
    setLastSeenRepliesAt(now);
    if (unreadReplies.length > 0) {
      Promise.all(unreadReplies.map(n => base44.entities.Notification.update(n.id, { read: true }).catch(() => {})))
        .then(() => refetchUnreadReplies());
    }
  };
  const [saving, setSaving] = useState(false);
  const [hideprices, setHideprices] = useState(false);
  const [customerViewOpen, setCustomerViewOpen] = useState(false); // the pop-up shown when Customer view is turned on
  const [validationErrors, setValidationErrors] = useState([]);
  const [missingFields, setMissingFields] = useState(() => new Set());
  const [needOpen, setNeedOpen] = useState(0); // set when Save is pressed with something missing

  const { openComments } = useCommentSidebar();
  const { registerGuard } = useNavigationGuard() || {};
  const [calcOpen, setCalcOpen] = useState(false);
  const [drawingPadOpen, setDrawingPadOpen] = useState(false);

  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  // hasEditsRef tracks any edits made this session. It persists across the
  // silent auto-save (which already persisted the draft) so the Back button
  // still prompts to confirm before leaving; it's only cleared by an explicit
  // manual Save or a fresh load/restore.
  const hasEditsRef = useRef(false);
  // Synchronous mutex shared by manual save and auto-save. `saving` (state) updates
  // async, so two save triggers firing in the same tick both read false and both
  // reach the backend — duplicating every line. This ref is checked + set in the
  // same synchronous stretch, closing that race.
  const savingLockRef = useRef(false);
  // Line items this editor has actually loaded (or created). A save may only delete
  // rows in this set: rows written after the editor opened — e.g. the merge pipeline
  // still copying line items onto a freshly merged quote — were never on screen, so
  // wiping them would silently destroy them.
  const loadedLineIds = useRef({ services: new Set(), materials: new Set() });
  // isDirty gates the leave/Back prompts. Keyed on hasUnsavedChanges (cleared by
  // every successful save, including auto-save) so navigating away after an
  // auto-save no longer pops the "save before leaving?" dialog. If auto-save
  // fails, hasUnsavedChanges stays true and the guard still fires.
  const isDirty = () => hasUnsavedChanges;
  const [showLeaveDialog, setShowLeaveDialog] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState(null);

  // Register unsaved-changes guard with the Layout nav system
  useEffect(() => {
    if (embedded || !registerGuard) return;
    const unregister = registerGuard((path) => {
      if (isDirty()) {
        setPendingNavigation(path);
        setShowLeaveDialog(true);
        return false;
      }
      return true;
    });
    return unregister;
  }, [registerGuard, hasUnsavedChanges, embedded]);
  const [savingVersion, setSavingVersion] = useState(false);
  const [versionLabel, setVersionLabel] = useState('');
  const [showVersionLabelDialog, setShowVersionLabelDialog] = useState(false);
  const [toolOpen, setToolOpen] = useState(null); // 'emails' | 'versions' | 'history': opened from the More menu
  const [showSaveTemplateDialog, setShowSaveTemplateDialog] = useState(false);
  const [showLoadTemplateDialog, setShowLoadTemplateDialog] = useState(false);
  const [showServiceCatalog, setShowServiceCatalog] = useState(false);
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [showStrataDialogTop, setShowStrataDialogTop] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [viewLead, setViewLead] = useState(null);
  const [leadOpening, setLeadOpening] = useState(false);
  const leadOpenedAtRef = useRef(null);
  const [showMergeDialog, setShowMergeDialog] = useState(false);
  // Auto-open the AFS configurator when arriving via the "Edit AFS Add-on"
  // action on an add-on's preview (?afs=1&addonId=<id>), which points back at
  // the parent quote so the configurator opens in update mode for that add-on.
  const [materialAfsOpen, setMaterialAfsOpen] = useState(() => afsProp === true || searchParams.get('afs') === '1');
  const afsAddonId = addonIdProp !== undefined ? addonIdProp : (searchParams.get('addonId') || undefined);
  const [showCatalogPanel, setShowCatalogPanel] = useState(false);
  const [showPreviewSaveDialog, setShowPreviewSaveDialog] = useState(false);
  const [previewTarget, setPreviewTarget] = useState(''); // where the save prompt continues to (Send menu)

  const handleTopCondoToggle = (v) => {
    if (v) {
      setQuote(p => ({ ...p, condo_charge_enabled: true }));
      if (quote.region === 'British Columbia') {
        setShowStrataDialogTop(true);
      }
    } else {
      setQuote(p => ({ ...p, condo_charge_enabled: false, permit_enabled: false, permit_amount: 0 }));
      setServiceItems(prev => prev.filter(s => !s._is_strata_permit));
    }
  };

  // Stable temp key for new quotes so uploads show before save
  const [tempKey] = useState(() => isNew ? `tmp-${Date.now()}` : null);

  const setQuote = useCallback((v) => { setQuote_raw(v); setHasUnsavedChanges(true); hasEditsRef.current = true; }, []);
  const [report, setReport_raw] = useState({
    lead_id: '', labour_cost: 0, plumbing_cost: 0, electrical_cost: 0, hvac_cost: 0,
    payment_1_amount: 0, payment_1_date: '', payment_2_amount: 0, payment_2_date: '',
    payment_3_amount: 0, payment_3_date: '', site_visit_date: '',
    site_visit_time_window: '', site_visit_start_time: '', site_visit_end_time: '',
    comments: '',
  });
  const setReport = useCallback((v) => { setReport_raw(v); setHasUnsavedChanges(true); hasEditsRef.current = true; }, []);

  // A recorded commission payout freezes the payable commission (finance-owned).
  const commissionLocked = isCommissionLocked(report);

  const isSold = ['Sold', 'Sold Paid in Full'].includes(quote.status);

  // Load existing quote
  const { data: existingQuote, isLoading: loadingQuote, isFetching: quoteFetching, isFetched: quoteFetched, isError: quoteLoadError, refetch: refetchQuote } = useQuery({
    queryKey: ['quote', id],
    queryFn: async () => {
      const q = await base44.entities.Quote.get(id);
      return q ? [q] : null;
    },
    enabled: !isNew && !!user,
    staleTime: 60000,
    // The entity gateway owns the bounded 429 retry window; do not multiply it.
    retry: false,
    // Tab-switch refetches fire ~10 entity reads at once and blow the per-minute
    // read budget (429s) — the real-time subscription already keeps the screen live.
    refetchOnWindowFocus: false,
  });

  // A rate-limited quote read retries in the background (see the retry config
  // above), so the wait must be bounded on screen: after 8s the spinner gains an
  // explanation and a Retry instead of looking like a hang with no way out.
  const [slowQuoteLoad, setSlowQuoteLoad] = useState(false);
  useEffect(() => {
    if (isNew || quoteLoadError || (quoteFetched && !quoteFetching)) {
      setSlowQuoteLoad(false);
      return undefined;
    }
    const t = setTimeout(() => setSlowQuoteLoad(true), 8000);
    return () => clearTimeout(t);
  }, [isNew, quoteLoadError, quoteFetched, quoteFetching]);

  // AFS add-on quotes are managed through their preview + the AFS configurator,
  // never the Quote Builder. If someone lands on /quote/:id for an AFS add-on,
  // send them to its preview instead.
  useEffect(() => {
    if (isNew || embedded) return;
    const q = existingQuote?.[0];
    if (q && q.parent_quote_id && q.renovation_type === 'AFS Add-on') {
      navigate(`/quote-preview/${id}`, { replace: true });
    }
  }, [existingQuote, id, isNew, navigate, embedded]);

  // Merging quotes is hidden for now — flip to true to bring the entry points back.
  const MERGE_QUOTES_ENABLED = false;

  // Unfiltered quote list for the merge dialog — must include all active non-merged quotes regardless of current UI filters
  const { data: allMergeableQuotes = [] } = useQuery({
    queryKey: ['quotes-for-merge', user?.email],
    queryFn: () => {
      const q = { is_active: true };
      if (isSalesRep) q.sales_rep_email = user.email;
      return base44.entities.Quote.filter(q, '-created_date', 1000);
    },
    enabled: !!user && showMergeDialog,
  });

  const { data: existingServices = [], isSuccess: existingServicesReady } = useQuery({
    queryKey: ['serviceLines', id],
    queryFn: () => fetchCompleteRecords('ServiceLineItem', { quote_id: id }),
    // Gate on the quote itself loading — firing ~9 quote-dependent reads on
    // mount BEFORE the quote resolves blows the per-minute read budget and
    // causes the "system is busy" 429 loop on quote open. Once the quote loads,
    // these fire (and are cached), so the burst is spread out.
    enabled: !isNew && !!existingQuote,
    // staleTime 0 refetched these heavy line-item queries on every re-mount /
    // reconnect, which — against the platform's per-minute read budget — caused
    // 429s ("traffic volume limit exceeded") whose empty retries then wiped the
    // screen. 60s freshness + placeholderData (keep last data on a background
    // refetch) keeps the working screen stable; the save's setQueryData keeps the
    // cache current after edits.
    staleTime: 60000,
    refetchOnWindowFocus: false,
  });

  const { data: existingMaterialsRaw = [], isSuccess: existingMaterialsRawReady } = useQuery({
    queryKey: ['materialLines', id],
    queryFn: () => fetchCompleteRecords('MaterialLineItem', { quote_id: id }),
    enabled: !isNew && !!existingQuote,
    // See serviceLines: staleTime 0 caused 429 refetch storms whose empty retries
    // wiped the screen. 60s freshness + placeholderData keeps working data stable.
    staleTime: 60000,
    refetchOnWindowFocus: false,
  });
  // Hide AFS-archived snapshots — they are record-keeping for the AFS
  // configurator, not real material lines for this quote's Materials tab.
  const existingMaterials = useMemo(
    () => existingMaterialsRaw.filter((m) => m.source !== 'AFS Archive'),
    [existingMaterialsRaw]
  );

  const { data: existingReport = [], isSuccess: existingReportReady } = useQuery({
    queryKey: ['quoteReport', id],
    queryFn: () => fetchCompleteRecords('QuoteReport', { quote_id: id }),
    enabled: !isNew && !!existingQuote,
    refetchOnWindowFocus: false,
  });

  // ── Renovation sections ──────────────────────────────────────────────────────
  // One quote can hold several renovation types (Main Bathroom, Kitchen, …). A
  // section only groups that quote's line items: the quote, its customer, its
  // contract and its job stay single. A quote built before sections existed reads
  // as one implicit section, so nothing has to be migrated and no historical
  // contract changes.
  const { data: existingSections = [], isSuccess: existingSectionsReady } = useQuery({
    queryKey: ['quoteSections', id],
    queryFn: () => fetchCompleteRecords('QuoteSection', { quote_id: id }),
    enabled: !isNew && !!existingQuote,
    staleTime: 60000,
    refetchOnWindowFocus: false,
  });

  const {
    sectionList, labels: renoSectionLabels, activeSectionId: activeRenoSectionId, activeLabel: activeRenoLabel,
    activeRenoType, sectionServices, sectionMaterials, setSectionServices, setSectionMaterials,
    setActiveId: setActiveRenoSectionId, addSection: handleAddRenoSection, renameSection: handleRenoSectionRename,
    moveSectionTo: handleRenoSectionMove, toggleSection: handleRenoSectionToggle,
    duplicateSection: handleRenoSectionDuplicate, removeSection: handleRenoSectionRemove,
    showAddDialog: showAddRenoSection, setShowAddDialog: setShowAddRenoSection,
  } = useQuoteSections({
    id, isNew, existingQuote, existingSections, existingSectionsReady, quote,
    serviceItems, materialItems, setServiceItems, setMaterialItems,
    markDirty: () => { setHasUnsavedChanges(true); hasEditsRef.current = true; },
  });

  const catalog = useRenovationCatalog({ serviceItems, setServiceItems, quote, isSold, sections: sectionList });

  // Lines chosen in the catalog belong to the section being edited.
  const addCatalogLinesToSection = useCallback(({ newLines = [], increments = [] } = {}) => {
    catalog.addFromCatalog({
      newLines: newLines.map((line) => ({ ...line, section_id: activeRenoSectionId, section_name: activeRenoLabel })),
      increments,
    });
  }, [catalog.addFromCatalog, activeRenoSectionId, activeRenoLabel]);

  const { data: existingAttachments = [], isSuccess: existingAttachmentsReady } = useQuery({
    queryKey: ['attachments', id],
    queryFn: () => fetchCompleteRecords('QuoteAttachment', { quote_id: id }),
    enabled: !isNew && !!existingQuote,
    refetchOnWindowFocus: false,
  });

  const { data: scopeLineItems = [], isSuccess: scopeLineItemsReady } = useQuery({
    queryKey: ['scopeLineItems', id],
    queryFn: () => fetchCompleteRecords('ScopeLineItem', { quote_id: id }),
    enabled: !isNew && !!existingQuote,
    refetchOnWindowFocus: false,
  });

  // Unread customer-reply notifications for this quote — drives the badge on the Communication tab
  const { data: unreadReplies = [], refetch: refetchUnreadReplies } = useQuery({
    queryKey: ['unreadCustomerReplies', id, user?.email],
    queryFn: async () => {
      if (!id || !user?.email) return [];
      // Scoped to this quote on the server: this used to read every
      // customer_reply notification the user has ever received and filter them
      // here, which pulled the whole history into the page on every open.
      const notifs = await base44.entities.Notification.filter({
        user_email: user.email,
        type: 'customer_reply',
        read: { $ne: true },
        quote_id: id,
      });
      return notifs;
    },
    enabled: !isNew && !!existingQuote && !!user?.email,
    staleTime: 45000,
    refetchInterval: false,
    refetchOnWindowFocus: false,
  });
  const unreadReplyCount = unreadReplies.length;

  // Inbound email replies for this quote — drives the Communication tab badge
  // for ALL viewers (rep, admin, manager), not just the assigned rep. Each
  // viewer's "last seen" timestamp is stored in localStorage so the badge
  // clears independently per person when they open the Communication tab.
  const [lastSeenRepliesAt, setLastSeenRepliesAt] = useState(null);
  const { data: inboundReplyCount = 0 } = useQuery({
    queryKey: ['inboundReplies', id, lastSeenRepliesAt],
    queryFn: () => base44.entities.EmailLog.count({
      quote_id: id, direction: 'inbound', status: 'success',
      created_date: { $gt: lastSeenRepliesAt },
    }),
    enabled: !isNew && !!existingQuote && !!lastSeenRepliesAt,
    staleTime: 45000,
    refetchInterval: false,
    refetchOnWindowFocus: false,
  });

  const lastSeenKey = `comm_last_seen_${id}_${user?.email || 'anon'}`;
  useEffect(() => {
    let v = null;
    try { v = localStorage.getItem(lastSeenKey); } catch {}
    if (!v) {
      v = new Date().toISOString();
      try { localStorage.setItem(lastSeenKey, v); } catch {}
    }
    setLastSeenRepliesAt(v);
  }, [lastSeenKey]);

  const newReplyCount = inboundReplyCount;

  // ── Contract value lock ──────────────────────────────────────────────────────
  // The frozen agreed value of a Sold/signed contract. While locked, every total
  // shown, saved, contracted and paid is the snapshot below — never a fresh
  // recalculation of today's line items. Post-sale money arrives as approved
  // child contracts (add-ons / change orders) and credits, tracked beside it.
  const { data: contractLock = null } = useQuery({
    queryKey: ['contractValueLock', id],
    queryFn: async () => {
      const rows = await base44.entities.ContractValueLock.filter({ quote_id: id });
      return rows[0] || null;
    },
    enabled: !isNew && !!id && id !== 'new',
  });
  const contractLocked = !!contractLock || quote.contract_value_locked === true;

  // Fetch source quotes for merged quotes. Declared before the `totals` memo
  // (which reads it) to avoid a temporal-dead-zone ReferenceError.
  const mergedFromIds = (existingQuote?.[0]?.merged_from_quote_ids) || [];
  const { data: sourceQuotes = [] } = useQuery({
    queryKey: ['sourceQuotes', mergedFromIds.join(',')],
    // One $in read instead of a filtered request per source quote — same data,
    // a single round-trip. Re-ordered to the stored merged_from_quote_ids order.
    queryFn: async () => {
      const rows = await base44.entities.Quote.filter({ id: { $in: mergedFromIds } });
      const byId = new Map(rows.map(r => [r.id, r]));
      return mergedFromIds.map(mid => byId.get(mid)).filter(Boolean);
    },
    enabled: mergedFromIds.length > 0,
  });

  // Calculate totals early (before saveQuote) so it's available in dependency array
  const calculatedTotals = useMemo(() => {
    return calculateQuoteTotals(
      serviceItems, materialItems,
      quote.management_fee_enabled,
      quote.materials_markup_pct,
      quote.tax_rate,
      quote.condo_charge_enabled,
      scopeLineItems,
      quote.contingency_enabled,
      quote.contingency_amount,
      quote.permit_enabled,
      quote.permit_amount,
      quote.renovation_type
    );
  }, [serviceItems, materialItems, quote.management_fee_enabled, quote.materials_markup_pct, quote.tax_rate, quote.condo_charge_enabled, scopeLineItems, quote.contingency_enabled, quote.contingency_amount, quote.permit_enabled, quote.permit_amount, quote.renovation_type]);

  // A locked contract keeps its agreed value everywhere it is displayed or saved.
  // A merged quote's total follows its OWN line items (see pickMergedTotals) — the
  // sum of the source quotes is only used when the merged quote has no lines left
  // to add up, plus any permit/contingency money the copied lines cannot express.
  const totals = useMemo(() => {
    let base = calculatedTotals;
    const valid = (sourceQuotes || []).filter(Boolean);
    if ((quote.merged_from_quote_ids || []).length > 0 && valid.length > 0) {
      const sum = (f) => valid.reduce((s, sq) => s + (sq[f] || 0), 0);
      const combined = { serviceTotal: sum('service_total'), materialTotal: sum('material_total'), managementFee: sum('management_fee'), condoCharge: sum('condo_charge'), subtotal: sum('subtotal'), taxAmount: sum('tax_amount'), total: sum('total') };
      base = { ...calculatedTotals, ...pickMergedTotals(calculatedTotals, combined) };
    }
    const agreed = contractLock?.original;
    if (!contractLocked || !agreed) return base;
    return { ...base, serviceTotal: agreed.service_total ?? base.serviceTotal, materialTotal: agreed.material_total ?? base.materialTotal, managementFee: agreed.management_fee ?? base.managementFee, condoCharge: agreed.condo_charge ?? base.condoCharge, subtotal: agreed.subtotal ?? base.subtotal, taxAmount: agreed.tax_amount ?? base.taxAmount, total: agreed.total ?? base.total };
  }, [calculatedTotals, quote.merged_from_quote_ids, sourceQuotes, contractLocked, contractLock]);

  // Commission is derived state — recalculated whenever totals, slabs, the rep's
  // rate, or the documentation block change. Held in state (not a mutated memo)
  // so a recalculated value actually re-renders the panels that read it.
  const [commission, setCommission] = useState({ slab: '', amount: 0 });

  // Define saveQuote early (before useAutoSave) as a useCallback to avoid reference issues
  const saveQuote = useCallback(async (isAutoSave = false) => {
    if (savingLockRef.current) return false; // prevent concurrent saves (synchronous mutex)
    if (!isNew && !(existingServicesReady && existingMaterialsRawReady && existingReportReady && scopeLineItemsReady && existingAttachmentsReady)) {
      if (!isAutoSave) toast.error('Quote details are still loading. Saving will be available after the related records load.');
      return false;
    }
    // New UI: the same list the Save bar shows (src/lib/quoteRequirements.js)
    const { needed } = quoteRequirements({ quote, report, serviceItems, attachments: existingAttachments, incompatMessage: catalog.incompatBlockMessage });
    const errors = needed.map((n) => n.text);
    const missing = new Set(needed.map((n) => n.key));

    if (errors.length > 0) {
      // Always surface which fields are missing (red rings). Manual save also
      // shows the error banner + scrolls to top; autosave flags silently so
      // the user still sees what's incomplete without a popup every tick.
      setMissingFields(missing);
      if (!isAutoSave) {
        setValidationErrors(errors);
        setNeedOpen(Date.now()); // open the list beside the Save button instead of jumping to the top
      }
      return false;
    }
    setValidationErrors([]);
    setMissingFields(new Set());

    savingLockRef.current = true; // acquire mutex before the first await
    setSaving(true);
    try {
      // Sanitize status
      if (quote.status && !VALID_STATUSES.has(quote.status)) {
        setQuote_raw(prev => ({ ...prev, status: 'Sold' }));
        toast.warning(`Invalid status "${quote.status}" corrected to "Sold"`);
      }

      // Auto-promote to Sold if both signatures are present
      const bothSigned = quote.rep_signature && quote.rep_signature_date && quote.customer_signature && quote.customer_signature_date;
      const quoteForSave = bothSigned && !['Sold', 'Sold Paid in Full', 'Merged'].includes(quote.status)
        ? { ...quote, status: 'Sold' }
        : quote;
      if (bothSigned && !['Sold', 'Sold Paid in Full', 'Merged'].includes(quote.status)) {
        setQuote_raw(prev => ({ ...prev, status: 'Sold' }));
      }

      const soldStatus = ['Sold', 'Sold Paid in Full'].includes(quoteForSave.status);
      // Sale gate: a quote can't newly become Sold without at least one picture or drawing.
      const wasAlreadySold = ['Sold', 'Sold Paid in Full'].includes(existingQuote?.[0]?.status);
      if (soldStatus && !wasAlreadySold && !canMarkSoldWithImages(existingAttachments, quoteForSave)) {
        setQuote_raw(prev => ({ ...prev, status: existingQuote?.[0]?.status || 'Pending' }));
        toast.error(SOLD_REQUIRES_IMAGE_MESSAGE);
        savingLockRef.current = false;
        setSaving(false);
        return false;
      }
      // Add-on/child quotes (AFS, regular add-ons, credit-back add-ons) skip the
      // documentation-completeness check entirely — they never carry their own
      // drawings/SKUs, so they're never flagged and don't block commission.
      const isChildQuote = !!quoteForSave.parent_quote_id;
      const docReasons = isChildQuote ? [] : documentationIncompleteReason(existingAttachments, materialItems);
      const newDocStatus = !soldStatus ? 'pending' : (docReasons.length === 0 ? 'complete' : 'flagged');
      const docNotes = docReasons.length ? `Documentation incomplete: ${docReasons.join('; ')}.` : '';

      const quoteData = {
        ...quoteForSave,
        service_total: totals.serviceTotal,
        material_total: totals.materialTotal,
        management_fee: totals.managementFee,
        condo_charge: totals.condoCharge,
        subtotal: totals.subtotal,
        tax_amount: resolveQuoteTax(quoteForSave, totals.taxAmount, totals.subtotal),
        total: resolveQuoteTotal(quoteForSave, totals.total),
        monthly_loan_estimate: resolveQuoteTotal(quoteForSave, totals.total) > 0 ? resolveQuoteTotal(quoteForSave, totals.total) * 0.00899 : 0,
        ...(commissionLocked ? {} : {
          commission_slab: commission.slab,
          commission_amount: commission.amount,
        }),
        ...(isChildQuote ? {} : {
          documentation_status: newDocStatus,
          documentation_notes: docNotes || quoteForSave.documentation_notes || '',
        }),
      };

      // Add-on/child quotes don't write documentation_status/notes at all —
      // strip any inherited values so the update leaves the DB value untouched.
      if (isChildQuote) {
        delete quoteData.documentation_status;
        delete quoteData.documentation_notes;
      }
      // A locked commission is finance-owned — a save never writes it back.
      if (commissionLocked) ['commission_amount', 'commission_slab', 'commission_percent'].forEach(k => delete quoteData[k]);
      delete quoteData.id;
      delete quoteData.created_date;
      delete quoteData.updated_date;
      delete quoteData.created_by;
      delete quoteData.customer_signature;
      delete quoteData.customer_signature_date;
      delete quoteData.customer_printed_name;
      delete quoteData.rep_signature;
      delete quoteData.rep_signature_date;
      delete quoteData.signed_contract_url;
      delete quoteData.signed_contract_uploaded_by;
      delete quoteData.signed_contract_uploaded_date;

      let quoteId = id;

      if (isNew) {
        quoteData.status = 'Pending';
        // A lead can carry several quotes. The /quote/new?leadId= path pre-fills
        // quote_number as TC-{bookingId}, which the lead's first quote already
        // uses, so a new quote takes the next free suffix instead of re-opening
        // that existing quote.
        if (quoteData.quote_number) {
          const numberTaken = async (number) => {
            try {
              const existing = await base44.entities.Quote.filter({ quote_number: number }, '-created_date', 1);
              return (existing?.items || existing || []).length > 0;
            } catch {
              return false;
            }
          };
          if (await numberTaken(quoteData.quote_number)) {
            const baseNumber = quoteData.quote_number;
            for (let n = 2; n <= 50; n += 1) {
              const candidate = `${baseNumber}-${n}`;
              if (!(await numberTaken(candidate))) {
                quoteData.quote_number = candidate;
                break;
              }
            }
          }
        }
        const created = await base44.entities.Quote.create(quoteData);
        quoteId = created.id;
        if (tempKey) {
          const tempAttachments = await base44.entities.QuoteAttachment.filter({ quote_id: tempKey });
          await Promise.all(tempAttachments.map(att => base44.entities.QuoteAttachment.update(att.id, { quote_id: quoteId })));
          queryClient.invalidateQueries({ queryKey: ['attachments', tempKey] });
        }
      } else {
        await base44.entities.Quote.update(id, quoteData);
      }

      // Every line is saved with its section (and that section's renovation type).
      const prepared = prepareSectionSave(sectionList, serviceItems, materialItems, quote);
      const { validServices, validMaterials } = buildLinePayloads(prepared.services, prepared.materials);

      // Persist the renovation sections themselves before their lines, so no line
      // can ever be saved pointing at a section that does not exist yet.
      await syncQuoteSections({ quoteId, sections: prepared.sections, existing: existingSections });
      queryClient.invalidateQueries({ queryKey: ['quoteSections', quoteId] });

      // Persist line items through a service-role backend function so the
      // "wipe old -> create new" step is idempotent even when the current user
      // can't delete lines created by another user / the system (RLS would
      // otherwise silently drop the delete and the creates would accumulate).
      // One quote, one contract, one job — the sections only group its lines.
      let savedServices = [];
      let savedMaterials = [];
      if (!isNew) {
        // Optimistically prime the line-item cache so other views reflect edits instantly
        queryClient.setQueryData(['serviceLines', quoteId], validServices);
        queryClient.setQueryData(['materialLines', quoteId], validMaterials);
        const lineRes = await base44.functions.invoke('saveQuoteLineItems', {
          quoteId,
          services: validServices,
          materials: validMaterials,
          // Only the rows this editor loaded may be replaced/deleted.
          manageLineIds: {
            services: [...loadedLineIds.current.services],
            materials: [...loadedLineIds.current.materials],
          },
        });
        savedServices = lineRes?.data?.savedServices || [];
        savedMaterials = lineRes?.data?.savedMaterials || [];
      } else {
        savedServices = await Promise.all(validServices.map(s =>
          base44.entities.ServiceLineItem.create({ ...s, quote_id: quoteId, is_optional: s.is_optional ?? false })
        ));
        savedMaterials = await Promise.all(validMaterials.map(m =>
          base44.entities.MaterialLineItem.create({ ...m, quote_id: quoteId })
        ));
      }

      // Save QuoteReport — the Finance-owned payment milestone fields are kept
      // out of the payload so this save can never wipe them.
      const reportData = { ...report, quote_id: quoteId };
      for (const f of PAYMENT_MILESTONE_FIELDS) delete reportData[f];
      for (const f of ['commission_paid_1', 'commission_paid_2', 'commission_paid_3']) delete reportData[f]; // finance-owned payouts
      if (existingReport.length > 0) {
        await base44.entities.QuoteReport.update(existingReport[0].id, reportData);
      } else {
        await base44.entities.QuoteReport.create(reportData);
      }

      // Sync site visit date to lead (fire-and-forget)
      if (quoteData.lead_id && report.site_visit_date) {
        base44.entities.Lead.update(quoteData.lead_id, {
          site_visit_date: report.site_visit_date,
          site_visit_time_window: report.site_visit_time_window || null,
          site_visit_start_time: report.site_visit_start_time || null,
          site_visit_end_time: report.site_visit_end_time || null,
        }).catch(() => {});
      }

      // Sync job access info (buzz code, concierge, lockbox, parking) back to the linked lead
      // so the lead card reflects edits made in the quote builder
      if (quoteData.lead_id && !quote.is_private_lead && !String(quoteData.lead_id).startsWith('PL-')) {
        const accessFields = ['buzz_code', 'has_concierge', 'concierge_info', 'lockbox_code', 'parking_instructions'];
        const accessUpdate = {};
        accessFields.forEach(f => {
          if (quoteData[f] !== undefined && quoteData[f] !== null && quoteData[f] !== '') {
            accessUpdate[f] = quoteData[f];
          }
        });
        if (Object.keys(accessUpdate).length > 0) {
          base44.entities.Lead.update(quoteData.lead_id, accessUpdate).catch(() => {});
        }
      }

      // Auto-save must NOT invalidate cross-view queries — invalidating the
      // 500-record ['quotes'] dashboard list on every 5s auto-save re-reads
      // hundreds of records each tick and exhausts the app's per-minute read
      // budget, which then 429s the NEXT quote a user opens ("system is busy").
      // Auto-save only updates the in-memory line-item cache (already set above);
      // a manual save refreshes the dashboard / report / attachment views.
      if (!isAutoSave) {
        queryClient.invalidateQueries({ queryKey: ['quotes'] });
        queryClient.invalidateQueries({ queryKey: ['quote', quoteId] });
        queryClient.invalidateQueries({ queryKey: ['quoteReport', quoteId] });
        queryClient.invalidateQueries({ queryKey: ['attachments', quoteId] });
      }
      (savedServices || []).forEach(s => s && s.id && loadedLineIds.current.services.add(s.id));
      (savedMaterials || []).forEach(m => m && m.id && loadedLineIds.current.materials.add(m.id));
      // Keep each row's record id on screen so the next save updates that row in
      // place instead of deleting and re-creating it.
      setServiceItems_raw(prev => applySavedLineIds(prev, savedServices));
      setMaterialItems_raw(prev => applySavedLineIds(prev, savedMaterials));
      queryClient.setQueryData(['serviceLines', quoteId], savedServices);
      queryClient.setQueryData(['materialLines', quoteId], savedMaterials);

      // Personal description defaults are now opt-in: the rep chooses "Save as my
      // default" next to the description in the Service Lines editor. The quote
      // save persists the description to this quote only, never to the rep's
      // profile automatically.

      // Notification is emitted by the "Notify on Documentation Flagged" workflow,
      // which fires on the Quote.update above when documentation_status -> flagged.
      setHasUnsavedChanges(false);
      if (!isAutoSave) hasEditsRef.current = false;
      if (!isAutoSave) toast.success('Quote saved successfully');

      if (isNew) {
        navigate(`/quote/${quoteId}`, { replace: true });
      }
      return true;
    } catch (e) {
      console.error('Save failed:', e);
      // Surface failed autosaves without retrying a partially executed write.
      // Keep the user's edits on screen for explicit review and saving.
      if (isAutoSave) throw e;
      const isRL = isRateLimitError(e);
      const serverMsg = e?.response?.data?.error || e?.data?.error;
      toast.error(isRL
        ? 'The system is busy. Your edits remain on screen; saving did not complete. Please try saving again shortly.'
        : (serverMsg || 'Save failed — please try again'));
      return false;
    } finally {
      savingLockRef.current = false; // release mutex
      setSaving(false);
    }
  }, [quote, serviceItems, materialItems, report, totals, commission, commissionLocked, existingAttachments, existingServices, existingReport, id, isNew, tempKey, queryClient, navigate, existingServicesReady, existingMaterialsRawReady, existingReportReady, scopeLineItemsReady, existingAttachmentsReady, catalog.incompatBlockMessage, sectionList, existingSections]);

  const safeNavigate = useCallback((path) => {
    if (isDirty()) {
      setPendingNavigation(path);
      setShowLeaveDialog(true);
    } else {
      navigate(path);
    }
  }, [hasUnsavedChanges, navigate]);

  // New UI: open the quote's lead in a window over the editor. Unsaved changes are
  // saved first. If the quote is changed from inside the lead window, the editor
  // reloads when the window closes so it never saves over those changes.
  // What the quote holds, without its save stamps: the editor's own idle saves
  // change only those, so they must not count as "changed in the lead window".
  const quoteFingerprint = (q) => {
    if (!q) return null;
    const { updated_date, updated_by, updated_by_id, ...rest } = q; // eslint-disable-line no-unused-vars
    return JSON.stringify(rest, Object.keys(rest).sort());
  };

  const openLeadWindow = useCallback(async () => {
    if (!quote?.lead_id || leadOpening) return;
    setLeadOpening(true);
    try {
      if (isDirty()) {
        const saved = await saveQuote();
        if (!saved) return;
      }
      const [lead, fresh] = await Promise.all([
        base44.entities.Lead.get(quote.lead_id),
        base44.entities.Quote.get(id).catch(() => null),
      ]);
      if (!lead) { navigate(`/leads?leadId=${quote.lead_id}`); return; }
      leadOpenedAtRef.current = quoteFingerprint(fresh);
      setViewLead(lead);
    } catch (err) {
      console.warn('Could not open the lead here, going to the Leads page:', err?.message || err);
      navigate(`/leads?leadId=${quote.lead_id}`);
    } finally {
      setLeadOpening(false);
    }
  }, [quote?.lead_id, quote?.updated_date, id, leadOpening, saveQuote, navigate]);

  const closeLeadWindow = useCallback(async () => {
    setViewLead(null);
    try {
      const fresh = await base44.entities.Quote.get(id);
      if (fresh && leadOpenedAtRef.current && quoteFingerprint(fresh) !== leadOpenedAtRef.current) {
        window.location.reload();
        return;
      }
    } catch { /* keep the editor as it is */ }
    queryClient.invalidateQueries({ queryKey: ['quote', id] });
  }, [id, queryClient]);

  // Warn on browser tab close / refresh
  useEffect(() => {
    if (embedded) return undefined;
    const handler = (e) => {
      if (isDirty()) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [hasUnsavedChanges, embedded]);

  // Intercept browser back button when unsaved changes exist
  useEffect(() => {
    if (embedded || !isDirty()) return;
    window.history.pushState(null, '', window.location.href);
    const handler = () => {
      window.history.pushState(null, '', window.location.href);
      setPendingNavigation(-1);
      setShowLeaveDialog(true);
    };
    window.addEventListener('popstate', handler);
    return () => window.removeEventListener('popstate', handler);
  }, [hasUnsavedChanges]);

  // Both settings rows in ONE read of AppSettings. They were two separate reads
  // of the same table on every quote page for the two keys this page needs; the
  // rows are split back out below so each consumer keeps its exact shape.
  const { data: quoteSettingsRows = [] } = useQuery({
    queryKey: ['appSettings', 'quote-settings'],
    queryFn: () => base44.entities.AppSettings.filter({ key: { $in: ['renovation_types', 'tax_rates'] } }),
  });

  const renoSettings = useMemo(
    () => quoteSettingsRows.find((r) => r.key === 'renovation_types') || null,
    [quoteSettingsRows],
  );

  const taxRateSettings = useMemo(() => {
    const row = quoteSettingsRows.find((r) => r.key === 'tax_rates');
    if (!row?.value) return null;
    try { return JSON.parse(row.value); } catch { return null; }
  }, [quoteSettingsRows]);

  // Merge hardcoded defaults with admin-saved overrides
  const effectiveTaxRates = useMemo(() => ({
    ...REGION_TAX_RATES,
    ...(taxRateSettings || {}),
  }), [taxRateSettings]);

  const _RENO_TYPES_ALL = renoSettings?.value
    ? (() => { try { return JSON.parse(renoSettings.value); } catch { return DEFAULT_RENO_TYPES; } })()
    : DEFAULT_RENO_TYPES;
  // Tub to Shower Conversion & Tile Install are Ontario-only renovation types.
  // Hide them in the Quote Builder dropdown unless the quote targets Ontario /
  // GTA / Ottawa (any region whose pricing maps to Ontario).
  const _ONTARIO_PRICING_REGIONS = ['ontario', 'gta', 'ottawa'];
  const _isOntarioQuote = _ONTARIO_PRICING_REGIONS.includes((quote.region || '').trim().toLowerCase());
  const ONTARIO_ONLY_RENO_TYPES = ['Tub to Shower Conversion', 'Tile Install'];
  const RENO_TYPES = _isOntarioQuote
    ? _RENO_TYPES_ALL
    : _RENO_TYPES_ALL.filter(t => !ONTARIO_ONLY_RENO_TYPES.includes(t));

  // Fetch child add-on contracts linked to this parent
  const { data: childAddOnQuotes = [] } = useQuery({
    queryKey: ['childAddOnQuotes', id],
    queryFn: () => base44.entities.Quote.filter({ parent_quote_id: id }),
    enabled: !isNew && !!existingQuote,
  });



  const quoteLoaded = useRef(false);
  const lastLoadedQuoteUpdatedDate = useRef(null);
  // An empty quote read (a cached `[]` — see lib/quoteLoad.js) is re-read exactly
  // once per quote id: never in a loop, and never while a screen is already up.
  const emptyQuoteRetried = useRef(false);

  // Reset load guards on mount and whenever the quote id changes.
  // MUST run before the existingQuote load effect below — otherwise, when cached
  // quote data is available instantly (in-app navigation), the load effect
  // populates state and this reset immediately wipes it, leaving the Quote
  // Details & Customer Information sections blank until a hard refresh.
  useEffect(() => {
    // Reset guards first so the quote load effects can re-fire
    quoteLoaded.current = false;
    lastLoadedQuoteUpdatedDate.current = null;
    emptyQuoteRetried.current = false;
    initialServicesLoaded.current = false;
    initialMaterialsLoaded.current = false;
    setServiceItems_raw([]);
    setMaterialItems_raw([]);
    setReport_raw({
      lead_id: '', labour_cost: 0, plumbing_cost: 0, electrical_cost: 0, hvac_cost: 0,
      payment_1_amount: 0, payment_1_date: '', payment_2_amount: 0, payment_2_date: '',
      payment_3_amount: 0, payment_3_date: '', site_visit_date: '',
      site_visit_time_window: '', site_visit_start_time: '', site_visit_end_time: '',
      comments: '',
    });
    // Only blank out quote fields for new quotes — existing quotes will be populated
    // by the existingQuote effect; blanking here causes a race that wipes loaded data
    if (!id || id === 'new') {
      setQuote_raw({
        quote_number: generateQuoteNumber(),
        customer_id: '', customer_name: '', customer_email: '', customer_phone: '', customer_address: '',
        store_number: '', store_name: '', district: '', region: '',
        renovation_type: '', sales_rep_name: '', sales_rep_email: '',
        quote_date: formatDateISO(new Date()),
        status: 'New', notes: '', optional_line_items: '',
        management_fee_enabled: false, materials_markup_pct: 0, tax_rate: 13,
      });
    }
    setHasUnsavedChanges(false);
    hasEditsRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    const q = usableQuoteRecord(existingQuote);
    if (!q) {
      // Nothing usable to load. If the quote is already on screen, leave it
      // exactly as it is — a temporary empty or failed read must never clear the
      // fields or drop unsaved edits. Otherwise re-read once: Quote Preview and
      // Material Order resolve this same ['quote', id] key with Quote.filter, and
      // a no-rows result is cached as a SUCCESS, which then suppresses React
      // Query's own refetch for the whole freshness window. Without the re-read
      // the page rendered its blank initial state (Quote Details and Customer
      // Information empty) until a hard refresh.
      if (shouldRetryEmptyQuote({
        data: existingQuote,
        isNew,
        isError: quoteLoadError,
        hasLoaded: quoteLoaded.current,
        alreadyRetried: emptyQuoteRetried.current,
      })) {
        emptyQuoteRetried.current = true;
        refetchQuote();
      }
      return;
    }
    // A placeholder result can hand over the previously viewed quote for one
    // render — never hydrate one quote's fields into another quote's screen.
    if (id && q.id && q.id !== id) return;
    const correctTaxRate = q.region && effectiveTaxRates[q.region] !== undefined
      ? effectiveTaxRates[q.region]
      : (q.tax_rate ?? 13);
    const quoteData = {
      quote_number: '',
      customer_id: '', customer_name: '', customer_email: '', customer_phone: '', customer_address: '',
      store_number: '', store_name: '', district: '', region: '',
      renovation_type: '', sales_rep_name: '', sales_rep_email: '',
      quote_date: formatDateISO(new Date()),
      status: 'New', notes: '', optional_line_items: '',
      management_fee_enabled: false, materials_markup_pct: 0, tax_rate: 13,
      ...q,
      customer_name: q.customer_name || '',
      region: q.region || '',
      tax_rate: correctTaxRate,
    };

    if (!quoteLoaded.current) {
      // First load — always populate
      quoteLoaded.current = true;
      lastLoadedQuoteUpdatedDate.current = q.updated_date;
      setQuote_raw(quoteData);
      setHasUnsavedChanges(false);
      hasEditsRef.current = false;
    } else if (!hasUnsavedChanges && q.updated_date && q.updated_date !== lastLoadedQuoteUpdatedDate.current) {
      // Subsequent refetch — only sync if the server record actually changed AND user has no pending edits
      lastLoadedQuoteUpdatedDate.current = q.updated_date;
      setQuote_raw(quoteData);
    }
  }, [existingQuote, isNew, id, quoteLoadError, refetchQuote]);

  const initialServicesLoaded = useRef(false);
  useEffect(() => {
    if (existingServices.length > 0 && !initialServicesLoaded.current) {
      initialServicesLoaded.current = true;
      const sorted = [...existingServices]
        .sort((a, b) => {
          const aIdx = CONSTRUCTION_ORDER.indexOf(a.service_type || a.category);
          const bIdx = CONSTRUCTION_ORDER.indexOf(b.service_type || b.category);
          return (aIdx === -1 ? 999 : aIdx) - (bIdx === -1 ? 999 : bIdx);
        })
        .map(s => ({ ...s, _key: s.id }));
      // Replace state entirely to avoid duplicates
      setServiceItems_raw(sorted);
      sorted.forEach(s => s.id && loadedLineIds.current.services.add(s.id));
    }
    // NOTE: Do NOT wipe serviceItems when existingServices is empty after initial load —
    // the query cache can briefly be empty after a save (queryClient.setQueryData race),
    // which would incorrectly clear the UI. Only the id-change reset effect handles blanking.
  }, [existingServices, isNew]);

  const initialMaterialsLoaded = useRef(false);
  useEffect(() => {
    if (existingMaterials.length > 0 && !initialMaterialsLoaded.current) {
      initialMaterialsLoaded.current = true;
      // Replace state entirely to avoid duplicates
      setMaterialItems_raw(existingMaterials.map(m => ({ ...m, _key: m.id })));
      existingMaterials.forEach(m => m.id && loadedLineIds.current.materials.add(m.id));
    }
    // NOTE: Do NOT wipe materialItems when existingMaterials is empty after the
    // initial load. A background refetch that returns [] — common when the quote
    // has no saved materials yet, or a transient 429 retry resolves to an empty
    // list — would delete the user's unsaved rows mid-entry ("screen refreshes
    // and deletes all my materials"). Deleting the last row is handled locally
    // (removeRow) and persisted by the next save's setQueryData; only the id-change
    // reset effect handles full blanking. Mirrors the ServiceLines load effect.
  }, [existingMaterials, isNew]);

  // Show rows that landed on the quote after this editor loaded (merge still
  // copying, advisor, another session) instead of hiding them until a reload.
  useLateLineItems({ isNew, ready: existingServicesReady, serverRows: existingServices, loadedIds: loadedLineIds.current.services, screenRows: serviceItems, append: extra => setServiceItems_raw(prev => [...prev, ...extra.map(s => ({ ...s, _key: s.id }))]) });
  useLateLineItems({ isNew, ready: existingMaterialsRawReady, serverRows: existingMaterials, loadedIds: loadedLineIds.current.materials, screenRows: materialItems, append: extra => setMaterialItems_raw(prev => [...prev, ...extra.map(m => ({ ...m, _key: m.id }))]) });
  // A decision made on another screen must reach this open editor (see approvalSync).
  useApprovalDecisionSync({ isNew, loaded: () => initialServicesLoaded.current, serverRows: existingServices, setRows: setServiceItems_raw });

  useEffect(() => {
    if (existingReport.length > 0) {
      const { id: rid, created_date, updated_date, created_by, ...rData } = existingReport[0];
      setReport_raw(prev => ({ ...prev, ...rData }));
    }
  }, [existingReport]);

  const [lead, setLead] = useState(null);

  const { data: linkedLead = null } = useQuery({
    queryKey: ['quote-linked-lead', quote.lead_id],
    queryFn: () => base44.entities.Lead.get(quote.lead_id),
    enabled: !isNew && quote.id === id && /^[a-f0-9]{24}$/i.test(quote.lead_id || ''),
    staleTime: 180000,
    retry: false,
  });
  useEffect(() => {
    setLead(linkedLead);
    if (linkedLead?.source === 'Private Lead') {
      setQuote_raw(prev => ({ ...prev, is_private_lead: true }));
    }
  }, [linkedLead]);

  // Scroll to section if ?tab= param is present (e.g. from Material Orders page)
  useEffect(() => {
    const tab = searchParams.get('tab');
    if (!tab || isNew) return;
    // Wait for the page to render before scrolling
    const timer = setTimeout(() => scrollToSection(tab), 800);
    return () => clearTimeout(timer);
  }, [searchParams, isNew]);

  // Load lead data when ?leadId= is in URL
  useEffect(() => {
    const leadId = searchParams.get('leadId');
    if (isNew && leadId) {
      base44.entities.Lead.get(leadId).then(lead => {
        if (lead) {
          const leadIdValue = lead.booking_id || lead.lead_number || lead.id;
          const quoteNum = leadIdValue ? generateQuoteNumber(leadIdValue) : generateQuoteNumber();
          setQuote_raw(prev => ({
            ...prev,
            quote_number: quoteNum,
            customer_name: lead.customer_name || '',
            customer_email: lead.email || '',
            customer_phone: lead.phone || '',
            customer_address: lead.address || '',
            customer_city: lead.city || '',
            customer_postal_code: lead.postal_code || '',
            store_number: lead.store_number || '',
            store_name: lead.store_name || '',
            district: lead.district || '',
            region: lead.region || '',
            renovation_type: lead.renovation_type || '',
            sales_rep_name: lead.assigned_to_name || '',
            sales_rep_email: lead.assigned_to_email || '',
            // The quote's lead_id is the Lead record's id — that is what the
            // linked-lead lookup and every "View Lead" link resolve against. The
            // booking id (e.g. META:123…) only ever names the lead in text.
            lead_id: lead.id,
          }));
          setReport(prev => ({
            ...prev,
            site_visit_date: lead.site_visit_date || '',
            site_visit_time_window: lead.site_visit_time_window || '',
            site_visit_start_time: lead.site_visit_start_time || '',
            site_visit_end_time: lead.site_visit_end_time || '',
          }));
          toast.success(`Loaded lead: ${lead.customer_name}`);
        }
      }).catch(() => {});
    }
  }, [isNew, searchParams]);

  // Auto-open Load Template dialog when ?loadTemplate=true is in URL
  useEffect(() => {
    if (!isNew && searchParams.get('loadTemplate') === 'true') {
      const timer = setTimeout(() => setShowLoadTemplateDialog(true), 600);
      return () => clearTimeout(timer);
    }
  }, [isNew, searchParams]);

  // On new quote, check if a template was pre-selected from Dashboard
  useEffect(() => {
    if (isNew) {
      const raw = sessionStorage.getItem('pendingTemplate');
      if (raw) {
        sessionStorage.removeItem('pendingTemplate');
        try {
          const template = JSON.parse(raw);
          handleLoadTemplate(template);
        } catch {}
      }
    }
  }, [isNew]);

  // Set sales rep from current user, and lock region for sales reps
  // Also sync name on existing quotes so updated names in Users dashboard are reflected
  useEffect(() => {
    if (!isNew && !quoteLoaded.current) return; // wait until quote is loaded before syncing
    Promise.resolve(user).then(async (me) => {
      if (!me) return;
      if (isNew) {
        const updates = {
          sales_rep_name: me.display_name || me.full_name || '',
          sales_rep_email: me.email || '',
          sales_rep_phone: me.phone || '',
        };
        if (me.role === 'user' && me.region) {
          updates.region = me.region;
          updates.tax_rate = (effectiveTaxRates || {})[me.region] ?? 13;
        }
        setQuote_raw(prev => ({ ...prev, ...updates }));
      } else if (me.role === 'user') {
        const latestName = me.display_name || me.full_name || '';
        setQuote_raw(prev => {
          if (!prev.quote_number) return prev; // not loaded yet, skip
          if (prev.sales_rep_email !== me.email) return prev;
          const updates = {};
          if (latestName && prev.sales_rep_name !== latestName) updates.sales_rep_name = latestName;
          if (me.phone && prev.sales_rep_phone !== me.phone) updates.sales_rep_phone = me.phone;
          return Object.keys(updates).length > 0 ? { ...prev, ...updates } : prev;
        });
      }
    });
  }, [isNew, quoteLoaded.current]);

  const { data: commissionSlabs = [], isLoading: commissionSlabsLoading } = useQuery({
    queryKey: ['commissionSlabs'],
    queryFn: () => base44.entities.CommissionSlab.list('sort_order', 100),
  });

  // Rep config (price adjustment %, approval flags, commission rate) is fetched via
  // the service-role `getRepConfig` backend function. The browser's user-context
  // User.filter can be RLS-blocked for non-admins and strips undeclared custom
  // fields, which left salesRepPriceAdjustment always 0 in the Quote Builder.
  const { data: salesRepUser = null, isLoading: repConfigLoading } = useQuery({
    queryKey: ['repConfig', quote.sales_rep_email],
    queryFn: async () => {
      if (!quote.sales_rep_email) return null;
      const res = await base44.functions.invoke('getRepConfig', { email: quote.sales_rep_email });
      const cfg = res?.data;
      if (!cfg?.found) return null;
      return {
        service_price_adjustment_pct: cfg.service_price_adjustment_pct ?? 0,
        requires_quote_approval: !!cfg.requires_quote_approval,
        can_bypass_custom_approval: !!cfg.can_bypass_custom_approval,
        commission_rate: cfg.commission_rate ?? null,
      };
    },
    enabled: !!quote.sales_rep_email,
  });

  // Documentation completeness check — Drawing/Photo attachment AND no
  // finished material line item missing a SKU.
  const docsIncomplete = useMemo(() => {
    // Add-on/child quotes are exempt from the documentation check, so their
    // commission is never blocked by missing drawings/SKUs.
    return documentationIncompleteReason(existingAttachments, materialItems, { parent_quote_id: quote.parent_quote_id }).length > 0;
  }, [existingAttachments, materialItems, quote.parent_quote_id]);

  const commissionBlocked = docsIncomplete && !quote.commission_override_by_finance;

  // Auto-sync documentation_status when attachments or material SKUs change —
  // so a Sold quote flagged (no Drawing/Photo or a material missing SKU) flips
  // to 'complete' the moment the gap is filled, without a manual re-save.
  useEffect(() => {
    if (isNew || !id) return;
    // Add-on/child quotes skip documentation tracking entirely.
    if (quote.parent_quote_id) return;
    const soldStatus = ['Sold', 'Sold Paid in Full'].includes(quote.status);
    if (!soldStatus) return;
    const reasons = documentationIncompleteReason(existingAttachments, materialItems);
    const correctStatus = reasons.length === 0 ? 'complete' : 'flagged';
    if (quote.documentation_status === correctStatus) return;
    const docNotes = reasons.length ? `Documentation incomplete: ${reasons.join('; ')}.` : '';
    // Always update the local UI so the banner reflects the current state immediately.
    setQuote_raw(p => ({ ...p, documentation_status: correctStatus, documentation_notes: docNotes || p.documentation_notes || '' }));
    // Only persist to the DB when CLEARING a flag (-> complete). Writing -> flagged
    // here would fire the "Notify on Documentation Flagged" workflow on every
    // background refetch / automation-driven material change; the real flag
    // notification is emitted once when the next save persists documentation_status.
    if (correctStatus === 'complete') {
      base44.entities.Quote.update(id, { documentation_status: 'complete', documentation_notes: docNotes || null }).catch(() => {});
      queryClient.invalidateQueries({ queryKey: ['quote', id] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existingAttachments, materialItems, quote.status, id, isNew]);

  // Recalculate commission whenever totals, slabs, the rep's rate, or the
  // documentation block change.
  useEffect(() => {
    // Wait for the rates to arrive, but do not skip once they have loaded and
    // come back empty — getCommission falls back to the standard rates, so the
    // saved commission amount stays in step with the entitlement instead of
    // being written back as 0 on every save.
    if (commissionSlabsLoading || repConfigLoading) return;
    // Locked commission keeps its stored amount (add-on pricing can't move it).
    if (commissionLocked) {
      setCommission({ slab: quote.commission_slab || '', amount: Number(quote.commission_amount) || 0, locked: true });
      return;
    }
    // Tub-to-Shower flat $250 floor is scoped to the eligible T2S line items;
    // unrelated line items stay on the ordinary percentage. Pass the live line
    // items so the split is computed from the actual quote contents.
    const quoteForCommission = { ...quote, subtotal: totals.subtotal, total: totals.total };
    const raw = getCommissionForQuote(quoteForCommission, serviceItems, materialItems, commissionSlabs, salesRepUser?.commission_rate);
    setCommission(commissionBlocked ? { slab: raw.slab, amount: 0, blocked: true } : raw);
  }, [totals.total, totals.subtotal, totals.afsDifference, commissionSlabs, salesRepUser?.commission_rate, quote.renovation_type, quote.commission_amount, quote.commission_slab, commissionLocked, commissionBlocked, commissionSlabsLoading, repConfigLoading, serviceItems, materialItems]);

  const hasPendingCustomItems = serviceItems.some(s => s.is_custom && s.approval_status === 'Pending');

  // Quote approval flow
  const repRequiresApproval = !!salesRepUser?.requires_quote_approval || !!user?.requires_quote_approval;
  const quoteApprovalStatus = quote.approval_status || 'not_required';
  const needsApproval = repRequiresApproval && quoteApprovalStatus !== 'approved';
  const [requestingApproval, setRequestingApproval] = useState(false);
  const [approvalNotes, setApprovalNotes] = useState('');
  const [showApprovalNotesDialog, setShowApprovalNotesDialog] = useState(false);

  const handleRequestApproval = async () => {
    setRequestingApproval(true);
    try {
      await base44.entities.Quote.update(id, {
        approval_status: 'pending_approval',
        approval_requested_at: new Date().toISOString(),
      });
      queryClient.invalidateQueries({ queryKey: ['quote', id] });
      setQuote_raw(prev => ({ ...prev, approval_status: 'pending_approval', approval_requested_at: new Date().toISOString() }));
      toast.success('Approval request sent to admins');
    } catch (e) {
      toast.error('Failed to request approval');
    } finally {
      setRequestingApproval(false);
    }
  };

  const handleApproveQuote = async (approved) => {
    const me = user;
    await base44.entities.Quote.update(id, {
      approval_status: approved ? 'approved' : 'rejected',
      approved_by: me?.email || '',
      approval_notes: approvalNotes,
      // New UI: record when the decision was made (the editor never did; see QuotePreview, QA06).
      approved_at: new Date().toISOString(),
    });
    queryClient.invalidateQueries({ queryKey: ['quote', id] });
    setQuote_raw(prev => ({ ...prev, approval_status: approved ? 'approved' : 'rejected', approved_by: me?.email || '', approval_notes: approvalNotes }));
    setShowApprovalNotesDialog(false);
    setApprovalNotes('');
    toast.success(approved ? 'Quote approved — rep can now send it' : 'Quote rejected');
  };

  // Materials completion alert
  const [alertingMaterials, setAlertingMaterials] = useState(false);
  const allMaterialsComplete = materialItems.length > 0 && materialItems.every(m =>
    m.material && m.sku && ((m.unit_price || 0) > 0 || (m.material_allowance || 0) > 0)
  );
  const hasDrawingOrPhoto = hasDrawingOrPhotoAttachment(existingAttachments);
  const canAlertMaterials = !isNew && isSold && allMaterialsComplete && hasDrawingOrPhoto && !quote.materials_completion_notified;

  const handleAlertMaterialsComplete = async () => {
    setAlertingMaterials(true);
    try {
      const res = await base44.functions.invoke('notifyMaterialsCompletion', { quote_id: id });
      if (res.data?.success) {
        toast.success(`PO orderers notified (${res.data.notified} recipient(s))`);
        setQuote_raw(prev => ({ ...prev, materials_completion_notified: true }));
        queryClient.invalidateQueries({ queryKey: ['quote', id] });
        queryClient.invalidateQueries({ queryKey: ['quotes-materials-status'] });
      } else {
        toast.error(res.data?.error || 'Failed to send notification');
      }
    } catch (e) {
      toast.error(e.message || 'Failed to send notification');
    } finally {
      setAlertingMaterials(false);
    }
  };

  const exportCSV = () => exportQuoteCsv({ quote, report, totals, commission });

  const saveVersion = async (label) => {
    setSavingVersion(true);
    try {
      const me = user;
      const existingVersions = await base44.entities.QuoteVersion.filter({ quote_id: id }).catch(() => []);
      const nextVersion = (existingVersions.length > 0 ? Math.max(...existingVersions.map(v => v.version_number || 0)) : 0) + 1;
      // The full snapshot is stored in a private file: quote fields plus every
      // service and material line is far larger than an entity field may hold,
      // and an oversized field made the whole save fail.
      const payload_uri = await uploadQuoteVersionSnapshot({ quote, services: serviceItems, materials: materialItems });
      await base44.entities.QuoteVersion.create({
        quote_id: id,
        version_number: nextVersion,
        label: label || '',
        saved_by_name: me?.full_name || me?.display_name || '',
        saved_by_email: me?.email || '',
        payload_uri,
        total: totals.total,
      });
      queryClient.invalidateQueries({ queryKey: ['quoteVersions', id] });
      setVersionLabel('');
      setShowVersionLabelDialog(false);
      toast.success(`Version ${nextVersion} saved`);
    } catch (e) {
      console.error('Save version failed:', e);
      toast.error(`Failed to save version: ${e?.message || 'Unknown error'}`);
    } finally {
      setSavingVersion(false);
    }
  };

  const handleRestore = async ({ quoteSnapshot, servicesSnapshot, materialsSnapshot }) => {
    // Load snapshot into state
    setQuote_raw(prev => ({ ...prev, ...quoteSnapshot }));
    setServiceItems_raw(servicesSnapshot.map(s => ({ ...s, _key: s.id || s._key || Date.now() + Math.random() })));
    setMaterialItems_raw(materialsSnapshot.map(m => ({ ...m, _key: m.id || m._key || Date.now() + Math.random() })));
    setHasUnsavedChanges(false);
    hasEditsRef.current = false;

    // Immediately persist the restored state to the database
    setSaving(true);
    try {
      const quoteData = { ...quoteSnapshot };
      delete quoteData.id; delete quoteData.created_date; delete quoteData.updated_date; delete quoteData.created_by;
      // Preserve signature / contract upload fields — restoring an old snapshot must not wipe them
      delete quoteData.customer_signature;
      delete quoteData.customer_signature_date;
      delete quoteData.customer_printed_name;
      delete quoteData.rep_signature;
      delete quoteData.rep_signature_date;
      delete quoteData.signed_contract_url;
      delete quoteData.signed_contract_uploaded_by;
      delete quoteData.signed_contract_uploaded_date;
      await base44.entities.Quote.update(id, quoteData);

      // Replace service + material lines through the service-role function so
      // the wipe step can't be silently blocked by RLS (which would duplicate).
      const stripR = (o) => { const { _key, created_date, updated_date, created_by, ...rest } = o; return rest; };
      await base44.functions.invoke('saveQuoteLineItems', {
        quoteId: id,
        services: servicesSnapshot.filter(s => s.line_item_name?.trim()).map(stripR),
        materials: materialsSnapshot.filter(m => m.material).map(stripR),
      });

      queryClient.invalidateQueries({ queryKey: ['quote', id] });
      queryClient.invalidateQueries({ queryKey: ['serviceLines', id] });
      queryClient.invalidateQueries({ queryKey: ['materialLines', id] });
      toast.success('Version restored and saved');
    } catch {
      toast.error('Version loaded but save failed — please save manually');
      setHasUnsavedChanges(true); hasEditsRef.current = true;
    } finally {
      setSaving(false);
    }
  };

  const handleLoadTemplate = async (template) => {
    // Every service is checked against the service catalog as it lands on the
    // quote (lib/quoteTemplateLines), so the template's lines carry the catalog's
    // trade scope pricing. The rep's price adjustment applies once; Tub to Shower
    // templates keep their prices unchanged.
    const newServices = await buildTemplateServiceLines(template, {
      quote,
      adjustmentPct: salesRepUser?.service_price_adjustment_pct || 0,
      sectionId: activeRenoSectionId,
      sectionLabel: activeRenoLabel,
    });

    const newMaterials = buildTemplateMaterialLines(template, {
      sectionId: activeRenoSectionId,
      sectionLabel: activeRenoLabel,
    });

    // Template settings (renovation type, fees) only apply when this is the
    // first template on the quote — loading a second template must not rewrite
    // the quote's renovation type or fee settings.
    const isFirstTemplate = serviceItems.length === 0 && materialItems.length === 0;
    if (isFirstTemplate) {
      setQuote_raw(prev => ({
        ...prev,
        renovation_type: template.renovation_type || prev.renovation_type,
        management_fee_enabled: template.management_fee_enabled ?? false,
        materials_markup_pct: template.materials_markup_pct ?? 0,
      }));
    }

    // Add the template's lines to what is already on the quote, so several
    // templates can be combined on one quote.
    setServiceItems_raw(prev => [...prev, ...newServices]);
    setMaterialItems_raw(prev => [...prev, ...newMaterials]);
    setHasUnsavedChanges(true); hasEditsRef.current = true;
    toast.success(`Added template: ${template.name}`);
  };

  // Auto-save: silently persists drafts on existing quotes so work isn't lost
  const autoSaveStatus = useAutoSave(
    !isNew && hasUnsavedChanges,
    () => saveQuote(true),
    5000,
    [quote, serviceItems, materialItems, report]
  );

  // The record is the whole screen's data: never render the blank initial form
  // while it is still unresolved — that is what made the saved Quote Details and
  // Customer Information look like they had disappeared. Covers the first read
  // and the empty-cache re-read above.
  const loadedRecord = usableQuoteRecord(existingQuote);
  const quoteRecord = loadedRecord?.id === id ? loadedRecord : null;

  if (!isNew && !quoteRecord && !quoteLoadError && (quoteFetching || !quoteFetched)) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-3 text-center">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
        {slowQuoteLoad && (
          <>
            <p className="text-muted-foreground text-sm">
              Still loading this quote — the system is momentarily busy. It will open on its own, or retry now.
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => { if (!quoteFetching) refetchQuote(); }}
                disabled={quoteFetching}
                className="text-sm text-primary hover:underline disabled:opacity-50 disabled:cursor-not-allowed"
              >{label('Retry now')}</button>
              <button onClick={() => navigate(-1)} className="text-sm text-muted-foreground hover:underline">{label('Go back')}</button>
            </div>
          </>
        )}
      </div>
    );
  }

  // Only show the "not found" / connection screens on the INITIAL load. Once
  // the quote has been loaded into state (quoteLoaded.current), a transient
  // background-refetch failure (429 / network) must never yank the working
  // screen out from under the user — they keep editing; the next save surfaces
  // any real access loss.
  if (!isNew && !quoteRecord && !quoteLoaded.current) {
    // A fetch ERROR (429 read-limit / network blip) is NOT a real "not found" —
    // showing "Quote not found" here is what kicks users out mid-workflow. Show
    // a connection-issue screen with a Retry so the user re-loads instead.
    if (quoteLoadError) {
      return (
        <div className="flex flex-col items-center justify-center py-20 gap-3 text-center">
          <p className="text-muted-foreground text-sm">Couldn't load this quote right now (the system is busy — please retry in a moment).</p>
          <div className="flex gap-3">
            <button onClick={() => refetchQuote()} className="text-sm text-primary hover:underline">{label('Retry')}</button>
            <button onClick={() => navigate(-1)} className="text-sm text-muted-foreground hover:underline">{label('Go back')}</button>
          </div>
        </div>
      );
    }
    if (quoteFetched && !loadingQuote) {
      return (
        <div className="flex flex-col items-center justify-center py-20 gap-3">
          <p className="text-muted-foreground text-sm">Quote not found or you don't have permission to view it.</p>
          <button onClick={() => navigate(-1)} className="text-sm text-primary hover:underline">Go back</button>
        </div>
      );
    }
  }

  return (
    <div className="space-y-3 pb-14">
      <CalculatorDialog open={calcOpen} onOpenChange={setCalcOpen} />

      {!isNew && !(existingServicesReady && existingMaterialsRawReady && existingReportReady && scopeLineItemsReady && existingAttachmentsReady) && (
        <div role="status" className="rounded-lg border p-3 text-sm text-muted-foreground">
        {t('builder.loadingRecords')}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => safeNavigate('/quotes')} title={t('quotes.backToQuotes')} className="shrink-0 h-8 w-8">
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg font-bold truncate">{isNew ? t('quotes.newQuote') : `${quote.customer_name ? quote.customer_name + ' — ' : ''}${t('quotes.quote')} ${quote.quote_number}`}</h1>
              {!isNew && <QuoteLabelEditor quoteId={id} label={quote.quote_label} onSaved={(label) => setQuote_raw(prev => ({ ...prev, quote_label: label }))} />}
            </div>
            <div className="flex items-center gap-2 mt-1">
              {quote.status === 'Cancelled' ? (
                <div className="px-2 py-1 rounded-md bg-red-100 text-red-800 text-xs font-semibold border border-red-200">
                  {t('builder.cancelledBadge')}
                </div>
              ) : (
                <StatusPill status={quote.status} />
              )}
              {!embedded && quote.lead_id && !quote.is_private_lead && !String(quote.lead_id).startsWith('PL-') && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={openLeadWindow}
                  disabled={leadOpening}
                  data-testid="view-lead"
                  className="gap-1 h-6 px-2 text-xs"
                  title={t('builder.openParentLead')}
                  >
                  <UserCircle className="w-3.5 h-3.5" /> {t('builder.viewLead')}
                </Button>
              )}
              {/* Auto-save indicator */}
              {!isNew && (
                <div className={`text-xs font-medium px-2 py-1 rounded transition-all ${
                  autoSaveStatus === 'saving' ? 'text-amber-600 bg-amber-50' :
                  autoSaveStatus === 'saved' ? 'text-emerald-600 bg-emerald-50' :
                  autoSaveStatus === 'error' ? 'text-red-600 bg-red-50' :
                  'text-slate-400'
                  }`}>
                  {autoSaveStatus === 'saving' && t('builder.saving')}
                  {autoSaveStatus === 'saved' && t('builder.saved')}
                  {autoSaveStatus === 'error' && t('builder.autoSaveFailed')}
                  {autoSaveStatus === 'idle' && hasUnsavedChanges && t('builder.unsavedChanges')}
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="flex gap-1.5 items-center flex-wrap [&_button]:h-8 [&_button]:px-2.5 [&_button]:text-xs [&_button]:gap-1.5">

          {/* New UI: "Customer view". One button. Turning it on opens what the customer would see and
              hides the prices in the editor; they stay hidden after the pop-up is closed, until the
              button is pressed again. */}
          <Button
            type="button"
            variant={hideprices ? 'default' : 'outline'}
            aria-pressed={hideprices}
            data-testid="customer-view-button"
            title={hideprices
              ? 'Customer view is on: prices are hidden on this screen. Click to turn it off and show prices again.'
              : 'See the quote as the customer does. Saves the quote, opens the quotation, and hides the prices on this screen until you turn it off. To send it, use Send.'}
            onClick={async () => {
              if (hideprices) { setHideprices(false); setCustomerViewOpen(false); return; }
              setHideprices(true);
              // The customer's view is drawn from the saved quote, so save any changes first.
              if (!isNew && hasUnsavedChanges) { try { await saveQuote(); } catch { /* shown as it was last saved */ } }
              setCustomerViewOpen(true);
            }}
            className="gap-1.5"
          >
            {hideprices ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {hideprices ? 'Customer view: on' : 'Customer view'}
          </Button>
          {hideprices && !customerViewOpen && (
            <Button type="button" variant="ghost" onClick={() => setCustomerViewOpen(true)} title="Open the customer's view again" data-testid="customer-view-reopen">
              Show it again
            </Button>
          )}

          {/* New UI: Send. The editor's Preview button was replaced by Customer view, which shows no
              buttons, so the sending actions live here. Each opens the Preview screen with the matching
              send window already open; the same send rule as the Preview screen's buttons applies
              (src/lib/quoteSendRules.js). Unsaved changes get the usual save prompt first. */}
          {!isNew && (() => {
            const sendRule = quoteSendBlock({ quote, user, repProfile: salesRepUser, services: serviceItems });
            const sentBefore = ['Sent', 'Sold', 'Sold Paid in Full'].includes(quote.status) || !!quote.last_sent_at;
            const goPreview = (query = '') => {
              const path = `/quote-preview/${id}${query}`;
              if (hasUnsavedChanges) { setPreviewTarget(path); setShowPreviewSaveDialog(true); } else navigate(path);
            };
            return (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className="gap-2" data-testid="send-menu" disabled={saving}>
                    <Send className="w-4 h-4" /> Send <ChevronDown className="w-3.5 h-3.5 opacity-60" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-72">
                  {sendRule.blocked && (
                    <DropdownMenuLabel className="text-xs font-normal text-amber-700" data-testid="send-blocked-reason">
                      Can't send yet: {sendRule.reason}.
                    </DropdownMenuLabel>
                  )}
                  <DropdownMenuItem disabled={sendRule.blocked} onClick={() => goPreview('?send=quote')} className="gap-2" data-testid="send-menu-quote">
                    <Send className="w-4 h-4" /> {sentBefore ? 'Send quote again' : 'Send quote to customer'}
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={sendRule.blocked} onClick={() => goPreview('?send=contract')} className="gap-2" data-testid="send-menu-contract">
                    <FileSignature className="w-4 h-4" /> Send contract to sign
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => goPreview()} className="items-start gap-2" data-testid="send-menu-preview" title="The full Preview screen: French version, documents, signed-contract upload, contract print, links and Outlook drafts.">
                    <Eye className="mt-0.5 w-4 h-4 shrink-0" />
                    <span>Preview screen<span className="block text-[11px] text-muted-foreground">French, documents, signed-contract upload, print, links</span></span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            );
          })()}

          {/* Merge Quotes — hidden for now; set MERGE_QUOTES_ENABLED to true to restore */}
          {MERGE_QUOTES_ENABLED && !isNew && (isAdmin || isSalesRep) && !isSold && (
            <Button variant="outline" onClick={() => setShowMergeDialog(true)} className="gap-2">
              <GitMerge className="w-4 h-4" /> {t('builder.mergeQuotes')}
            </Button>
          )}

          {/* Material AFS Add-On — opens the side panel that manages AFS
              price/credit adjustments and customer add-ons for this quote.
              Shown only on sold parent quotes (an AFS add-on child uses
              "Update AFS"). */}
          {!isNew && !quote.parent_quote_id && isSold && (
            <Button
              onClick={() => setMaterialAfsOpen(true)}
              className="gap-2 rounded-full bg-[#088755] text-white hover:bg-[#088755]/90 shadow-sm"
              title={t('builder.materialAfsTitle')}
              >
              <GitBranch className="w-4 h-4" /> {t('builder.materialAfs')}
            </Button>
          )}

          {/* Update AFS — shown only when viewing an AFS add-on quote, so the
              user can adjust the AFS configuration without going back to the
              original parent quote. */}
          {!isNew && quote.parent_quote_id && quote.renovation_type === 'AFS Add-on' && (
            <AfsUpdateFromAddon addOnQuote={quote} />
          )}

          {/* Alert Materials Complete */}
          {!isNew && (isAdmin || isPOOrderer) && isSold && (
            quote.materials_completion_notified ? (
              <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" /> {t('builder.poNotified')}
              </div>
            ) : (
              <Button
                variant="outline"
                onClick={handleAlertMaterialsComplete}
                disabled={alertingMaterials || !canAlertMaterials}
                className="gap-2 border-amber-300 text-amber-700 hover:bg-amber-50"
                title={!canAlertMaterials ? 'Requires all materials filled + at least one drawing/photo' : t('builder.alertMaterials')}
                >
                {alertingMaterials ? <Loader2 className="w-4 h-4 animate-spin" /> : <BellRing className="w-4 h-4" />}
                {alertingMaterials ? t('builder.notifying') : t('builder.alertMaterials')}
              </Button>
            )
          )}

          {/* Comments */}
          {!isNew && (
            <Button variant="outline" onClick={() => openComments(id, `Quote ${quote.quote_number}`)} className="gap-2">
              <MessageSquare className="w-4 h-4" /> {t('builder.comments')}
            </Button>
          )}

          {/* Job Activity slide-in drawer */}
          {!isNew && (
            <Button variant="outline" onClick={() => setActivityOpen(true)} className="gap-2" title={t('builder.activityTitle')}>
              <History className="w-4 h-4" /> {t('builder.activity')}
            </Button>
          )}

          {/* New UI: the separate Preview button was removed. "Customer view" shows the sheet only;
              sending and the rest of the Preview screen are under the Send button. */}

          {/* Send for Approval — voluntary consultant-initiated review, routes to Approvals → Quote Approvals */}
          {!isNew && !isAdmin && !repRequiresApproval && quote.status !== 'Cancelled' && (quoteApprovalStatus === 'not_required' || quoteApprovalStatus === 'rejected') && (
            <Button variant="outline" onClick={handleRequestApproval} disabled={requestingApproval} className="gap-2">
              {requestingApproval ? <Loader2 className="w-4 h-4 animate-spin" /> : <ClipboardList className="w-4 h-4" />}
              {quoteApprovalStatus === 'rejected' ? t('builder.resubmitReview') : t('builder.sendReview')}
            </Button>
          )}

          {/* More actions dropdown */}
          {!isNew && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="gap-2">
                  <MoreHorizontal className="w-4 h-4" /> {t('builder.more')}
                  {newReplyCount > 0 && <span className="ml-0.5 rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground" title="New replies from the customer">{newReplyCount}</span>}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72">
                <DropdownMenuLabel className="text-xs text-muted-foreground">{t('builder.tools')}</DropdownMenuLabel>
                {(isSalesRep || isAdmin) && !isSold && (
                  <DropdownMenuItem onClick={() => setCalcOpen(true)} className="gap-2">
                    <Calculator className="w-4 h-4" /> {t('builder.calculator')}
                  </DropdownMenuItem>
                )}

                {(isAdmin || isPOOrderer) && (
                  <DropdownMenuItem onClick={() => navigate(`/material-order/${id}`)} className="gap-2">
                    <Package className="w-4 h-4" /> {t('builder.materialList')}
                  </DropdownMenuItem>
                )}
                {(isAdmin || isPOOrderer) && (
                  <DropdownMenuItem onClick={() => navigate(`/rough-materials-advisor?quote=${encodeURIComponent(quote.quote_number)}`)} className="gap-2">
                    <Hammer className="w-4 h-4" /> {t('builder.roughMaterials')}
                  </DropdownMenuItem>
                )}
                {(isAdmin || isPOOrderer) && (
                  <DropdownMenuItem onClick={exportCSV} className="gap-2">
                    <FileDown className="w-4 h-4" /> {t('builder.exportCsv')}
                  </DropdownMenuItem>
                )}
                {(isAdmin || isSalesRep) && !isSold && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel className="text-xs text-muted-foreground">{t('builder.version')}</DropdownMenuLabel>
                    <DropdownMenuItem onClick={() => setShowSaveTemplateDialog(true)} className="gap-2">
                      <FileText className="w-4 h-4" /> {t('builder.saveTemplate')}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => setShowVersionLabelDialog(true)}
                      disabled={savingVersion}
                      className="items-start gap-2"
                      title="Keeps a copy of this quote as it is right now: its details and every service and material line. Use it before a big change, such as removing a room or re-pricing, so you can go back. A version is also saved by itself each time the quote is sent."
                      data-testid="more-save-version"
                    >
                      <GitBranch className="mt-0.5 w-4 h-4 shrink-0" />
                      <span>
                        <span className="block">{t('builder.saveVersion')}</span>
                        <span className="block text-[11px] leading-snug text-muted-foreground">Keep a copy before a big change</span>
                      </span>
                    </DropdownMenuItem>
                  </>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs text-muted-foreground">This quote's records</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => { setToolOpen('emails'); markRepliesSeen(); }} className="items-start gap-2" title="Every email sent to and received from the customer about this quote, with quick replies." data-testid="more-emails">
                  <Mail className="mt-0.5 w-4 h-4 shrink-0" />
                  <span>
                    <span className="block">Emails{newReplyCount > 0 ? ` · ${newReplyCount} new repl${newReplyCount === 1 ? 'y' : 'ies'}` : ''}</span>
                    <span className="block text-[11px] leading-snug text-muted-foreground">Sent and received about this quote</span>
                  </span>
                </DropdownMenuItem>
                {(isAdmin || isSalesRep) && (
                  <DropdownMenuItem onClick={() => setToolOpen('versions')} className="items-start gap-2" title="The saved copies of this quote. Open one to look at it, or restore it. Restoring replaces the quote with that copy and saves at once, so save a version of the current quote first if you may want it back." data-testid="more-versions">
                    <History className="mt-0.5 w-4 h-4 shrink-0" />
                    <span>
                      <span className="block">Version history</span>
                      <span className="block text-[11px] leading-snug text-muted-foreground">Look at or go back to a saved copy</span>
                    </span>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => setToolOpen('ready')} className="items-start gap-2" title="The old Approvals & Dependencies checklist: consultant and customer signatures, sold, hand-typed lines approved, drawing or photo." data-testid="more-ready">
                  <CheckCircle2 className="mt-0.5 w-4 h-4 shrink-0" />
                  <span>
                    <span className="block">Ready to schedule?</span>
                    <span className="block text-[11px] leading-snug text-muted-foreground">Signatures, sold, approvals, drawings</span>
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setToolOpen('history')} className="items-start gap-2" title="The record of hand-typed lines on this quote: who added them, and who approved or rejected them." data-testid="more-history">
                  <ClipboardList className="mt-0.5 w-4 h-4 shrink-0" />
                  <span>
                    <span className="block">{t('builder.section.customHistory')}</span>
                    <span className="block text-[11px] leading-snug text-muted-foreground">Hand-typed lines and their approvals</span>
                  </span>
                </DropdownMenuItem>
                {(user?.role === 'admin' || user?.role === 'finance' || user?.role === 'contract_admin') && quote.status !== 'Cancelled' && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => setShowCancelDialog(true)} className="gap-2 text-red-600 focus:text-red-600">
                      <AlertCircle className="w-4 h-4" /> {t('builder.cancelQuote')}
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {/* Load Template — available on new and existing quotes; loaded
              templates are added to the lines already on the quote. */}
          {!isPOOrderer && !isSold && (
            <Button variant="outline" onClick={() => setShowLoadTemplateDialog(true)} className="gap-2">
              <Upload className="w-4 h-4" /> {t('quotes.loadTemplate')}
            </Button>
          )}

          {isSold && (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-amber-50 border border-amber-200 text-amber-700 text-sm font-medium">
              <Eye className="w-4 h-4" /> {t('quotes.soldMaterialsEditable')}
            </div>
          )}

          {contractLocked && (
            <div
              className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium"
              title={t('builder.contractLockedTitle')}
              >
              <Lock className="w-4 h-4" /> {t('builder.contractLocked')}
            </div>
          )}
        </div>
      </div>

      {/* Section Tab Bar */}
      {!isNew && (
        <QuoteBuilderTabs
          t={t}
          isEstimator={isEstimator}
          isSalesRep={isSalesRep}
          isPOOrderer={isPOOrderer}
          isAdmin={isAdmin}
          activeSection={activeSection}
          onSelect={scrollToSection}
          newReplyCount={newReplyCount}
        />
      )}

      {/* Validation Banner */}
      <ValidationErrorBanner errors={validationErrors} onDismiss={() => setValidationErrors([])} />
      {!isNew && <SoldReviewBanner quote={quote} user={user} onChanged={() => { queryClient.invalidateQueries({ queryKey: ['quote', id] }); window.location.reload(); }} />}

      {/* Quote Approval Banner */}
      <QuoteBuilderApprovalBanners
        isNew={isNew}
        repRequiresApproval={repRequiresApproval}
        quoteApprovalStatus={quoteApprovalStatus}
        requestingApproval={requestingApproval}
        handleRequestApproval={handleRequestApproval}
        isAdmin={isAdmin}
        canApprove={isAdmin || user?.role === 'sales_manager'}
        onDecide={setShowApprovalNotesDialog}
        quote={quote}
        t={t}
        label={label}
      />

      {/* Commission override warning (was on the old Approvals & Dependencies card) */}
      {!isNew && isAdmin && quote.commission_override_by_finance && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-800" data-testid="commission-override-warning">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span><span className="font-semibold">Commission override active.</span> {quote.documentation_notes || 'An admin override was applied.'}</span>
        </div>
      )}

      {/* Pending Custom Items Banner */}
      {hasPendingCustomItems && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-amber-800 text-xs font-medium">
          <span className="text-amber-500 text-base">⚠️</span>
          {t('builder.pendingCustom')}
        </div>
      )}

      {/* Documentation Status Banner */}
      {!isNew && isSold && quote.documentation_status === 'flagged' && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 space-y-2">
          <div className="flex items-center gap-2 text-red-700 font-semibold text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {t('builder.docIncomplete')}
          </div>
          <div className="space-y-1">
          {(() => {
            const reasons = documentationIncompleteReason(existingAttachments, materialItems);
            const map = {
              'missing Drawing/Photo attachment': 'No Drawing or Photo has been uploaded — please attach at least one Drawing or Photo.',
              'material line item missing SKU': "One or more finished material line items are missing a SKU — please add a SKU to each material.",
            };
            const list = reasons.length ? reasons : ['Documentation is incomplete — please review this quote.'];
            return list.map((r, i) => (
              <p key={i} className="text-red-600 text-xs">{map[r] || r}</p>
            ));
          })()}
          </div>
          {isAdmin && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1 border-t border-red-200">
              <div className="flex items-center gap-2">
                <Switch
                  checked={!!quote.commission_override_by_finance}
                  onCheckedChange={async (val) => {
                    const prevOverride = quote.commission_override_by_finance;
                    setQuote(p => ({ ...p, commission_override_by_finance: val }));
                    try {
                      await base44.functions.invoke('updateFinancialFields', {
                        quote_id: id,
                        quote_fields: { commission_override_by_finance: val },
                      });
                      queryClient.invalidateQueries({ queryKey: ['quote', id] });
                      toast.success(val ? 'Commission override enabled by admin' : 'Commission override removed');
                    } catch (e) {
                      setQuote(p => ({ ...p, commission_override_by_finance: prevOverride }));
                      toast.error('Failed to update override', { description: e?.message || 'Unknown error' });
                    }
                  }}
                />
                <Label className="text-sm font-medium text-red-800 cursor-pointer">{t('builder.adminOverride')}</Label>
              </div>
              <Input
                className="text-xs h-8 max-w-xs"
                placeholder={t('builder.overridePlaceholder')}
                value={quote.documentation_notes || ''}
                onChange={e => setQuote(p => ({ ...p, documentation_notes: e.target.value }))}
              />
            </div>
          )}
          {!isAdmin && quote.commission_override_by_finance && (
            <p className="text-emerald-700 text-xs font-medium">{t('builder.adminOverrideApplied')}</p>
          )}
        </div>
      )}
      {!isNew && isSold && quote.documentation_status === 'complete' && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-emerald-700 text-sm font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {t('builder.docComplete')}
        </div>
      )}

      <QuoteBuilderLinkedJobs sourceQuotes={sourceQuotes} childAddOnQuotes={childAddOnQuotes} label={label} />

      {/* Single-column scrolling layout */}
      <div className="space-y-6">

      {/* Quote Details */}
      <div id="section-details" className="scroll-mt-16" />
      <Card className="overflow-hidden" data-tour="quote-details">
        <Collapsible open={detailsOpen} onOpenChange={setDetailsOpen}>
          <CollapsibleTrigger className="w-full px-5 py-3.5 flex items-center justify-between border-b bg-muted/40 hover:bg-muted/60 transition-colors">
            <h3 className="text-[13px] font-semibold text-foreground">{t('builder.section.quoteDetails')}</h3>
            {detailsOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="px-5 pb-4 pt-4 space-y-3">
              <QuoteDetailsFields
                quote={quote}
                setQuote={setQuote}
                report={report}
                setReport={setReport}
                isSold={isSold}
                isAdmin={isAdmin}
                isSalesRep={isSalesRep}
                canEditRep={canEditRep}
                effectiveTaxRates={effectiveTaxRates}
                hasPendingCustomItems={hasPendingCustomItems}
                hasImages={canMarkSoldWithImages(existingAttachments, quote)}
                handleTopCondoToggle={handleTopCondoToggle}
                renoTypes={RENO_TYPES}
                canadianRegions={CANADIAN_REGIONS}
                missingFields={missingFields}
              />

              <div className="mt-3 border-t pt-3" data-tour="customer-section">
                <h4 className="text-[11px] font-semibold mb-2 uppercase tracking-wide text-muted-foreground">{t('builder.section.customerInfo')}</h4>
                <CustomerSection quote={quote} setQuote={setQuote} lead={lead} setLead={setLead} readOnly={isSold && !isAdmin} missingFields={missingFields} />
              </div>
            </div>
          </CollapsibleContent>
        </Collapsible>
      </Card>

      <div id="section-services" className="scroll-mt-16" />
      {/* Services Section */}
      <Card className={`overflow-hidden ${missingFields.has('services') ? 'ring-2 ring-destructive' : ''}`} data-tour="services-section">
        <Collapsible open={servicesOpen} onOpenChange={setServicesOpen}>
          <CollapsibleTrigger className="w-full px-5 py-3.5 flex items-center justify-between border-b bg-muted/40 hover:bg-muted/60 transition-colors">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-md bg-primary/10">
                <Wrench className="w-3.5 h-3.5 text-primary" />
              </div>
              <div className="text-left flex items-baseline gap-2">
                <h3 className="text-base font-semibold">{t('builder.section.services')}</h3>
                <p className="text-xs text-muted-foreground">{t('builder.section.servicesCount', { n: sectionServices.length })} · {activeRenoLabel}{missingFields.has('services') ? t('builder.section.servicesRequired') : ''}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 text-xs h-7"
                onClick={e => { e.stopPropagation(); setShowCatalogPanel(true); }}
              >
                <Eye className="w-3.5 h-3.5" /> {t('builder.viewCatalog')}
              </Button>
              {servicesOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </div>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="px-5 pb-4 pt-4">
              <RenovationMismatchBanner {...catalog.bannerProps} />
              <ServiceLines serviceItems={sectionServices} setServiceItems={setSectionServices} renovationType={activeRenoType} region={quote.region} isSalesRep={isSalesRep} isPOOrderer={isPOOrderer} hidePrices={hideprices} salesRepPriceAdjustment={salesRepUser?.service_price_adjustment_pct || 0} readOnly={isSold && !isAdmin} canBypassApproval={isAdmin || !!salesRepUser?.can_bypass_custom_approval || !!user?.can_bypass_custom_approval} showPriceAdjBadge={user?.role === 'admin' || user?.role === 'finance'} quoteId={quote.id} quoteNumber={quote.quote_number} descriptionPreferences={descriptionPreferences} onOpenCatalog={() => setShowCatalogPanel(true)} currentUserEmail={user?.email || ''} />
            </div>
          </CollapsibleContent>
        </Collapsible>
      </Card>

      <div id="section-materials" className="scroll-mt-16" />
      {/* Materials Section */}
      <Card className="overflow-hidden" data-tour="materials-section">
        <Collapsible open={materialsOpen} onOpenChange={setMaterialsOpen}>
          <CollapsibleTrigger className="w-full px-5 py-3.5 flex items-center justify-between border-b bg-muted/40 hover:bg-muted/60 transition-colors">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-md bg-secondary/10">
                <Hammer className="w-3.5 h-3.5 text-secondary" />
              </div>
              <div className="text-left flex items-baseline gap-2">
                <h3 className="text-base font-semibold">{t('builder.section.materials')}</h3>
                <p className="text-xs text-muted-foreground">{t('builder.section.materialsCount', { n: sectionMaterials.length })} · {activeRenoLabel}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {!isNew && (
                <SendMaterialListButton quoteId={id} quote={quote} hidePrices={hideprices} />
              )}
              {materialsOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </div>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="px-5 pb-4 pt-4">
              <HighMaterialCostBanner totals={totals} />
              {isSalesRep ? (
                <MaterialLines materialItems={sectionMaterials} setMaterialItems={setSectionMaterials} hidePrices={hideprices} quoteId={id} readOnly={false} parentQuote={quote} />
              ) : (
                <Tabs defaultValue="finished">
                  <TabsList className="mb-2 h-8">
                    <TabsTrigger value="finished" className="gap-1.5 text-xs">
                      <Hammer className="w-3.5 h-3.5" /> {t('quotes.finishedMaterials')}
                    </TabsTrigger>
                    <TabsTrigger value="rough" className="gap-2">
                      <Wrench className="w-3.5 h-3.5" /> {t('quotes.roughMaterials')}
                    </TabsTrigger>
                  </TabsList>
                  <TabsContent value="finished" className="mt-0">
                    <MaterialLines materialItems={sectionMaterials} setMaterialItems={setSectionMaterials} hidePrices={hideprices} quoteId={id} readOnly={false} parentQuote={quote} />
                  </TabsContent>
                  <TabsContent value="rough" className="mt-0">
                    {!isNew && <RoughMaterialsTab quoteNumber={quote.quote_number} quoteId={id} customerName={quote.customer_name} />}
                  </TabsContent>
                </Tabs>
              )}
            </div>
          </CollapsibleContent>
        </Collapsible>
      </Card>

      <div id="section-reporting" className="scroll-mt-16" />
      {/* Reporting Section — hidden from sales reps and po orderers */}
      {!isSalesRep && !isPOOrderer && <Card className="overflow-hidden">
        <Collapsible open={reportingOpen} onOpenChange={setReportingOpen}>
          <CollapsibleTrigger className="w-full px-5 py-3.5 flex items-center justify-between border-b bg-muted/40 hover:bg-muted/60 transition-colors">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-md bg-blue-500/10">
                <ClipboardList className="w-3.5 h-3.5 text-blue-600" />
              </div>
              <div className="text-left flex items-baseline gap-2">
                <h3 className="text-base font-semibold">{t('builder.section.reporting')}</h3>
                <p className="text-[11px] text-muted-foreground">{t('builder.section.reportingSub')}</p>
              </div>
            </div>
            {reportingOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="px-3 pb-3 pt-1">
              <ReportingPanel report={report} setReport={setReport} readOnly={isSold && !isAdmin} bookingId={lead?.booking_id || ''} />
            </div>
          </CollapsibleContent>
        </Collapsible>
      </Card>}

      <div id="section-attachments" className="scroll-mt-16" />
      {/* Attachments */}
      <Card className="overflow-hidden">
        <div className="flex items-center gap-2 border-b bg-muted/40 px-5 py-3.5">
          <div className="p-1.5 rounded-md bg-muted">
            <Paperclip className="w-3.5 h-3.5 text-muted-foreground" />
          </div>
          <h3 className="text-base font-semibold">{t('builder.section.attachments')}</h3>
        </div>
        <div className="px-5 pb-5 pt-4">
          <AttachmentsPanel quoteId={id} tempKey={tempKey} />
        </div>
      </Card>

      {/* Renovation Visualizer — admin only */}
      {!isNew && isAdmin && (
        <Card className="px-4 py-2.5">
          <div className="flex items-center gap-2 mb-2">
            <div className="p-1.5 rounded-md bg-muted">
              <Wand2 className="w-3.5 h-3.5 text-muted-foreground" />
            </div>
            <div className="flex items-baseline gap-2">
              <h3 className="text-base font-semibold">{t('builder.section.visualizer')}</h3>
              <p className="text-[11px] text-muted-foreground">{t('builder.section.visualizerSub')}</p>
            </div>
          </div>
          <RenovationVisualizer quoteId={id} customerEmail={quote.customer_email} customerName={quote.customer_name} salesRepName={quote.sales_rep_name} />
        </Card>
      )}

      {/* Drawing Pad */}
      {!isNew && (isAdmin || isConsultant) && (
        <Card className="p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-muted">
                <PenLine className="w-4 h-4 text-muted-foreground" />
              </div>
              <div>
                <h3 className="text-sm font-semibold">{t('builder.section.designSketch')}</h3>
                <p className="text-xs text-muted-foreground">
                      {existingAttachments.find(a => a.attachment_type === 'Drawing')
                        ? t('builder.section.sketchSaved')
                        : t('builder.section.sketchNew')}
                      </p>
              </div>
            </div>
            <Button variant="outline" onClick={() => setDrawingPadOpen(true)} className="gap-2">
              <PenLine className="w-4 h-4" />
              {existingAttachments.find(a => a.attachment_type === 'Drawing') ? t('builder.section.sketchViewEdit') : t('builder.section.sketchOpen')}
            </Button>
          </div>
          {existingAttachments.find(a => a.attachment_type === 'Drawing') && (
            <div className="mt-4">
              <img
                src={existingAttachments.find(a => a.attachment_type === 'Drawing').file_url}
                alt="Saved sketch"
                className="rounded-lg border border-slate-200 max-h-48 object-contain cursor-pointer hover:opacity-90 transition-opacity"
                onClick={() => setDrawingPadOpen(true)}
              />
            </div>
          )}
        </Card>
      )}

      <div id="section-notes" className="scroll-mt-16" />
      {/* Notes */}
      <Card className="px-4 py-2.5">
        <h3 className="text-[13px] font-semibold text-foreground mb-1.5">{t('builder.section.notes')}</h3>
        <Textarea value={quote.notes || ''} onChange={e => setQuote(p => ({ ...p, notes: e.target.value }))} placeholder="Additional notes..." rows={3} className="whitespace-pre-wrap resize-y text-sm" readOnly={isSold && !isAdmin} disabled={isSold && !isAdmin} />
      </Card>

      {/* After Sold Notes — only visible once quote is Sold */}
      {isSold && (
        <Card className="px-4 py-2.5 border-amber-200 bg-amber-50/30">
          <h3 className="text-[13px] font-semibold text-foreground mb-1">{t('builder.section.afterSold')}</h3>
          <p className="text-[11px] text-muted-foreground mb-2">{t('builder.section.afterSoldSub')}</p>
          <Textarea
            value={quote.after_sold_notes || ''}
            onChange={e => setQuote(p => ({ ...p, after_sold_notes: e.target.value }))}
            placeholder={t('builder.section.afterSoldPlaceholder')}
            rows={3}
            className="whitespace-pre-wrap resize-y text-sm"
            className="whitespace-pre-wrap resize-y"
          />
        </Card>
      )}

      {/* Contract Value Lock — original / approved changes / credits / revised.
          New UI: only shown once the value is locked, or to admin / finance / contract admin when the
          quote can be locked (sold, customer signed, or signed contract uploaded), so "Lock now" stays reachable. */}
      {!isNew && (contractLock || (isAdmin && (isSold || !!quote.customer_signature || !!quote.signed_contract_url))) && (
        <ContractValueLockPanel
          quote={quote}
          lock={contractLock}
          childAddOnQuotes={childAddOnQuotes}
          canManage={isAdmin}
          isAdmin={user?.role === 'admin'}
          onChanged={() => {
            queryClient.invalidateQueries({ queryKey: ['contractValueLock', id] });
            queryClient.invalidateQueries({ queryKey: ['quote', id] });
          }}
        />
      )}

      {/* Summary & Calculations */}
      {!isSalesRep && !isPOOrderer && (
        <>
          <Card className="px-4 py-2.5">
            <h3 className="text-[13px] font-semibold text-foreground mb-2">{t('builder.section.summary')}</h3>
            <CalculationsPanel totals={totals} quote={quote} setQuote={setQuote} report={report} serviceItems={serviceItems} setServiceItems={setServiceItems} readOnly={isSold && !isAdmin} hidePrices={hideprices} isAdmin={isAdmin} />
          </Card>
          {!isEstimator && (
          <Card className="px-4 py-2.5">
            <h3 className="text-[13px] font-semibold text-foreground mb-2">{t('builder.section.commission')}</h3>
            <CommissionPanel quote={{ ...quote, subtotal: totals.subtotal, total: totals.total }} serviceItems={serviceItems} materialItems={materialItems} />
          </Card>
          )}
        </>
      )}
      {isSalesRep && (
        <Card className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3">
          <h3 className="text-sm font-semibold text-foreground">{t('builder.section.quoteSummary')}</h3>
          <div className="min-w-0 flex-1"><SalesRepQuoteSummary totals={totals} commission={commission} quote={quote} setQuote={setQuote} setServiceItems={setServiceItems} readOnly={isSold && !isAdmin} hidePrices={hideprices} /></div>
          {!isNew && (
            <div className="mt-4">
              <QuoteEngagementWidget quoteId={id} quote={quote} quoteStatus={quote.status} quoteSentDate={quote.updated_date} />
            </div>
          )}
        </Card>
      )}

      </div>{/* end single-column layout */}

      {/* Compact sticky summary — totals and Save stay in reach while editing lines */}
      {!isPOOrderer && (
        <div className={`hidden lg:flex sticky bottom-0 z-30 ${embedded ? '-mx-4 px-4 sm:-mx-5 sm:px-5' : '-mx-8 px-8'} py-1.5 items-center justify-between gap-4 border-t bg-background/95 backdrop-blur`}>
          {/* Totals stay hidden while Client View is on, like the rest of the prices */}
          {!hideprices && (
            <div className="flex items-center gap-4 text-xs">
              <div className="flex items-baseline gap-1.5">
                <span className="text-muted-foreground">{label('Subtotal')}</span>
                <span className="font-medium">{formatCurrency(totals.subtotal)}</span>
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-muted-foreground">{label('Tax')}</span>
                <span className="font-medium">{formatCurrency(resolveQuoteTax(quote, totals.taxAmount, totals.subtotal))}</span>
              </div>
              <div className="flex items-baseline gap-1.5 border-l pl-3">
                <span className="font-semibold">{label('Total')}</span>
                <span className="font-bold text-primary text-sm">{formatCurrency(resolveQuoteTotal(quote, totals.total))}</span>
              </div>
            </div>
          )}
          <div className="flex items-center gap-3">
            <QuoteStillNeeded {...quoteRequirements({ quote, report, serviceItems, attachments: existingAttachments, incompatMessage: catalog.incompatBlockMessage })} openSignal={needOpen} />
            <span className="text-[11px] text-muted-foreground">
              {hasUnsavedChanges ? t('builder.unsavedChanges') : t('builder.allSaved')}
            </span>
            <Button data-tour="save-quote-btn" size="sm" className="gap-1.5" onClick={() => saveQuote()} disabled={saving}>
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              {saving ? t('common.saving') : t('quotes.saveQuote')}
            </Button>
          </div>
        </div>
      )}

      {/* New UI: what the customer would see, opened by the Customer view button */}
      <CustomerViewDialog open={customerViewOpen} onClose={() => setCustomerViewOpen(false)} quoteId={isNew ? null : id} />

      {/* New UI: records opened from the More menu */}
      {!isNew && (
        <Dialog open={!!toolOpen} onOpenChange={(o) => { if (!o) setToolOpen(null); }}>
          <DialogContent className="max-h-[88vh] w-[96vw] max-w-5xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {toolOpen === 'emails' ? 'Emails about this quote' : toolOpen === 'versions' ? 'Version history' : toolOpen === 'ready' ? 'Ready to schedule?' : t('builder.section.customHistory')}
              </DialogTitle>
              <DialogDescription>
                {toolOpen === 'emails' && 'Everything sent to and received from the customer about this quote.'}
                {toolOpen === 'versions' && 'Saved copies of this quote. Restoring one replaces the current quote with that copy and saves at once.'}
                {toolOpen === 'history' && 'Hand-typed lines on this quote, and who approved or rejected them.'}
                {toolOpen === 'ready' && 'What this job still needs before it can be scheduled.'}
              </DialogDescription>
            </DialogHeader>
            {toolOpen === 'ready' && <ApprovalsPanel quote={quote} serviceItems={serviceItems} existingAttachments={existingAttachments} isAdmin={isAdmin} />}
            {toolOpen === 'emails' && <QuoteEmailChain quoteId={id} quoteNumber={quote.quote_number} quoteRecord={quoteRecord} />}
            {toolOpen === 'versions' && (
              <div className="space-y-3">
                {!isSold && (
                  <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setShowVersionLabelDialog(true)} disabled={savingVersion}>
                    <GitBranch className="w-3.5 h-3.5" /> {t('builder.saveVersion')}
                  </Button>
                )}
                <QuoteVersionHistory quoteId={id} quote={quote} onRestore={(snap) => { setToolOpen(null); handleRestore(snap); }} />
              </div>
            )}
            {toolOpen === 'history' && (
              <div className="space-y-4">
                <QuoteActivityPanel quoteId={id} />
                {isAdmin && (
                  <div className="border-t pt-3">
                    <p className="mb-2 text-sm font-semibold">{t('builder.section.activityLog')}</p>
                    <QuoteActivityLog quoteId={id} />
                  </div>
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>
      )}

      {/* Template Dialogs */}
      <SaveTemplateDialog
        isOpen={showSaveTemplateDialog}
        onClose={() => setShowSaveTemplateDialog(false)}
        quote={quote}
        serviceLines={serviceItems}
        materialLines={materialItems}
      />
      <LoadTemplateDialog
        isOpen={showLoadTemplateDialog}
        onClose={() => setShowLoadTemplateDialog(false)}
        renovationType={activeRenoType}
        onLoad={handleLoadTemplate}
      />
      
      <ServiceCatalogDialog
        open={showServiceCatalog}
        onOpenChange={setShowServiceCatalog}
        renovationType={activeRenoType}
        onAddService={(serviceData) => {
          setSectionServices(prev => [...prev, { ...serviceData, _key: `catalog-${Date.now()}` }]);
        }}
      />

      {/* Drawing Pad Dialog */}
      <DrawingPad
        open={drawingPadOpen}
        onClose={() => setDrawingPadOpen(false)}
        initialSketchUrl={existingAttachments.find(a => a.attachment_type === 'Drawing')?.file_url || null}
        customerEmail={quote.customer_email}
        customerName={quote.customer_name}
        onSave={async (fileUrl, notes) => {
          await base44.entities.QuoteAttachment.create({
            quote_id: id,
            file_name: `sketch-${Date.now()}.png`,
            file_url: fileUrl,
            file_type: 'image/png',
            attachment_type: 'Drawing',
            ...(notes ? { description: notes } : {}),
          });
          queryClient.invalidateQueries({ queryKey: ['attachments', id] });
        }}
      />

      {/* Save Version dialog */}
      <SaveVersionDialog
        open={showVersionLabelDialog}
        onOpenChange={setShowVersionLabelDialog}
        label={versionLabel}
        onLabelChange={setVersionLabel}
        onSave={() => saveVersion(versionLabel)}
        saving={savingVersion}
      />

      {/* Approval Notes Dialog */}
      <Dialog open={!!showApprovalNotesDialog} onOpenChange={() => setShowApprovalNotesDialog(false)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{showApprovalNotesDialog === 'approve' ? t('builder.dlg.approveTitle') : t('builder.dlg.rejectTitle')}</DialogTitle>
            <DialogDescription>
              {showApprovalNotesDialog === 'approve'
                ? t('builder.dlg.approveDesc')
                : t('builder.dlg.rejectDesc')}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground">{t('builder.dlg.notes')}</Label>
            <Textarea
              placeholder={t('builder.dlg.notesPlaceholder')}
              value={approvalNotes}
              onChange={e => setApprovalNotes(e.target.value)}
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowApprovalNotesDialog(false)}>{t('common.cancel')}</Button>
            <Button
              className={showApprovalNotesDialog === 'approve' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-destructive hover:bg-destructive/90'}
              onClick={() => handleApproveQuote(showApprovalNotesDialog === 'approve')}
            >
              {showApprovalNotesDialog === 'approve' ? t('builder.dlg.approve') : t('builder.dlg.reject')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Unsaved changes dialog */}
      <AlertDialog open={showLeaveDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('builder.dlg.leaveTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('builder.dlg.leaveDesc')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col sm:flex-row gap-2">
            <AlertDialogCancel onClick={() => { setShowLeaveDialog(false); setPendingNavigation(null); }}>{t('builder.dlg.stay')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                setShowLeaveDialog(false);
                setHasUnsavedChanges(false);
                hasEditsRef.current = false;
                const dest = pendingNavigation;
                setPendingNavigation(null);
                if (dest === -1) navigate(-1);
                else if (dest) navigate(dest);
              }}
            >
              {t('builder.dlg.exitNoSave')}
            </AlertDialogAction>
            <AlertDialogAction
              onClick={async () => {
                setShowLeaveDialog(false);
                const dest = pendingNavigation;
                setPendingNavigation(null);
                const saved = await saveQuote();
                if (saved) {
                  if (dest === -1) navigate(-1);
                  else if (dest) navigate(dest);
                }
              }}
            >
              {t('builder.dlg.saveExit')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Strata Permit Dialog (top condo toggle) */}
      <AlertDialog open={showStrataDialogTop} onOpenChange={setShowStrataDialogTop}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>{label('Strata Permit Required?')}</AlertDialogTitle>
            <AlertDialogDescription>
              {label('Does the strata require permits for this renovation?')}
              <br /><br />
              {label('If yes, a General Permit service item will be added automatically.')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setShowStrataDialogTop(false)}>{label('No — Skip')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setSectionServices(prev => {
                  const alreadyExists = prev.some(s => s._is_strata_permit);
                  if (alreadyExists) return prev;
                  return [...prev, { ...GENERAL_PERMIT_ITEM_TOP, _key: `general-permit-${Date.now()}` }];
                });
                setQuote(p => ({ ...p, permit_enabled: true }));
                setShowStrataDialogTop(false);
              }}
            >
              {label('Yes — Add General Permit')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Cancel Quote Dialog */}
      {!isNew && (
        <CancelQuoteDialog
          open={showCancelDialog}
          onOpenChange={setShowCancelDialog}
          quoteId={id}
          quoteNumber={quote.quote_number}
          onCancellationComplete={() => {
            queryClient.invalidateQueries({ queryKey: ['quote', id] });
            setQuote_raw(prev => ({ ...prev, status: 'Cancelled', is_active: false }));
            toast.success('Quote cancelled successfully');
          }}
        />
      )}

      {/* Preview Save Prompt */}
      <AlertDialog open={showPreviewSaveDialog} onOpenChange={setShowPreviewSaveDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('builder.dlg.previewSaveTitle')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('builder.dlg.previewSaveDesc')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-col sm:flex-row gap-2">
            <AlertDialogCancel onClick={() => setShowPreviewSaveDialog(false)}>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-secondary text-secondary-foreground hover:bg-secondary/80"
              onClick={() => { setShowPreviewSaveDialog(false); navigate(previewTarget || `/quote-preview/${id}`); }}
            >
              {t('builder.dlg.previewNoSave')}
            </AlertDialogAction>
            <AlertDialogAction
              onClick={async () => {
                setShowPreviewSaveDialog(false);
                const saved = await saveQuote();
                if (saved) navigate(previewTarget || `/quote-preview/${id}`);
              }}
            >
              {t('builder.dlg.savePreview')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Catalog Overview Dialog */}
      <QuoteCatalog
        open={showCatalogPanel} onOpenChange={setShowCatalogPanel} quote={quote} serviceItems={serviceItems}
        renovationType={activeRenoType} existingLines={sectionServices}
        incompatibleLines={catalog.incompatibleLines.filter((line) => sectionOf(line) === activeRenoSectionId)}
        onAdd={addCatalogLinesToSection}
        hidePrices={hideprices} isSold={isSold} isAdmin={isAdmin}
        adjustmentPct={salesRepUser?.service_price_adjustment_pct || 0} catalog={catalog}
      />

      {/* Merge Quotes Dialog */}
      <MergeQuotesDialog
        open={showMergeDialog}
        onOpenChange={setShowMergeDialog}
        quotes={allMergeableQuotes}
      />

      {/* Sticky save bar — visible on mobile/tablet where right column is hidden */}
      {!isPOOrderer && (
        <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-background/95 backdrop-blur border-t px-4 py-3 flex justify-between items-center gap-3">
          <span className="flex flex-col items-start gap-1 text-xs text-muted-foreground">
            <QuoteStillNeeded {...quoteRequirements({ quote, report, serviceItems, attachments: existingAttachments, incompatMessage: catalog.incompatBlockMessage })} openSignal={needOpen} />
            {hasUnsavedChanges ? t('builder.unsavedChanges') : t('builder.allSaved')}
          </span>
          <Button onClick={() => saveQuote()} disabled={saving} className="gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {saving ? t('common.saving') : t('quotes.saveQuote')}
          </Button>
        </div>
      )}

      {!isNew && (
        <JobActivityDrawer quoteId={id} quote={quote} open={activityOpen} onOpenChange={setActivityOpen} />
      )}

      {viewLead && (
        <Suspense fallback={null}>
          <LeadDetailDialog
            lead={viewLead}
            open={!!viewLead}
            onClose={closeLeadWindow}
            currentUser={user}
            onLeadUpdate={async () => {
              try { const updated = await base44.entities.Lead.get(viewLead.id); if (updated) setViewLead(updated); } catch { /* keep what is shown */ }
            }}
            allLeads={[]}
          />
        </Suspense>
      )}

      {!isNew && !quote.parent_quote_id && (
        <MaterialAfsSidePanel
          open={materialAfsOpen}
          onClose={() => setMaterialAfsOpen(false)}
          onSaved={() => setMaterialAfsOpen(false)}
          quoteId={id}
          parentQuote={quote}
          sourceMaterialItems={existingMaterials}
          addonId={afsAddonId}
        />
      )}
    </div>
  );
}