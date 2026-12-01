import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { useCommentSidebar } from '@/lib/CommentSidebarContext';
import { Loader2, ChevronsDownUp, ChevronsUpDown, X, BookOpen, FileText } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import MaterialsPOTracker from '@/components/scheduling/tree/MaterialsPOTracker';
import SchedulingExportButton from '@/components/scheduling/tree/SchedulingExportButton';
import { getAddOnType } from '@/lib/quoteUtils';
import { quotesByIdMap, buildChildQuotesByParent } from '@/lib/purchasingAddOnLink';
import { buildAfsQuotesByParent, isAfsQuote } from '@/lib/jobAfsRollup';
import { computeP1VerifiedMap } from '@/lib/p1Verified';
import { useSchedulingReports } from '@/lib/schedulingReports';
import { computeArchivedSet } from '@/lib/jobArchived';
import { getPurchasingStage, getJobTerritory } from '@/lib/purchasingChecklist';
import {
  getProgressPct, getEarliestTradeStart,
} from '@/components/pm/tree/pmTree';
import {
  buildSchedulingTree, parseNodeKey, getStartWeek, daysUntilStart,
  getSchedulingStatus, hasSchedulingConflict, hasUnassignedTrades, SCHED_NEXT_6,
} from './schedulingTree';
import { getConflictReasons } from '@/lib/schedulingCascade';
import { getReadinessBlockers } from '@/lib/schedulingReadiness';
import SchedulingTreeFilters from './SchedulingTreeFilters';
import SchedulingTree from './SchedulingTree';
import SchedulingJobWorkspace from './SchedulingJobWorkspace';
import SavedViewsBar from './SavedViewsBar';
import DailyBriefingOverview from '@/components/scheduling/DailyBriefingOverview';
import ComplianceDocumentsCard from '@/components/scheduling/ComplianceDocumentsCard';
import SchedulingHubHeader from '@/components/scheduling/SchedulingHubHeader';
import RescheduleAlertsBanner from '@/components/scheduling/RescheduleAlertsBanner';
import ScopeSlidePanel from '@/components/scheduling/ScopeSlidePanel';
import JobDetailDrawer from '@/components/scheduling/JobDetailDrawer';
import SendScopeDialog from '@/components/quote/SendScopeDialog';
import { buildGeneralLabourScopeHtml } from '@/lib/buildGeneralLabourScope';
import BulkActionBar from './BulkActionBar';
import SchedulingHubManual from './SchedulingHubManual';
import ConflictResolutionPanel from './ConflictResolutionPanel';
import NeedsActionPanel from '@/components/scheduling/NeedsActionPanel';
import { weekBucketToMonday } from './schedulingTree';
import ArchiveJobDialog from '@/components/scheduling/tree/ArchiveJobDialog';
import { ArchiveRestore } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { CheckSquare } from 'lucide-react';
import { useAllUsers } from '@/lib/useAllUsers';

const SEL_KEY = 'scheduling-tree-selected';
const SEARCH_KEY = 'schedulingSearch';

// "Lori" / "Olivia" label used for a scheduler's first name in the hub.
const firstLabel = (name) => {
  const f = String(name || '').trim().split(/[\s._@-]+/)[0];
  return f ? f.charAt(0).toUpperCase() + f.slice(1) : '';
};

export default function SchedulingTreeHub() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { openComments } = useCommentSidebar();
  const navigate = useNavigate();
  const isScheduling = user?.role === 'scheduling' || user?.role === 'data_admin';
  const assignedDistricts = user?.assigned_districts || [];
  // Lori can widen her hub to every district from the district selector. The
  // toggle is only offered to her; everyone else keeps their district scope.
  const userFirstName = String(user?.full_name || user?.email || '').trim().split(/[\s._@-]+/)[0].toLowerCase();
  const canViewAllDistricts = isScheduling && userFirstName === 'lori';
  const [allDistricts, setAllDistricts] = useState(false);

  // Data — stagger to avoid rate-limit bursts (mirrors the previous hub).
  const { data: quotes = [], isLoading } = useQuery({
    queryKey: ['scheduling-quotes'],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full', 'Merged', 'Cancelled'] } }, '-updated_date', 2000),
    staleTime: 120000, refetchOnWindowFocus: false,
  });
  const [fetchStage, setFetchStage] = useState(0);
  // Stagger secondary queries (reports, material lines, material orders) so
  // they don't all fire at once and hit the app rate limit. fetchStage must NOT
  // be in the dependency array: setFetchStage(1) triggers a re-render, and if
  // fetchStage were a dep the effect cleanup would run before the stage-2/3
  // timeouts fire — leaving fetchStage stuck at 1 so the online-material query
  // (enabled: fetchStage >= 2) never loads and every Ready-to-Schedule job gets
  // downgraded to Needs Action because onlineLinesLoaded stays false.
  useEffect(() => {
    if (quotes.length > 0 && fetchStage === 0) {
      setFetchStage(1);
      const t = setTimeout(() => setFetchStage(2), 350);
      const t2 = setTimeout(() => setFetchStage(3), 700);
      return () => { clearTimeout(t); clearTimeout(t2); };
    }
  }, [quotes.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reports are read for the Hub's own quote ids and paged to the end, so a
  // report beyond a fixed page can no longer hide a verified Payment 1.
  const schedulingQuoteIds = useMemo(() => quotes.map(q => q.id), [quotes]);
  const { data: quoteReports = [] } = useSchedulingReports(schedulingQuoteIds, { enabled: fetchStage >= 1 });
  const { data: baseMaterialLineItems = [] } = useQuery({
    queryKey: ['scheduling-material-line-items'],
    queryFn: () => base44.entities.MaterialLineItem.list(null, 2000),
    enabled: fetchStage >= 2, staleTime: 120000, refetchOnWindowFocus: false,
  });
  // Recent Online lines (and the ETAs purchasing enters on them) can fall outside
  // the page above. Load every Online line separately — it is a small set —
  // and merge by id.
  const { data: onlineMaterialLineItems = [], isSuccess: onlineLinesLoaded } = useQuery({
    queryKey: ['scheduling-online-material-line-items'],
    queryFn: () => base44.entities.MaterialLineItem.filter({ source: 'Online' }, '-updated_date', 1000),
    enabled: fetchStage >= 2, staleTime: 60000, refetchOnWindowFocus: false,
  });
  const materialLineItems = useMemo(() => {
    const byId = new Map(baseMaterialLineItems.map(m => [m.id, m]));
    onlineMaterialLineItems.forEach(m => byId.set(m.id, m));
    return Array.from(byId.values());
  }, [baseMaterialLineItems, onlineMaterialLineItems]);
  const { data: materialOrders = [] } = useQuery({
    queryKey: ['scheduling-material-orders'],
    queryFn: () => base44.entities.MaterialOrder.list(null, 500),
    enabled: fetchStage >= 3, staleTime: 120000, refetchOnWindowFocus: false,
  });
  // Subcontractors query removed (was enabled: false — never loaded).
  // labourContractors below is always [] — SendScopeDialog loads its own
  // contractors when showAllContractors is true.
  const subcontractors = [];

  // Scheduling coordinators (Lori, Olivia) own specific districts via
  // `assigned_districts` on their user profile. Map each district to the
  // owning scheduler's first name so each job can show a Lori/Olivia label.
  // useAllUsers goes through the service-role `listAllUsers` helper, so the
  // map populates for scheduling-role users too (the built-in User entity is
  // RLS-restricted to each user's own record for non-admins).
  const { data: allUsers = [] } = useAllUsers(null, { enabled: true });
  const SCHEDULER_NAMES = new Set(['lori', 'olivia']);
  const schedulerByDistrict = useMemo(() => {
    const m = {};
    const norm = (v) => String(v ?? '').trim().toLowerCase();
    allUsers.forEach((u) => {
      if ((u.role || '').toLowerCase() !== 'scheduling') return;
      const firstName = norm((u.full_name || '').split(/[\s._@-]+/)[0] || '');
      if (!SCHEDULER_NAMES.has(firstName)) return;
      const districts = Array.isArray(u.assigned_districts) ? u.assigned_districts : (u.data?.assigned_districts || []);
      districts.forEach((d) => { const dn = norm(d); if (dn) m[dn] = firstName.charAt(0).toUpperCase() + firstName.slice(1); });
    });
    return m;
  }, [allUsers]);

  // Scheduler reassignments made in this hub override the district-derived owner.
  const { data: schedulerAssignmentsList = [] } = useQuery({
    queryKey: ['scheduling-owner-overrides'],
    queryFn: () => base44.entities.JobSchedulerAssignment.list(null, 2000),
    staleTime: 60000, refetchOnWindowFocus: false,
  });
  const schedulerAssignments = useMemo(() => {
    const m = {};
    schedulerAssignmentsList.forEach(a => { if (a.quote_id) m[a.quote_id] = a; });
    return m;
  }, [schedulerAssignmentsList]);
  // Every scheduling coordinator a job can be reassigned to.
  const schedulers = useMemo(() => allUsers
    .filter(u => String(u.role || '').toLowerCase() === 'scheduling')
    .map(u => ({ email: String(u.email || '').toLowerCase(), name: u.full_name || u.email || '' }))
    .filter(s => s.email)
    .sort((a, b) => a.name.localeCompare(b.name)), [allUsers]);

  // Store → district lookup. Quotes created from leads without a district fall
  // back to their store's district so district filtering still places them.
  const { data: storeCatalog = [] } = useQuery({
    queryKey: ['scheduling-store-districts'],
    queryFn: () => base44.entities.StoreCatalog.list(null, 1000),
    staleTime: 300000, refetchOnWindowFocus: false,
  });
  const districtByStore = useMemo(() => {
    const m = {};
    storeCatalog.forEach(s => { if (s.store_number && s.district) m[String(s.store_number)] = String(s.district); });
    return m;
  }, [storeCatalog]);

  // Maps
  // Single consolidated pass over quoteReports — builds reportMap, payment1ByQuote,
  // payment2ByQuote, and paymentUrgencyByQuote in one iteration instead of four
  // separate O(n) passes over the 3,000-row report list. Uses quotesByIdAll for
  // O(1) quote lookups (replacing O(n) quotes.find() inside the urgency loop).
  const quotesByIdAll = useMemo(() => { const m = {}; quotes.forEach(q => { m[q.id] = q; }); return m; }, [quotes]);
  const { reportMap, payment1ByQuote, payment2ByQuote, paymentUrgencyByQuote } = useMemo(() => {
    const rm = {}, p1 = {}, p2 = {}, urg = {};
    const now = Date.now();
    quoteReports.forEach(r => {
      if (!r.quote_id) return;
      rm[r.quote_id] = r;
      if (r.payment_1_date) p1[r.quote_id] = r.payment_1_date;
      if (r.payment_2_date && r.payment_2_verified) p2[r.quote_id] = r.payment_2_date;
      if (r.payment_1_verified) {
        const sentAt = r.payment_1_email_sent_at || r.payment_1_date;
        if (sentAt) {
          const days = Math.floor((now - new Date(sentAt).getTime()) / 86400000);
          const q = quotesByIdAll[r.quote_id];
          if (q) {
            const hasStart = q.trade_start_dates && Object.values(q.trade_start_dates).some(v => v);
            if (days >= 60 && !hasStart) urg[r.quote_id] = { days, label: 'CRITICAL', emoji: '🚨', color: 'bg-red-100 text-red-800 border-red-300' };
            else if (days >= 30 && !hasStart) urg[r.quote_id] = { days, label: 'Urgent', emoji: '🔴', color: 'bg-orange-100 text-orange-800 border-orange-300' };
          }
        }
      }
    });
    return { reportMap: rm, payment1ByQuote: p1, payment2ByQuote: p2, paymentUrgencyByQuote: urg };
  }, [quoteReports, quotesByIdAll]);
  // Resolve a line item's owning quote. Most line items carry quote_id directly,
  // but materials added directly on a Purchase Order only carry
  // material_order_id — and some POs link to their quote via order_number ===
  // quote_number rather than quote_id. Attribute those PO-linked line items back
  // to their job so the Scheduling Hub's ETA / materials views see them.
  const quoteIdByNumber = useMemo(() => { const m = {}; quotes.forEach(q => { if (q.quote_number) m[q.quote_number] = q.id; }); return m; }, [quotes]);
  const quoteIdByOrderId = useMemo(() => {
    const m = {};
    materialOrders.forEach(o => {
      if (o.quote_id) { m[o.id] = o.quote_id; return; }
      if (o.order_number && quoteIdByNumber[o.order_number]) m[o.id] = quoteIdByNumber[o.order_number];
    });
    return m;
  }, [materialOrders, quoteIdByNumber]);
  // Whether a MaterialOrder's PO email has been sent — used to mark a job's PO
  // materials as sent without requiring a per-line po_sent_date on every item.
  const poSentByOrderId = useMemo(() => {
    const m = {};
    materialOrders.forEach(o => { if (o.id) m[o.id] = !!o.po_email_sent_date; });
    return m;
  }, [materialOrders]);
  // Per-quote required + delivered material counts via aggregate, so the
  // sent-material badge renders on every job card — not only the jobs whose
  // lines happen to fall inside the 2,000-row list page above. A material
  // counts as delivered when it has a per-line po_sent_date, the contractor
  // confirmed receipt, its online order reached Delivered, OR its parent
  // MaterialOrder was emailed a PO (po_email_sent_date) — matching the
  // tree-row badge logic. The query is restricted to sold quote ids so the
  // result stays well under the aggregate row limit.
  const soldQuoteIds = useMemo(() => quotes.filter(q => q.status === 'Sold' || q.status === 'Sold Paid in Full').map(q => q.id), [quotes]);
  const sentMoIds = useMemo(() => Object.keys(poSentByOrderId).filter(id => poSentByOrderId[id]), [poSentByOrderId]);
  const { data: requiredByQuoteAgg = [] } = useQuery({
    queryKey: ['scheduling-material-required-agg', soldQuoteIds.length],
    queryFn: () => base44.entities.MaterialLineItem.aggregate({
      query: { quote_id: { $in: soldQuoteIds }, material: { $exists: true }, is_optional: { $ne: true } },
      groupBy: 'quote_id', count: true, limit: 1000,
    }),
    enabled: fetchStage >= 3 && soldQuoteIds.length > 0, staleTime: 120000, refetchOnWindowFocus: false,
  });
  const { data: deliveredByQuoteAgg = [] } = useQuery({
    queryKey: ['scheduling-material-delivered-agg', soldQuoteIds.length, sentMoIds.length],
    queryFn: () => base44.entities.MaterialLineItem.aggregate({
      query: {
        quote_id: { $in: soldQuoteIds },
        material: { $exists: true }, is_optional: { $ne: true },
        $or: [
          { po_sent_date: { $exists: true } },
          { received_on_site: true },
          { online_order_status: 'Delivered' },
          ...(sentMoIds.length > 0 ? [{ material_order_id: { $in: sentMoIds } }] : []),
        ],
      },
      groupBy: 'quote_id', count: true, limit: 1000,
    }),
    enabled: fetchStage >= 3 && soldQuoteIds.length > 0, staleTime: 120000, refetchOnWindowFocus: false,
  });
  const materialsProgressByQuote = useMemo(() => {
    const m = {};
    const reqRows = Array.isArray(requiredByQuoteAgg) ? requiredByQuoteAgg : (requiredByQuoteAgg?.rows || []);
    const delRows = Array.isArray(deliveredByQuoteAgg) ? deliveredByQuoteAgg : (deliveredByQuoteAgg?.rows || []);
    reqRows.forEach(r => { if (r.quote_id) m[r.quote_id] = { required: r.count || 0, delivered: 0 }; });
    delRows.forEach(r => { if (r.quote_id && m[r.quote_id]) m[r.quote_id].delivered = r.count || 0; });
    return m;
  }, [requiredByQuoteAgg, deliveredByQuoteAgg]);
  // materialOrdersById — O(1) lookup for poOrderedByQuote (replaces O(n) find() inside loop).
  const materialOrdersById = useMemo(() => { const m = {}; materialOrders.forEach(o => { m[o.id] = o; }); return m; }, [materialOrders]);
  // Single consolidated pass over materialLineItems — builds itemsByQuote,
  // materialEtaByQuote, and poOrderedByQuote in one iteration instead of three
  // separate O(n) passes over the 2,000+ row material list. Uses materialOrdersById
  // for O(1) order lookups (replacing O(n) materialOrders.find() inside the loop).
  const { itemsByQuote, materialEtaByQuote, poOrderedByQuote } = useMemo(() => {
    const ibq = {}, eta = {}, po = {};
    materialLineItems.forEach(item => {
      const qid = item.quote_id || (item.material_order_id ? quoteIdByOrderId[item.material_order_id] : null);
      if (qid) (ibq[qid] = ibq[qid] || []).push(item);
      if (item.source === 'Online' && qid) {
        if (!eta[qid]) eta[qid] = { total: 0, withEta: 0, delivered: 0 };
        eta[qid].total++;
        if (item.eta) {
          eta[qid].withEta++;
          const d = String(item.eta).slice(0, 10);
          const s = eta[qid];
          if (!s.earliest || d < s.earliest) s.earliest = d;
          if (!s.latest || d > s.latest) s.latest = d;
        }
        if (item.online_order_status === 'Delivered') eta[qid].delivered++;
      }
      if (item.quote_id && item.material_order_id) {
        const mo = materialOrdersById[item.material_order_id];
        if (mo) {
          const d = [mo.finished_vendor_order_date, mo.rough_vendor_order_date].filter(Boolean).sort()[0];
          if (d) po[item.quote_id] = d;
        }
      }
    });
    return { itemsByQuote: ibq, materialEtaByQuote: eta, poOrderedByQuote: po };
  }, [materialLineItems, quoteIdByOrderId, materialOrdersById]);
  const payment1VerifiedByQuote = useMemo(() => computeP1VerifiedMap(quotes, quoteReports), [quotes, quoteReports]);
  // includeManual: a manual archive only hides the job from this hub's active
  // tree — everywhere else in the OS the job stays live.
  const archivedSet = useMemo(() => computeArchivedSet(quotes, quoteReports, { includeManual: true }), [quotes, quoteReports]);
  const completedSet = useMemo(() => {
    const s = new Set();
    quotes.forEach(q => { if (q.status === 'Sold Paid in Full' || reportMap[q.id]?.payment_3_verified) s.add(q.id); });
    return s;
  }, [quotes, reportMap]);

  // Sold, active jobs only (archived excluded from the tree).
  const soldQuotes = useMemo(
    () => quotes.filter(q => (q.status === 'Sold' || q.status === 'Sold Paid in Full') && q.is_active !== false && !archivedSet.has(q.id)),
    [quotes, archivedSet]
  );
  const archivedQuotes = useMemo(
    () => quotes.filter(q => (q.status === 'Sold' || q.status === 'Sold Paid in Full') && archivedSet.has(q.id)),
    [quotes, archivedSet]
  );

  // Search term (declared early so the P1-scope derivation below can react to
  // it). When a search is active the tree draws from every live sold job — P1
  // Verified and Pending P1 — so any matching job is found. Archived jobs are
  // searched from the Archived tab instead, never in this active tree.
  const [search, setSearch] = useState(() => { try { return sessionStorage.getItem(SEARCH_KEY) || ''; } catch { return ''; } });
  useEffect(() => { try { sessionStorage.setItem(SEARCH_KEY, search); } catch {} }, [search]);

  // P1 scope within the active pipeline. Scheduling's focus is P1-verified jobs
  // (default); 'pending_p1' exposes sold jobs whose Payment 1 isn't verified yet
  // so scheduling can see what's blocking the deposit. Add-ons inherit parent P1.
  const [p1Scope, setP1Scope] = useState('p1_verified'); // 'p1_verified' | 'pending_p1'
  const p1VerifiedSold = useMemo(
    () => soldQuotes.filter(q => payment1VerifiedByQuote[q.id] === true),
    [soldQuotes, payment1VerifiedByQuote]
  );
  const pendingP1Sold = useMemo(
    () => soldQuotes.filter(q => payment1VerifiedByQuote[q.id] !== true),
    [soldQuotes, payment1VerifiedByQuote]
  );
  // Sold jobs that are still live in this hub, regardless of P1 status — the
  // superset the main tree search draws from. Archived jobs (paid in full, or
  // manually archived from this hub) are excluded, so archiving a job you just
  // found with a search term really removes it from the active tree; archived
  // jobs stay searchable from the Archived tab's own search box.
  const allSoldQuotes = useMemo(
    () => quotes.filter(q => (q.status === 'Sold' || q.status === 'Sold Paid in Full') && q.is_active !== false && !archivedSet.has(q.id)),
    [quotes, archivedSet]
  );
  // When a search term is active, search across both live categories (P1
  // Verified and Pending P1) so any matching active job is discoverable from
  // the one search bar. Otherwise respect the selected P1 scope.
  const activeP1Scoped = useMemo(
    () => search ? allSoldQuotes : (p1Scope === 'p1_verified' ? p1VerifiedSold : pendingP1Sold),
    [search, allSoldQuotes, p1Scope, p1VerifiedSold, pendingP1Sold]
  );

  // Add-on folding
  const quotesById = useMemo(() => quotesByIdMap(activeP1Scoped), [activeP1Scoped]);
  const childQuotesByParent = useMemo(() => buildChildQuotesByParent(activeP1Scoped), [activeP1Scoped]);
  // AFS change orders are never jobs of their own in this hub — they always
  // live inside their parent job (see jobsWithChildren below).
  const afsQuotesByParent = useMemo(() => buildAfsQuotesByParent(activeP1Scoped), [activeP1Scoped]);

  // Per-job summaries
  const jobs = useMemo(() => activeP1Scoped.map(q => {
    const report = reportMap[q.id];
    const materials = itemsByQuote[q.id] || [];
    const onlineMats = materials.filter(m => m.source === 'Online');
    const missingEta = onlineMats.filter(m => !m.eta).length;
    // ETA summary for the tree row chip. The chip appears only when the job's
    // materials are actually on their way: every required PO material has been
    // sent (per-line po_sent_date, or its MaterialOrder's po_email_sent_date)
    // AND every required online material has an ETA. The PO delivery_date is NOT
    // treated as a material ETA. Null until both conditions hold (or there are no
    // online materials to show an ETA for).
    const requiredMatsForEta = materials.filter(m => m.material && !m.is_optional);
    const onlineRequiredForEta = requiredMatsForEta.filter(m => m.source === 'Online');
    const poRequiredForEta = requiredMatsForEta.filter(m => m.source !== 'Online');
    const etaPoAllSent = poRequiredForEta.length === 0 || poRequiredForEta.every(m => m.po_sent_date || (m.material_order_id && poSentByOrderId[m.material_order_id]));
    const etaOnlineAllHaveEta = onlineRequiredForEta.length === 0 || onlineRequiredForEta.every(m => m.eta);
    const etaReady = onlineLinesLoaded && onlineRequiredForEta.length > 0 && etaPoAllSent && etaOnlineAllHaveEta;
    const etaDates = onlineRequiredForEta.filter(m => m.eta).map(m => String(m.eta).slice(0, 10)).sort();
    const eta = etaReady ? {
      total: onlineRequiredForEta.length,
      withEta: onlineRequiredForEta.length,
      delivered: onlineRequiredForEta.filter(m => m.online_order_status === 'Delivered').length,
      earliest: etaDates[0] || null,
      latest: etaDates[etaDates.length - 1] || null,
    } : null;
    // Ready to Schedule is driven by material readiness: every REQUIRED material
    // (non-optional, has a material name) must have been sent on a PO (per-line
    // po_sent_date, or its parent MaterialOrder's po_email_sent_date) AND every
    // Online material must have an ETA. Optional materials are excluded from
    // both the readiness gate and the delivered count. Until the online lines
    // have loaded, ETAs are unknown so the job stays Needs Action.
    const requiredMats = materials.filter(m => m.material && !m.is_optional);
    const allRequiredSent = requiredMats.length === 0 ||
      requiredMats.every(m => m.po_sent_date || (m.material_order_id && poSentByOrderId[m.material_order_id]));
    const allOnlineHaveEta = onlineMats.length === 0 || onlineMats.every(m => m.eta);
    const materialReady = onlineLinesLoaded && materials.length > 0 && allRequiredSent && allOnlineHaveEta;
    // Delivered/required count for the tree-row chip (required materials only).
    // A material counts as delivered when the contractor confirmed receipt
    // (received_on_site) or its online order status reached Delivered.
    // A material counts as delivered when the contractor confirmed receipt, its
    // online order reached Delivered, OR it has been sent on its PO (per-line
    // po_sent_date, or the linked MaterialOrder's po_email_sent_date). Sent
    // counts as delivered so the indicator matches PO records showing all
    // materials already sent.
    const isPoSent = (m) => !!(m.po_sent_date || (m.material_order_id && poSentByOrderId[m.material_order_id]));
    const materialsDelivered = requiredMats.filter(m => m.received_on_site || m.online_order_status === 'Delivered' || isPoSent(m)).length;
    // Prefer the aggregate map so the badge renders for every job (even when
    // its lines fall outside the loaded page); fall back to the loaded-lines
    // count for jobs the aggregate hasn't covered yet.
    const materialsProgress = materialsProgressByQuote[q.id]
      || (requiredMats.length > 0 ? { delivered: materialsDelivered, required: requiredMats.length } : null);
    let schedStatus = getSchedulingStatus(q, completedSet, materialReady);
    const readyForStart = schedStatus === 'Scheduled' || schedStatus === 'Completed';
    const conflicts = hasSchedulingConflict(q);
    const unassignedTrades = hasUnassignedTrades(q) ? 1 : 0;
    const progressPct = getProgressPct(q, materials, report);
    const outstandingTaskCount = (readyForStart ? 0 : 1) + unassignedTrades + (conflicts ? 1 : 0) + missingEta;
    return {
      quote: q, report, materials,
      schedStatus, readyForStart,
      readinessPct: progressPct,
      progressPct,
      eta,
      materialsProgress,
      readinessBlockers: getReadinessBlockers(q, materials, poSentByOrderId),
      completed: completedSet.has(q.id),
      outstandingTaskCount,
      pendingApprovals: 0,
      unassignedTrades,
      exceptions: conflicts ? 1 : 0,
      daysRemaining: daysUntilStart(q),
      startWeek: getStartWeek(q),
      territory: getJobTerritory(q),
      stage: getPurchasingStage(q, completedSet),
      lastChecklistUpdate: q.updated_date,
      addOnType: getAddOnType(q),
      parentQuoteNumber: q.parent_quote_id ? (quotesById[q.parent_quote_id]?.quote_number || '') : '',
      schedulerLabel: firstLabel(schedulerAssignments[q.id]?.scheduler_name)
        || schedulerByDistrict[String(q.district || '').trim().toLowerCase()]
        || schedulerByDistrict[String(districtByStore[String(q.store_number)] || '').trim().toLowerCase()] || null,
    };
  }), [activeP1Scoped, reportMap, itemsByQuote, completedSet, quotesById, schedulerByDistrict, districtByStore, onlineLinesLoaded, poSentByOrderId, materialsProgressByQuote, schedulerAssignments]);

  // Archived jobs get the same summary shape so they can open in the workspace.
  const [selectedArchivedId, setSelectedArchivedId] = useState(null);
  const [archivedSearch, setArchivedSearch] = useState('');
  const filteredArchivedQuotes = useMemo(() => {
    const s = archivedSearch.trim().toLowerCase();
    if (!s) return archivedQuotes;
    return archivedQuotes.filter(q =>
      (q.quote_number || '').toLowerCase().includes(s) ||
      (q.customer_name || '').toLowerCase().includes(s) ||
      (q.customer_address || '').toLowerCase().includes(s) ||
      (q.renovation_type || '').toLowerCase().includes(s)
    );
  }, [archivedQuotes, archivedSearch]);
  const selectedArchivedJob = useMemo(() => {
    const q = archivedQuotes.find(x => x.id === selectedArchivedId);
    if (!q) return null;
    const materials = itemsByQuote[q.id] || [];
    const report = reportMap[q.id];
    // Archived jobs are done — treat as material-ready so the status reads
    // Completed/Ready rather than Needs Action in the read-only workspace.
    const schedStatus = getSchedulingStatus(q, completedSet, true);
    return {
      quote: q, report, materials, schedStatus,
      readyForStart: true, readinessPct: 100, progressPct: getProgressPct(q, materials, report),
      readinessBlockers: [],
      completed: true, outstandingTaskCount: 0, pendingApprovals: 0, unassignedTrades: 0, exceptions: 0,
      daysRemaining: daysUntilStart(q), startWeek: getStartWeek(q), territory: getJobTerritory(q),
      stage: getPurchasingStage(q, completedSet), childJobs: [],
      materialsProgress: materialsProgressByQuote[q.id] || null,
    };
  }, [archivedQuotes, selectedArchivedId, itemsByQuote, reportMap, completedSet, materialsProgressByQuote]);

  // Folded-in (default): add-on / AFS quotes nest under their parent job.
  const [showSeparateAddOns, setShowSeparateAddOns] = useState(() => {
    try { return sessionStorage.getItem('scheduling-tree-separate-addons') === '1'; } catch { return false; }
  });
  useEffect(() => { try { sessionStorage.setItem('scheduling-tree-separate-addons', showSeparateAddOns ? '1' : '0'); } catch {} }, [showSeparateAddOns]);

  const jobsById = useMemo(() => { const m = {}; jobs.forEach(j => { m[j.quote.id] = j; }); return m; }, [jobs]);
  const schedulerLabelByQuoteId = useMemo(() => {
    const m = {};
    jobs.forEach(j => { if (j.schedulerLabel) m[j.quote.id] = j.schedulerLabel; });
    return m;
  }, [jobs]);
  // Every top-level entry is a real job. An AFS change order is not a job in
  // this hub — it rides inside its parent job's row and workspace instead.
  const jobsWithChildren = useMemo(() => jobs.filter(j => j.addOnType !== 'afs').map(j => ({
    ...j,
    childJobs: showSeparateAddOns
      ? []
      : (childQuotesByParent[j.quote.id] || []).filter(cq => !isAfsQuote(cq)).map(cq => jobsById[cq.id]).filter(Boolean),
    // AFS changes ride inside the parent job row and workspace, never as rows.
    afsJobs: (afsQuotesByParent[j.quote.id] || []).map(cq => jobsById[cq.id]).filter(Boolean),
  })), [jobs, childQuotesByParent, afsQuotesByParent, jobsById, showSeparateAddOns]);

  // Daily Briefing reflects the full active sold pipeline — independent of the
  // hub's filters (P1 scope toggle, search, territory/stage/week/PM/consultant/
  // subcontractor filters, district chips, quick views, metrics, drilldown) so
  // filtering the work tree never alters the briefing counts. It keeps the
  // inherent scheduler-district ownership scoping (Lori's & Olivia's districts)
  // and still excludes archived jobs. Derived from `soldQuotes` (the active
  // sold list, both P1-verified and pending-P1) rather than `activeP1Scoped` so
  // the P1 toggle and search bar don't leak in.
  const briefingQuotes = useMemo(() => {
    const norm = (v) => String(v ?? '').trim().toLowerCase();
    return soldQuotes
      // An AFS change order is never a job of its own in the briefing — it is
      // counted with the parent job it was raised against.
      .filter(q => !isAfsQuote(q))
      .filter(q => {
        const district = norm(q.district) || norm(districtByStore[String(q.store_number)] || '');
        return !!district && Object.prototype.hasOwnProperty.call(schedulerByDistrict, district);
      });
  }, [soldQuotes, schedulerByDistrict, districtByStore]);

  // District scope (scheduling users auto-select their assigned districts).
  const [activeDistricts, setActiveDistricts] = useState(null);
  const [showDistrictFilter, setShowDistrictFilter] = useState(true);
  useEffect(() => {
    if (isScheduling && assignedDistricts.length > 0 && !activeDistricts) {
      setActiveDistricts(new Set(assignedDistricts));
    }
  }, [isScheduling, assignedDistricts, activeDistricts]);

  // Filters / search / selection
  const [filters, setFilters] = useState({ startWeek: '', territory: '', stage: '', projectManager: '', consultant: '', subcontractor: '' });
  const [activeQuickView, setActiveQuickView] = useState(null);
  const [activeMetric, setActiveMetric] = useState(null);
  const [drilldown, setDrilldown] = useState(null);
  const [selectedJobId, setSelectedJobId] = useState(() => sessionStorage.getItem(SEL_KEY) || null);
  const [activeSavedViewName, setActiveSavedViewName] = useState(null);
  const [workspaceView, setWorkspaceView] = useState('detail');
  const [viewMode, setViewMode] = useState('active'); // 'active' | 'archived' | 'tracker' | 'compliance'
  const [expanded, setExpanded] = useState(() => new Set());
  // Remembers the selected job id at the time of a manual "Collapse all" so the
  // auto-reveal effect doesn't re-expand it while data loads churn `selectedJob`.
  const collapsedForJobRef = useRef(null);
  useEffect(() => { if (selectedJobId) sessionStorage.setItem(SEL_KEY, selectedJobId); }, [selectedJobId]);

  // Multi-select across jobs for bulk operations.
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const toggleSelect = useCallback((id) => {
    setSelectedIds(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }, []);
  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);
  // Guided "Send Scopes to all" — processes selected jobs one scope panel at a time.
  const [scopeSendQueue, setScopeSendQueue] = useState([]);

  // Dialog state (hub-level)
  const [scopePanelQuote, setScopePanelQuote] = useState(null);
  const [scopePanelAutoSchedule, setScopePanelAutoSchedule] = useState(false);
  const [scopePanelAutoPreviewTrade, setScopePanelAutoPreviewTrade] = useState(null);
  const [detailQuote, setDetailQuote] = useState(null);
  const [detailAutoSchedule, setDetailAutoSchedule] = useState(false);
  const [generalLabourSendQuote, setGeneralLabourSendQuote] = useState(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [conflictPanelOpen, setConflictPanelOpen] = useState(false);
  // Job whose "what needs action" breakdown is open in the side panel.
  const [needsActionJobId, setNeedsActionJobId] = useState(null);
  const [unarchiveQuote, setUnarchiveQuote] = useState(null);
  const refreshScheduling = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
  }, [queryClient]);

  const currentSchedulerUser = useMemo(
    () => ({ email: user?.email || '', name: user?.full_name || '' }),
    [user?.email, user?.full_name]
  );

  // A job was handed to the other scheduler — reload both the jobs and the
  // reassignment overrides so the tree shows the new owner straight away.
  const handleSchedulerReassigned = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['scheduling-owner-overrides'] });
    refreshScheduling();
  }, [queryClient, refreshScheduling]);

  // Services for the General Labour scope preview (fetched on demand when the
  // user opens the General Labour preview from the job workspace). Uses the
  // batched service-role backend so non-admin roles get the services too.
  const { data: generalLabourServices = [] } = useQuery({
    queryKey: ['general-labour-services', generalLabourSendQuote?.id],
    queryFn: async () => {
      const res = await base44.functions.invoke('getScopePanelData', { quoteId: generalLabourSendQuote.id });
      return res?.data?.services || [];
    },
    enabled: !!generalLabourSendQuote, staleTime: 60000, refetchOnWindowFocus: false,
  });

  const labourContractors = useMemo(() =>
    subcontractors.filter(s => s.is_active !== false).map(s => ({
      id: s.id, name: s.name, email: s.email || s.contacts?.[0]?.email || '', trade: s.trade,
    })).filter(c => c.email),
  [subcontractors]);

  const toggleNode = useCallback((key) => {
    setExpanded(prev => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; });
  }, []);

  // Stable callbacks for tree row interactions (prevents SchedulingTree re-renders
  // when parent state unrelated to the tree changes).
  const handleSelectJob = useCallback((job) => {
    setSelectedJobId(job.quote.id);
    setWorkspaceView('detail');
    collapsedForJobRef.current = null;
    setExpanded(prev => {
      const n = new Set(prev);
      n.add(`s:${job.territory}`);
      n.add(`s:${job.territory}|w:${job.startWeek}`);
      return n;
    });
  }, []);
  const handleBadgeDrilldown = useCallback((nodeKey, category) => setDrilldown({ nodeKey, category }), []);
  const handleBriefingOpenScope = useCallback((q) => { setScopePanelAutoSchedule(false); setScopePanelQuote(q); }, []);
  const handleSendGeneralLabour = useCallback((q) => setGeneralLabourSendQuote(q), []);
  const handleScopeOpenDefault = useCallback((q) => { setScopePanelAutoSchedule(false); setScopePanelAutoPreviewTrade(null); setScopePanelQuote(q); }, []);
  const handleScheduleOpenDefault = useCallback((q) => { setScopePanelAutoSchedule(true); setScopePanelAutoPreviewTrade(null); setScopePanelQuote(q); }, []);
  const handleFilterNeedsAction = useCallback(() => setActiveQuickView('needs_action'), []);
  const openNeedsAction = useCallback((job) => setNeedsActionJobId(job.quote.id), []);
  // Scope Changed KPI in the briefing filters the job tree instead of opening a panel.
  const handleFilterScopeChanged = useCallback(() => {
    setActiveMetric(null);
    setActiveQuickView(v => (v === 'scope_changed' ? null : 'scope_changed'));
  }, []);

  // Apply filters + search + quick views + metrics + drilldown + district
  const filteredJobs = useMemo(() => {
    let result = jobsWithChildren;
    if (!showSeparateAddOns) result = result.filter(j => !j.addOnType);

    const f = filters;
    if (f.territory) result = result.filter(j => j.territory === f.territory);
    if (f.stage) result = result.filter(j => j.stage === f.stage);
    if (f.startWeek) {
      if (f.startWeek === 'next_6_weeks') result = result.filter(j => SCHED_NEXT_6.includes(j.startWeek));
      else result = result.filter(j => j.startWeek === f.startWeek);
    }
    if (f.projectManager) result = result.filter(j => j.quote.project_manager_email === f.projectManager || j.quote.senior_project_manager_email === f.projectManager);
    if (f.consultant) result = result.filter(j => j.quote.sales_rep_email === f.consultant);
    if (f.subcontractor) {
      const sub = f.subcontractor;
      result = result.filter(j => {
        const tc = j.quote.trade_contractors;
        return tc && typeof tc === 'object' && Object.values(tc).some(v => v === sub);
      });
    }
    if (!allDistricts && activeDistricts && activeDistricts.size > 0) {
      // A job reassigned to the signed-in scheduler stays in their tree even
      // when its district belongs to the other scheduler.
      const meEmail = String(user?.email || '').toLowerCase();
      result = result.filter(j =>
        activeDistricts.has(j.quote.district || districtByStore[String(j.quote.store_number)])
        || (!!meEmail && String(schedulerAssignments[j.quote.id]?.scheduler_email || '').toLowerCase() === meEmail)
      );
    }

    // A job reassigned to the other scheduler leaves this scheduler's tree,
    // unless the all-districts view is on.
    if (user?.role === 'scheduling' && !allDistricts) {
      const meEmail = String(user.email || '').toLowerCase();
      result = result.filter(j => {
        const owner = String(schedulerAssignments[j.quote.id]?.scheduler_email || '').toLowerCase();
        return !owner || owner === meEmail;
      });
    }

    if (search) {
      const s = search.toLowerCase();
      const matchJob = (j) =>
        (j.quote.quote_number || '').toLowerCase().includes(s) ||
        (j.quote.customer_name || '').toLowerCase().includes(s) ||
        (j.quote.customer_address || '').toLowerCase().includes(s) ||
        (j.quote.renovation_type || '').toLowerCase().includes(s);
      if (!showSeparateAddOns) {
        result = result.filter(j => matchJob(j) || (j.childJobs || []).some(matchJob) || (j.afsJobs || []).some(matchJob))
          .map(j => ({ ...j, childJobs: (j.childJobs || []).filter(matchJob) }));
      } else {
        result = result.filter(matchJob);
      }
    }

    if (activeQuickView === 'needs_action') result = result.filter(j => !j.readyForStart);
    if (activeQuickView === 'ready_to_schedule') result = result.filter(j => j.schedStatus === 'Ready to Schedule');
    if (activeQuickView === 'conflicts') result = result.filter(j => j.exceptions > 0);
    if (activeQuickView === 'unassigned_trades') result = result.filter(j => j.unassignedTrades > 0);
    if (activeQuickView === 'overdue') result = result.filter(j => j.daysRemaining !== null && j.daysRemaining < 0);
    if (activeQuickView === 'scope_changed') result = result.filter(j => j.quote.scope_change_for_scheduling || (j.afsJobs || []).length > 0);

    if (activeMetric === 'needs_action') result = result.filter(j => !j.readyForStart);
    if (activeMetric === 'ready_to_schedule') result = result.filter(j => j.schedStatus === 'Ready to Schedule');
    if (activeMetric === 'conflicts') result = result.filter(j => j.exceptions > 0);
    if (activeMetric === 'unassigned_trades') result = result.filter(j => j.unassignedTrades > 0);
    if (activeMetric === 'starting_this_week') result = result.filter(j => ['overdue', 'this_week'].includes(j.startWeek));
    if (activeMetric === 'active') { /* no-op: shows pipeline */ }

    if (drilldown) {
      const { territory, week } = parseNodeKey(drilldown.nodeKey);
      result = result.filter(j => j.territory === territory && (!week || j.startWeek === week));
      const cat = drilldown.category;
      if (cat === 'requiringAction') result = result.filter(j => !j.readyForStart);
      else if (cat === 'overdueTasks') result = result.filter(j => j.daysRemaining !== null && j.daysRemaining < 0 && !j.readyForStart);
      else if (cat === 'unassignedTrades') result = result.filter(j => (j.unassignedTrades || 0) > 0);
      else if (cat === 'scheduled') result = result.filter(j => j.readyForStart && !j.completed);
      else if (cat === 'completed') result = result.filter(j => j.completed);
      else if (cat === 'complete') result = result.filter(j => j.readyForStart);
    }
    return result;
  }, [jobsWithChildren, filters, search, activeQuickView, activeMetric, drilldown, showSeparateAddOns, activeDistricts, allDistricts, districtByStore, schedulerAssignments, user?.email]);

  // Group into tree (Territory → Start Week → Job)
  const tree = useMemo(() => buildSchedulingTree(filteredJobs), [filteredJobs]);

  // All territories across the full pipeline (independent of active filters) so
  // the Territories dropdown always lists every region, even when filtered.
  const allTerritories = useMemo(() => {
    const seen = new Set();
    jobs.forEach(j => seen.add(j.territory || 'unassigned'));
    return Array.from(seen)
      .filter(t => t && t !== 'unassigned')
      .sort((a, b) => a.localeCompare(b));
  }, [jobs]);

  // People option lists — derived from the full sold pipeline so every option
  // yields matches (mirrors the allTerritories approach; no extra queries).
  const pmOptions = useMemo(() => {
    const m = new Map();
    jobs.forEach(j => {
      const q = j.quote;
      if (q.project_manager_email && q.project_manager_name) m.set(q.project_manager_email, q.project_manager_name);
      if (q.senior_project_manager_email && q.senior_project_manager_name) m.set(q.senior_project_manager_email, q.senior_project_manager_name);
    });
    return Array.from(m.entries()).map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [jobs]);

  const consultantOptions = useMemo(() => {
    const m = new Map();
    jobs.forEach(j => {
      const q = j.quote;
      if (q.sales_rep_email && q.sales_rep_name) m.set(q.sales_rep_email, q.sales_rep_name);
    });
    return Array.from(m.entries()).map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [jobs]);

  const subcontractorOptions = useMemo(() => {
    const seen = new Set();
    jobs.forEach(j => {
      const tc = j.quote.trade_contractors;
      if (tc && typeof tc === 'object') Object.values(tc).forEach(v => { if (v) seen.add(v); });
    });
    return Array.from(seen).sort((a, b) => a.localeCompare(b)).map(name => ({ value: name, label: name }));
  }, [jobs]);

  const allNodeKeys = useMemo(() => {
    const keys = [];
    tree.forEach(t => {
      keys.push(`s:${t.name}`);
      t.weeks.forEach(w => keys.push(`s:${t.name}|w:${w.value}`));
    });
    return keys;
  }, [tree]);
  const expandAll = useCallback(() => { collapsedForJobRef.current = null; setExpanded(new Set(allNodeKeys)); }, [allNodeKeys]);
  const collapseAll = useCallback(() => { if (selectedJobId) collapsedForJobRef.current = selectedJobId; setExpanded(new Set()); }, [selectedJobId]);

  // Metrics (computed from the active pipeline, not filtered)
  const metrics = useMemo(() => {
    const active = jobsWithChildren.filter(j => !j.addOnType || showSeparateAddOns);
    return {
      active: active.length,
      needsAction: active.filter(j => !j.readyForStart).length,
      readyToSchedule: active.filter(j => j.schedStatus === 'Ready to Schedule').length,
      conflicts: active.filter(j => j.exceptions > 0).length,
      unassignedTrades: active.filter(j => j.unassignedTrades > 0).length,
      startingThisWeek: active.filter(j => ['overdue', 'this_week'].includes(j.startWeek)).length,
      activeMetric,
    };
  }, [jobsWithChildren, showSeparateAddOns, activeMetric]);

  const selectedJob = useMemo(() => {
    const direct = jobsWithChildren.find(j => j.quote.id === selectedJobId);
    if (direct) return direct;
    // A remembered AFS selection opens its parent job — AFS changes have no
    // workspace of their own in the scheduling tree.
    return jobsWithChildren.find(j => (j.afsJobs || []).some(a => a.quote.id === selectedJobId)) || null;
  }, [jobsWithChildren, selectedJobId]);

  const needsActionJob = useMemo(
    () => jobsWithChildren.find(j => j.quote.id === needsActionJobId) || null,
    [jobsWithChildren, needsActionJobId]
  );

  // Visible job ids in the current tree (for select-all) + selected job objects.
  const visibleJobIds = useMemo(() => {
    const ids = [];
    tree.forEach(t => t.weeks.forEach(w => {
      w.jobs.forEach(j => { ids.push(j.quote.id); (j.childJobs || []).forEach(cj => ids.push(cj.quote.id)); });
    }));
    return ids;
  }, [tree]);
  const allVisibleSelected = visibleJobIds.length > 0 && visibleJobIds.every(id => selectedIds.has(id));
  const toggleSelectAll = useCallback(() => {
    setSelectedIds(prev => {
      if (visibleJobIds.every(id => prev.has(id))) {
        const n = new Set(prev);
        visibleJobIds.forEach(id => n.delete(id));
        return n;
      }
      return new Set([...prev, ...visibleJobIds]);
    });
  }, [visibleJobIds]);
  const selectedJobs = useMemo(() => jobsWithChildren.filter(j => selectedIds.has(j.quote.id)), [jobsWithChildren, selectedIds]);

  // Drag a job onto a Start Week node → set its job_start_date to that week's Monday.
  const handleReassignWeek = useCallback(async (jobId, weekValue) => {
    const job = jobsById[jobId];
    const qn = job?.quote?.quote_number || jobId.slice(-6);
    const monday = weekBucketToMonday(weekValue);
    try {
      if (monday === null) {
        await base44.entities.Quote.update(jobId, { job_start_date: '' });
        toast.message(`${qn}: start date cleared`);
      } else {
        await base44.entities.Quote.update(jobId, { job_start_date: monday });
        toast.success(`${qn} → week of ${format(new Date(monday + 'T12:00:00'), 'MMM d, yyyy')}`);
      }
      queryClient.invalidateQueries({ queryKey: ['scheduling-quotes'] });
    } catch (e) {
      toast.error('Could not reassign start week');
    }
  }, [jobsById, queryClient]);

  // Guided "Send Scopes to all": queue selected jobs, open each scope panel in turn.
  const startBulkSendScopes = useCallback(() => {
    const ids = [...selectedIds];
    if (!ids.length) return;
    setScopePanelQuote(null); setScopePanelAutoSchedule(false); setScopePanelAutoPreviewTrade(null);
    setScopeSendQueue(ids);
  }, [selectedIds]);
  const closeScopePanel = useCallback(() => {
    setScopePanelQuote(null); setScopePanelAutoSchedule(false); setScopePanelAutoPreviewTrade(null);
    setScopeSendQueue(q => q.slice(1));
  }, []);
  // When the scope panel is closed during a bulk send, open the next job in the queue.
  useEffect(() => {
    if (scopePanelQuote || scopeSendQueue.length === 0) return;
    const nextId = scopeSendQueue[0];
    const next = jobsWithChildren.find(j => j.quote.id === nextId);
    if (next) {
      setScopePanelAutoSchedule(false);
      setScopePanelAutoPreviewTrade('Labour');
      setScopePanelQuote(next.quote);
    } else {
      setScopeSendQueue(q => q.slice(1));
    }
  }, [scopePanelQuote, scopeSendQueue, jobsWithChildren]);

  // Auto-expand path to selected job + search auto-expand + drilldown expand
  const filteredJobsRef = useRef([]);
  filteredJobsRef.current = filteredJobs;
  useEffect(() => {
    if (!search) return;
    setExpanded(prev => {
      const n = new Set(prev);
      filteredJobsRef.current.forEach(j => {
        n.add(`s:${j.territory}`);
        n.add(`s:${j.territory}|w:${j.startWeek}`);
      });
      return n;
    });
  }, [search]);
  // Auto-reveal the path to the selected job. Keyed on the stable id (not the
  // `selectedJob` object) so staggered data loads — which give `selectedJob` a
  // new reference each stage — don't re-fire this and undo a manual collapse.
  // A manual "Collapse all" sets `collapsedForJobRef` to the current job id;
  // while it matches, this effect stays inert until the user selects a job.
  useEffect(() => {
    if (!selectedJobId) return;
    if (collapsedForJobRef.current === selectedJobId) return;
    const job = jobsWithChildren.find(j => j.quote.id === selectedJobId);
    if (!job) return;
    setExpanded(prev => {
      const n = new Set(prev);
      n.add(`s:${job.territory}`);
      n.add(`s:${job.territory}|w:${job.startWeek}`);
      return n;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedJobId]);
  useEffect(() => { if (drilldown) setExpanded(prev => { const n = new Set(prev); n.add(drilldown.nodeKey); return n; }); }, [drilldown]);
  useEffect(() => { setDrilldown(null); }, [filters, search, activeQuickView, activeMetric]);

  // contractSignedByQuote — separate pass over quotes (not quoteReports).
  const contractSignedByQuote = useMemo(() => { const m = {}; quotes.forEach(q => { if (q.id && q.customer_signature_date) m[q.id] = q.customer_signature_date; }); return m; }, [quotes]);
  const handleMetric = useCallback((m) => {
    setActiveMetric(m);
    setActiveQuickView(null);
    if (m) {
      setFilters(f => ({ ...f, startWeek: '', territory: '' }));
    }
    // The Conflicts metric opens the resolution side panel (in addition to filtering the tree).
    setConflictPanelOpen(m === 'conflicts');
  }, []);

  const loadingViewRef = useRef(false);
  const loadSavedView = useCallback((view) => {
    loadingViewRef.current = true;
    setFilters(view.filters || { startWeek: '', territory: '', stage: '', projectManager: '', consultant: '', subcontractor: '' });
    setSearch(view.search || '');
    setActiveQuickView(view.active_quick_view || null);
    setActiveMetric(view.active_metric || null);
    if (view.extra && typeof view.extra.showSeparateAddOns === 'boolean') setShowSeparateAddOns(view.extra.showSeparateAddOns);
    setActiveSavedViewName(view.name);
    setTimeout(() => { loadingViewRef.current = false; }, 0);
  }, []);

  const savedViewSnapshot = useMemo(() => ({
    filters, search, activeQuickView, activeMetric,
    extra: { showSeparateAddOns },
  }), [filters, search, activeQuickView, activeMetric, showSeparateAddOns]);

  // Any manual filter change deselects the active saved view (it's no longer a perfect match).
  useEffect(() => { if (!loadingViewRef.current) setActiveSavedViewName(null); }, [filters, search, activeQuickView, activeMetric, showSeparateAddOns]);

  const filteredQuotes = useMemo(() => filteredJobs.map(j => j.quote), [filteredJobs]);

  const openScope = useCallback((job) => { setScopePanelAutoSchedule(false); setScopePanelAutoPreviewTrade(null); setScopePanelQuote(job.quote); }, []);
  const openSchedule = useCallback((job) => { setScopePanelAutoSchedule(true); setScopePanelAutoPreviewTrade(null); setScopePanelQuote(job.quote); }, []);
  const openSendScopes = useCallback((job) => { setScopePanelAutoSchedule(false); setScopePanelAutoPreviewTrade('Labour'); setScopePanelQuote(job.quote); }, []);
  const openFullDrawer = useCallback((job) => { setDetailAutoSchedule(false); setDetailQuote(job.quote); }, []);
  const workspaceJob = viewMode === 'archived' ? selectedArchivedJob : selectedJob;

  if (isLoading) {
    return <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;
  }

  return (
    <div>
      {/* Hub Header */}
      <SchedulingHubHeader
        activeCount={filteredJobs.length}
        archivedCount={archivedQuotes.length}
        actions={
          <>
            {viewMode === 'active' && (
              <SchedulingExportButton jobs={filteredJobs} />
            )}
            <button
              onClick={() => navigate('/subcontractors', { state: { view: 'compliance' } })}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border border-border bg-card text-muted-foreground hover:border-teal-400 hover:text-foreground transition-colors"
              title="Open subcontractor credentials and documents"
            >
              <FileText className="w-4 h-4" /> Sub Docs
            </button>
            <button
              onClick={() => setManualOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border border-border bg-card text-muted-foreground hover:border-teal-400 hover:text-foreground transition-colors"
              title="What does everything on this hub mean?"
            >
              <BookOpen className="w-4 h-4" /> Hub Manual
            </button>
          </>
        }
      />

      {/* Subcontractor Gantt moves — full change details for review */}
      <div className="mt-2.5 space-y-2.5">
        <RescheduleAlertsBanner />
      </div>

      {/* Active / Archived toggle, with the P1 sub-scope inside Active */}
      <div className="flex flex-wrap items-center gap-1.5 justify-between mt-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          {viewMode === 'active' && (
            <div className="flex items-center gap-1 p-1 rounded-lg bg-muted/40 border border-border">
              <button
                onClick={() => setP1Scope('p1_verified')}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${p1Scope === 'p1_verified' ? 'bg-teal-500 text-white' : 'text-muted-foreground hover:text-foreground hover:bg-muted'}`}
                title="Scheduling focus — jobs whose Payment 1 is verified"
              >
                P1 Verified ({p1VerifiedSold.filter(q => !getAddOnType(q) || (showSeparateAddOns && !isAfsQuote(q))).length})
              </button>
              <button
                onClick={() => setP1Scope('pending_p1')}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${p1Scope === 'pending_p1' ? 'bg-amber-500 text-white' : 'text-muted-foreground hover:text-foreground hover:bg-muted'}`}
                title="Sold jobs whose Payment 1 hasn't been verified yet"
              >
                Pending P1 ({pendingP1Sold.filter(q => !getAddOnType(q) || (showSeparateAddOns && !isAfsQuote(q))).length})
              </button>
            </div>
          )}
          <button
            onClick={() => setViewMode(viewMode === 'archived' ? 'active' : 'archived')}
            className={`px-3 py-1 rounded-lg text-[13px] font-medium border transition-all ${viewMode === 'archived' ? 'bg-primary text-primary-foreground border-primary' : 'bg-card border-border text-muted-foreground hover:border-primary/40'}`}
          >
            Archived ({archivedQuotes.length})
          </button>
          <button
            onClick={() => setViewMode(viewMode === 'tracker' ? 'active' : 'tracker')}
            className={`px-3 py-1 rounded-lg text-[13px] font-medium border transition-all ${viewMode === 'tracker' ? 'bg-primary text-primary-foreground border-primary' : 'bg-card border-border text-muted-foreground hover:border-primary/40'}`}
            title="Track every online material ETA and which POs have been sent"
          >
            Materials ETAs &amp; POs
          </button>
          <button
            onClick={() => setViewMode(viewMode === 'compliance' ? 'active' : 'compliance')}
            className={`px-3 py-1 rounded-lg text-[13px] font-medium border transition-all ${viewMode === 'compliance' ? 'bg-primary text-primary-foreground border-primary' : 'bg-card border-border text-muted-foreground hover:border-primary/40'}`}
            title="Company-wide WSIB / WorkSafeBC / WCB / CNESST certificates"
          >
            Company Compliance
          </button>
          {viewMode === 'active' && (
            <SavedViewsBar
              scope="scheduling"
              snapshot={savedViewSnapshot}
              onLoad={loadSavedView}
              activeName={activeSavedViewName}
            />
          )}
        </div>
        {viewMode === 'active' && (
          <button
            onClick={() => setShowSeparateAddOns(v => !v)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${showSeparateAddOns ? 'bg-primary/10 text-primary border-primary/30' : 'bg-card border-border text-muted-foreground hover:border-primary/40'}`}
            title="When off, add-on quotes fold under their parent job. AFS changes always live inside the main job."
          >
            {showSeparateAddOns ? '✓ ' : ''}Show add-ons separately
          </button>
        )}
      </div>

      {/* Daily briefing */}
      {!isLoading && quotes.length > 0 && viewMode !== 'compliance' && (
        <div className="mt-2">
          <DailyBriefingOverview
            quotes={briefingQuotes}
            quoteReports={quoteReports}
            materialLineItems={materialLineItems}
            materialOrders={materialOrders}
            onOpenScope={handleBriefingOpenScope}
            onScopeChanged={handleFilterScopeChanged}
            scopeFilterActive={activeQuickView === 'scope_changed'}
          />
        </div>
      )}

      {/* Search + filters sit directly under the daily briefing, above the job tree */}
      {viewMode === 'active' && (
        <div className="mt-2">
          <SchedulingTreeFilters
            filters={filters} setFilters={setFilters} search={search} setSearch={setSearch}
            territories={allTerritories}
            pmOptions={pmOptions} consultantOptions={consultantOptions} subcontractorOptions={subcontractorOptions}
            activeQuickView={activeQuickView} setActiveQuickView={(v) => { setActiveQuickView(v); setActiveMetric(null); }}
            matchCount={filteredJobs.length}
          />
        </div>
      )}

      {viewMode === 'tracker' ? (
        <MaterialsPOTracker
          onOpenJob={(q) => { setDetailAutoSchedule(false); setDetailQuote(q); }}
        />
      ) : viewMode === 'compliance' ? (
        <div className="mt-2">
          <ComplianceDocumentsCard />
        </div>
      ) : viewMode === 'archived' ? (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-2 mt-2">
        <div className="border border-border rounded-lg bg-card overflow-hidden self-start">
          <div className="px-2.5 py-1.5 border-b bg-muted/30">
            <span className="text-sm font-semibold">Archived Jobs</span>
            <span className="text-xs text-muted-foreground ml-2">P3 verified / Sold Paid in Full, or hidden from scheduling — read only</span>
            <input
              type="text"
              value={archivedSearch}
              onChange={(e) => setArchivedSearch(e.target.value)}
              placeholder="Search archived jobs by quote #, customer, address..."
              className="mt-1.5 w-full h-7 rounded-md border border-input bg-background px-2 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
          </div>
          {filteredArchivedQuotes.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">{archivedQuotes.length === 0 ? 'No archived jobs.' : 'No archived jobs match your search.'}</div>
          ) : (
            <div className="divide-y max-h-[60vh] overflow-y-auto">
              {filteredArchivedQuotes.map(q => (
                <div key={q.id} className={`flex items-center justify-between gap-3 px-2.5 py-2 hover:bg-muted/40 transition-colors ${selectedArchivedId === q.id ? 'bg-primary/5' : ''}`}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-primary">{q.quote_number}</span>
                      <span className="text-sm font-semibold truncate">{q.customer_name}</span>
                      {q.parent_quote_id && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-semibold shrink-0">Add-On</span>}
                      {q.manually_archived && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700 font-semibold shrink-0">Manual</span>}
                    </div>
                    <p className="text-xs text-muted-foreground">{q.renovation_type || '—'}{q.customer_address ? ` · ${q.customer_address}` : ''}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {q.manually_archived && (
                      <button onClick={() => setUnarchiveQuote(q)} className="text-xs text-emerald-600 hover:underline flex items-center gap-1" title="Return this job to the active scheduling tree">
                        <ArchiveRestore className="w-3.5 h-3.5" /> Restore
                      </button>
                    )}
                    <button onClick={() => { setWorkspaceView('detail'); setSelectedArchivedId(q.id); }} className="text-xs text-primary hover:underline">Open</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="border border-border rounded-lg bg-card p-2.5 overflow-y-auto" style={{ maxHeight: 'calc(100vh - 225px)' }}>
          <SchedulingJobWorkspace
            job={workspaceJob}
            view={workspaceView} setView={setWorkspaceView}
            filteredQuotes={archivedQuotes}
            reportMap={reportMap}
            payment1ByQuote={payment1ByQuote} payment2ByQuote={payment2ByQuote}
            poOrderedByQuote={poOrderedByQuote} contractSignedByQuote={contractSignedByQuote}
            materialEtaByQuote={materialEtaByQuote}
            paymentUrgencyByQuote={paymentUrgencyByQuote}
            payment1VerifiedByQuote={payment1VerifiedByQuote}
            quoteReports={quoteReports} materialLineItems={materialLineItems} materialOrders={materialOrders}
            schedulerLabelByQuoteId={schedulerLabelByQuoteId}
            onOpenScope={openScope}
            onSendScopes={openSendScopes}
            onSchedule={openSchedule}
            onOpenFullDrawer={openFullDrawer}
            onSendGeneralLabour={handleSendGeneralLabour}
            onScopeOpenDefault={handleScopeOpenDefault}
            onScheduleOpenDefault={handleScheduleOpenDefault}
            onFilterNeedsAction={() => {}}
            schedulers={schedulers}
            schedulerAssignments={schedulerAssignments}
            currentUser={currentSchedulerUser}
            onSchedulerReassigned={handleSchedulerReassigned}
          />
        </div>
        </div>
      ) : (
        <>
          {/* District selector (scheduling users) */}
          {isScheduling && assignedDistricts.length > 0 && (
            <div className="mt-2">
              <div className="flex items-center justify-between mb-1">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Your Districts</p>
                <div className="flex items-center gap-2">
                  {canViewAllDistricts && (
                    <button
                      onClick={() => setAllDistricts(v => !v)}
                      title="Include jobs from every district, not just yours"
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-all ${allDistricts ? 'bg-secondary text-secondary-foreground border-secondary' : 'bg-card text-muted-foreground border-border hover:border-secondary/60'}`}
                    >
                      All districts
                    </button>
                  )}
                  <button onClick={() => setShowDistrictFilter(s => !s)} className="text-xs text-muted-foreground hover:text-foreground">{showDistrictFilter ? 'Hide' : 'Select'} Districts</button>
                </div>
              </div>
              {showDistrictFilter && !allDistricts && (
                <div className="flex flex-wrap gap-2">
                  {assignedDistricts.map(d => {
                    const isActive = !!activeDistricts && activeDistricts.has(d);
                    return (
                      <button key={d} onClick={() => setActiveDistricts(prev => {
                        // Single-select: clicking a district filters the tree to
                        // just that district. Clicking the already-selected
                        // district (when it's the only one) clears the selection.
                        if (prev && prev.size === 1 && prev.has(d)) {
                          return new Set();
                        }
                        return new Set([d]);
                      })} className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-all ${isActive ? 'bg-teal-500 text-white border-teal-500' : 'bg-card text-muted-foreground border-border hover:border-teal-400'}`}>{d}</button>
                    );
                  })}
                  <button
                    onClick={() => setActiveDistricts(prev => (
                      prev && prev.size >= assignedDistricts.length && assignedDistricts.every(d => prev.has(d))
                        ? new Set()
                        : new Set(assignedDistricts)
                    ))}
                    className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-all ${activeDistricts && activeDistricts.size >= assignedDistricts.length && assignedDistricts.every(d => activeDistricts.has(d)) ? 'bg-teal-500 text-white border-teal-500' : 'border-dashed border-muted-foreground/40 text-muted-foreground hover:border-primary/60'}`}
                  >Show All</button>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-2 mt-2">
            {/* Tree (left) */}
            <div className="border border-border rounded-lg bg-card overflow-hidden flex flex-col" style={{ maxHeight: 'calc(100vh - 225px)' }}>
              <div className="flex items-center justify-between px-2.5 py-1.5 border-b bg-muted/30">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">Scheduling Job Tree</span>
                  <div className="flex items-center gap-1">
                    <button onClick={expandAll} title="Expand all" className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"><ChevronsUpDown className="w-3.5 h-3.5" /></button>
                    <button onClick={collapseAll} title="Collapse all" className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"><ChevronsDownUp className="w-3.5 h-3.5" /></button>
                  </div>
                </div>
                <button onClick={toggleSelectAll} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground" title="Select all visible jobs">
                  <CheckSquare className="w-3.5 h-3.5" />
                  {allVisibleSelected ? 'Deselect all' : 'Select all'}
                </button>
                <div className="flex items-center gap-2">
                  {drilldown && (
                    <button onClick={() => setDrilldown(null)} className="flex items-center gap-1 text-[11px] bg-primary/10 text-primary border border-primary/30 rounded px-1.5 py-0.5 hover:bg-primary/20">
                      {drilldown.category} drilldown <X className="w-3 h-3" />
                    </button>
                  )}
                  <span className="text-xs text-muted-foreground">{filteredJobs.length} jobs</span>
                </div>
              </div>
              <div className="overflow-y-auto p-1.5">
                <SchedulingTree
                  territories={tree}
                  expanded={expanded}
                  toggleNode={toggleNode}
                  selectedJobId={selectedJobId}
                  onSelectJob={handleSelectJob}
                  onBadgeDrilldown={handleBadgeDrilldown}
                  drilldownKey={drilldown?.nodeKey || null}
                  selectedIds={selectedIds}
                  onToggleSelect={toggleSelect}
                  onReassignWeek={handleReassignWeek}
                  onOpenNeedsAction={openNeedsAction}
                />
                {scopeSendQueue.length > 0 && (
                  <div className="px-2 py-1 text-[11px] text-primary font-medium border-t bg-primary/5">
                    Sending scopes: {scopeSendQueue.length} job{scopeSendQueue.length !== 1 ? 's' : ''} remaining in queue
                  </div>
                )}
                <BulkActionBar
                  selectedCount={selectedIds.size}
                  selectedJobs={selectedJobs}
                  pmOptions={pmOptions}
                  onClear={clearSelection}
                  onSendScopesAll={startBulkSendScopes}
                />
              </div>
            </div>
            {/* Workspace (right) */}
            <div className="border border-border rounded-lg bg-card p-2.5 overflow-y-auto" style={{ maxHeight: 'calc(100vh - 225px)' }}>
              <SchedulingJobWorkspace
                job={selectedJob}
                view={workspaceView} setView={setWorkspaceView}
                filteredQuotes={filteredQuotes}
                reportMap={reportMap}
                payment1ByQuote={payment1ByQuote} payment2ByQuote={payment2ByQuote}
                poOrderedByQuote={poOrderedByQuote} contractSignedByQuote={contractSignedByQuote}
                materialEtaByQuote={materialEtaByQuote}
                paymentUrgencyByQuote={paymentUrgencyByQuote}
                payment1VerifiedByQuote={payment1VerifiedByQuote}
                quoteReports={quoteReports} materialLineItems={materialLineItems} materialOrders={materialOrders}
                schedulerLabelByQuoteId={schedulerLabelByQuoteId}
                onOpenScope={openScope}
                onSendScopes={openSendScopes}
                onSchedule={openSchedule}
                onOpenFullDrawer={openFullDrawer}
                onSendGeneralLabour={handleSendGeneralLabour}
                onScopeOpenDefault={handleScopeOpenDefault}
                onScheduleOpenDefault={handleScheduleOpenDefault}
                onFilterNeedsAction={handleFilterNeedsAction}
                onArchiveJob={refreshScheduling}
                schedulers={schedulers}
                schedulerAssignments={schedulerAssignments}
                currentUser={currentSchedulerUser}
                onSchedulerReassigned={handleSchedulerReassigned}
              />
                </div>
                </div>
                </>
                )}

      {/* Dialogs */}
      {detailQuote && (
        <JobDetailDrawer
          quote={(quotes.find(q => q.id === detailQuote.id) || detailQuote)}
          autoOpenSchedule={detailAutoSchedule}
          onClose={() => { setDetailAutoSchedule(false); setDetailQuote(null); }}
        />
      )}
      {scopePanelQuote && (
        <ScopeSlidePanel
          quote={(quotes.find(q => q.id === scopePanelQuote.id) || scopePanelQuote)}
          materialLineItems={materialLineItems}
          onSendGeneralLabour={(q) => { setScopePanelQuote(null); setGeneralLabourSendQuote(q); }}
          onClose={closeScopePanel}
          autoOpenSchedule={scopePanelAutoSchedule}
          autoOpenPreviewTrade={scopePanelAutoPreviewTrade}
        />
      )}
      {generalLabourSendQuote && (
        <SendScopeDialog
          open={!!generalLabourSendQuote}
          onOpenChange={(open) => { if (!open) setGeneralLabourSendQuote(null); }}
          trade="General Labour"
          quoteId={generalLabourSendQuote.id}
          quoteNumber={generalLabourSendQuote.quote_number}
          contractors={labourContractors}
          showAllContractors
          getScopeHtml={() => buildGeneralLabourScopeHtml(generalLabourSendQuote, generalLabourServices, [])}
          autoPreview
        />
      )}
      {unarchiveQuote && (
        <ArchiveJobDialog
          open={!!unarchiveQuote}
          onOpenChange={(o) => { if (!o) setUnarchiveQuote(null); }}
          quote={unarchiveQuote}
          mode="unarchive"
          onDone={refreshScheduling}
        />
      )}
      <NeedsActionPanel
        open={!!needsActionJobId}
        job={needsActionJob}
        onOpenChange={(o) => { if (!o) setNeedsActionJobId(null); }}
      />
      <SchedulingHubManual open={manualOpen} onOpenChange={setManualOpen} />
      <ConflictResolutionPanel
        open={conflictPanelOpen}
        onOpenChange={setConflictPanelOpen}
        jobs={jobsWithChildren}
        onOpenScope={openScope}
        onOpenFullDrawer={openFullDrawer}
        onRefresh={refreshScheduling}
      />
    </div>
  );
}