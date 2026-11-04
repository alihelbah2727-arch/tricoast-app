import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  usePurchasingUniverseQuotes, usePurchasingReports, usePurchasingMaterialOrders,
  usePurchasingLineItems, usePurchasingRoughLists, usePurchasingReturns,
} from '@/lib/purchasingData';
import { base44 } from '@/api/base44Client';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { Loader2, ChevronsDownUp, ChevronsUpDown, X, Link2, BookOpen, Package } from 'lucide-react';
import { getAddOnType } from '@/lib/quoteUtils';
import {
  quotesByIdMap, buildChildQuotesByParent, buildChildOrdersByParent,
} from '@/lib/purchasingAddOnLink';
import {
  PURCHASING_STAGES, START_WEEK_TREE, NEXT_6_WEEKS,
  getPurchasingStage, getStartWeek, getJobTerritory, daysUntilStart, buildChecklist,
} from '@/lib/purchasingChecklist';
import PurchasingSummary from './PurchasingSummary';
import PurchasingTreeFilters from './PurchasingTreeFilters';
import PurchasingTree from './PurchasingTree';
import PurchasingJobWorkspace from './PurchasingJobWorkspace';
import PurchasingHubManual from './PurchasingHubManual';
import HubHeroHeader from '@/components/shared/HubHeroHeader';
import { computeP1VerifiedMap } from '@/lib/p1Verified';
import { computeArchivedSet } from '@/lib/jobArchived';

const SEL_KEY = 'purchasing-tree-selected';
// The tree unmounts while another Hub tab is active, so the view state lives in
// sessionStorage: coming back to the tab restores the filters, the expanded
// branches and the scroll position instead of dropping the user at the top of a
// collapsed tree again.
const VIEW_KEY = 'purchasing-tree-view';
const EXPANDED_KEY = 'purchasing-tree-expanded';
const SCROLL_KEY = 'purchasing-tree-scroll';

function readSession(key, fallback) {
  try {
    const raw = sessionStorage.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch { return fallback; }
}

function writeSession(key, value) {
  try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
}

function countBadge(jobs) {
  return {
    total: jobs.length,
    requiringAction: jobs.filter(j => !j.checklist.readyForStart).length,
    overdueTasks: jobs.filter(j => j.daysRemaining !== null && j.daysRemaining < 0 && !j.checklist.readyForStart).length,
    pendingApprovals: jobs.reduce((s, j) => s + j.pendingApprovals, 0),
    unassignedTrades: jobs.reduce((s, j) => s + (j.unassignedTrades || 0), 0),
    complete: jobs.filter(j => j.checklist.readyForStart).length,
    // Archived (P3-verified) jobs are excluded from the active tree, so no
    // job here is truly "completed" — the green chip simply won't render.
    completed: 0,
    scheduled: jobs.filter(j => j.checklist.readyForStart).length,
  };
}

function parseNodeKey(key) {
  const parts = key.split('|');
  const stage = parts[0].replace(/^s:/, '');
  const week = parts.find(p => p.startsWith('w:'))?.slice(2);
  const terr = parts.find(p => p.startsWith('t:'))?.slice(2);
  return { stage, week, terr };
}

export default function PurchasingTreeHub() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const canEdit = ['admin', 'po_orderer', 'project_manager'].includes(user?.role);
  const navigate = useNavigate();
  const restored = useMemo(() => readSession(VIEW_KEY, null) || {}, []);
  const [markingArrivedId, setMarkingArrivedId] = useState(null);

  // Data — one shared read per collection (see @/lib/purchasingData). Materials and
  // reports are scoped to the jobs shown here, so the transfer is far smaller and
  // no longer silently truncated by a fixed record limit.
  const { data: quotes = [], isLoading } = usePurchasingUniverseQuotes();
  const { data: reports = [] } = usePurchasingReports();
  const { data: materialOrders = [] } = usePurchasingMaterialOrders();
  const { data: lineItems = [], isFetched: lineItemsFetched } = usePurchasingLineItems();
  const { data: roughLists = [] } = usePurchasingRoughLists();
  const { data: returns = [] } = usePurchasingReturns();

  // Materials are scoped server-side from the job list, so they resolve just after
  // it. Hold the spinner until both land rather than briefly rendering every job's
  // checklist against an empty material set.
  const dataReady = isLoading || (quotes.length > 0 && !lineItemsFetched);

  // Maps
  const reportMap = useMemo(() => { const m = {}; reports.forEach(r => { if (r.quote_id) m[r.quote_id] = r; }); return m; }, [reports]);
  // All sold jobs are surfaced in the Purchasing Hub (P1 verification is no
  // longer a hard gate). The P1 map is still computed so the optional
  // "P1 Verified" filter can narrow the list on demand.
  const p1Map = useMemo(() => computeP1VerifiedMap(quotes, reports), [quotes, reports]);
  // Archived jobs (P3 verified / Sold Paid in Full, add-ons inherit parent).
  const archivedSet = useMemo(() => computeArchivedSet(quotes, reports), [quotes, reports]);
  const ordersByQuote = useMemo(() => { const m = {}; materialOrders.forEach(o => { (m[o.quote_id] = m[o.quote_id] || []).push(o); }); return m; }, [materialOrders]);
  const itemsByQuote = useMemo(() => { const m = {}; lineItems.forEach(i => { (m[i.quote_id] = m[i.quote_id] || []).push(i); }); return m; }, [lineItems]);
  const roughByQuote = useMemo(() => { const m = {}; roughLists.forEach(r => { (m[r.quote_id] = m[r.quote_id] || []).push(r); }); return m; }, [roughLists]);

  // Add-on / AFS links — add-on quotes fold under their parent job, and their
  // MaterialOrders link to the parent quote's primary PO (parent_material_order_id).
  const quotesById = useMemo(() => quotesByIdMap(quotes), [quotes]);
  const childQuotesByParent = useMemo(() => buildChildQuotesByParent(quotes), [quotes]);
  const childOrdersByParent = useMemo(() => buildChildOrdersByParent(materialOrders), [materialOrders]);

  // Per-job summaries
  const jobs = useMemo(() => {
    return quotes.map(q => {
      const orders = ordersByQuote[q.id] || [];
      const primary = orders[0];
      const orderIds = orders.map(o => o.id);
      const jobReturns = returns.filter(r => orderIds.includes(r.material_order_id));
      const ctx = {
        quote: q,
        report: reportMap[q.id],
        mo: primary,
        lineItems: itemsByQuote[q.id] || [],
        roughLists: roughByQuote[q.id] || [],
        returns: jobReturns,
      };
      const checklist = buildChecklist(ctx);
      const days = daysUntilStart(q);
      const vendorNames = Array.from(new Set([
        ...orders.map(o => o.vendor_name).filter(Boolean),
        ...(itemsByQuote[q.id] || []).map(i => i.vendor_name).filter(Boolean),
      ]));
      const tradeStarts = Object.keys(q.trade_start_dates || {});
      const tradeContractors = q.trade_contractors || {};
      const unassignedTrades = tradeStarts.filter(t => !tradeContractors[t]).length;
      const pc = primary?.purchasing_checklist || {};
      const lastChecklistUpdate = Object.values(pc).map(v => v?.last_updated_at).filter(Boolean).sort().pop() || null;

      // Add-on / AFS children fold under this parent job: gather child quotes and
      // their MaterialOrders so the workspace surfaces them grouped under the parent.
      const childQs = childQuotesByParent[q.id] || [];
      const childOrds = childQs.flatMap((cq) => ordersByQuote[cq.id] || []);
      const childQuoteByOrder = {};
      childOrds.forEach((o) => {
        const cq = childQs.find((c) => c.id === o.quote_id);
        if (cq) childQuoteByOrder[o.id] = cq;
      });
      const familyOrders = [...orders, ...childOrds];

      return {
        quote: q,
        checklist,
        primaryOrder: primary,
        report: reportMap[q.id],
        lineItems: itemsByQuote[q.id] || [],
        roughLists: roughByQuote[q.id] || [],
        readinessPct: checklist.readinessPct,
        readyForStart: checklist.readyForStart,
        outstandingTaskCount: checklist.outstandingTaskCount,
        pendingApprovals: familyOrders.filter(o => o.approval_status === 'pending_approval').length,
        poTotal: familyOrders.reduce((s, o) => s + (Number(o.total_amount) || 0), 0),
        exceptions: checklist.exceptions,
        daysRemaining: days,
        startWeek: getStartWeek(q),
        territory: getJobTerritory(q),
        vendorNames,
        unassignedTrades,
        lastChecklistUpdate,
        addOnType: getAddOnType(q),
        parentQuoteNumber: q.parent_quote_id ? (quotesById[q.parent_quote_id]?.quote_number || '') : '',
        childQuotes: childQs,
        childOrders: childOrds,
        childQuoteByOrder,
      };
    });
  }, [quotes, reports, materialOrders, lineItems, roughLists, returns, reportMap, ordersByQuote, itemsByQuote, roughByQuote, childQuotesByParent, quotesById]);

  // Folded-in (default): add-on / AFS quotes nest under their parent job and are
  // removed from the top-level tree. Toggling re-surfaces them as standalone rows.
  const [showSeparateAddOns, setShowSeparateAddOns] = useState(() => {
    try { return sessionStorage.getItem('purchasing-tree-separate-addons') === '1'; } catch { return false; }
  });
  useEffect(() => { try { sessionStorage.setItem('purchasing-tree-separate-addons', showSeparateAddOns ? '1' : '0'); } catch {} }, [showSeparateAddOns]);

  // purchasingComplete set must be computed from the built checklists (readyForStart).
  const completeSet = useMemo(() => new Set(jobs.filter(j => j.readyForStart).map(j => j.quote.id)), [jobs]);
  // Active jobs only — archived (P3-verified / Sold Paid in Full) jobs are
  // excluded from the purchasing tree and surfaced in the Archived view instead.
  const jobsFinal = useMemo(() => {
    // Cancelled jobs are excluded from the purchasing tree (no "Cancelled" stage).
    let list = jobs.filter(j => !archivedSet.has(j.quote.id) && j.quote.status !== 'Cancelled');
    // Folded-in (default): add-on / AFS quotes nest under their parent job and are
    // removed from the top-level tree. Toggling re-surfaces them as standalone rows.
    if (!showSeparateAddOns) list = list.filter(j => !j.addOnType);
    return list.map(j => ({ ...j, stage: getPurchasingStage(j.quote, completeSet) }));
  }, [jobs, completeSet, archivedSet, showSeparateAddOns]);
  const archivedJobs = useMemo(() => jobs.filter(j => archivedSet.has(j.quote.id) && j.quote.status !== 'Cancelled'), [jobs, archivedSet]);
  // Active jobs with Payment 1 verified — surfaced in the dedicated P1 Verified view.
  const p1VerifiedJobs = useMemo(() => jobsFinal.filter(j => p1Map[j.quote.id] === true), [jobsFinal, p1Map]);

  // Filter state — restored from the last visit to this tab.
  const [filters, setFilters] = useState(() => restored.filters || { startWeek: '' });
  const [search, setSearch] = useState(() => {
    try { return sessionStorage.getItem('purchasingSearch') || ''; } catch { return ''; }
  });
  useEffect(() => {
    try { sessionStorage.setItem('purchasingSearch', search); } catch {}
  }, [search]);
  const [activeQuickView, setActiveQuickView] = useState(() => restored.activeQuickView ?? null);
  const [activeMetric, setActiveMetric] = useState(() => restored.activeMetric ?? null);
  const [drilldown, setDrilldown] = useState(null);
  const [selectedJobId, setSelectedJobId] = useState(() => sessionStorage.getItem(SEL_KEY) || null);
  const [viewMode, setViewMode] = useState(restored.viewMode || 'active'); // 'active' | 'p1_verified' | 'archived'
  const [linkingAddOns, setLinkingAddOns] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  // Expanded branches are restored too, so a returning user lands on the part of
  // the tree they were working in rather than a fully collapsed one.
  const [expanded, setExpanded] = useState(() => new Set(readSession(EXPANDED_KEY, [])));
  useEffect(() => { if (selectedJobId) sessionStorage.setItem(SEL_KEY, selectedJobId); }, [selectedJobId]);

  useEffect(() => {
    writeSession(VIEW_KEY, { filters, viewMode, activeQuickView, activeMetric });
  }, [filters, viewMode, activeQuickView, activeMetric]);
  useEffect(() => {
    writeSession(EXPANDED_KEY, [...expanded]);
  }, [expanded]);

  const filteredJobsRef = useRef([]);
  const treeScrollRef = useRef(null);
  const scrollSaveRef = useRef(null);
  // True while the saved position is being re-applied, so the restore's own
  // scroll events can't overwrite it with a value the layout clamped.
  const restoringRef = useRef(true);

  // Restore the tree's scroll position once the tree has actually rendered — the
  // hub shows a spinner until the job list and its materials land.
  useEffect(() => {
    if (dataReady) return;
    const target = Number(readSession(SCROLL_KEY, 0)) || 0;
    if (!target) { restoringRef.current = false; return; }
    let attempt = 0;
    let stable = 0;
    let timer;
    const apply = () => {
      const el = treeScrollRef.current;
      if (!el) { restoringRef.current = false; return; }
      if (Math.abs(el.scrollTop - target) > 4) { el.scrollTop = target; stable = 0; } else { stable++; }
      // The tree's keyboard-focus helper scrolls its first node into view as it
      // mounts — that lands just after this effect and would otherwise undo the
      // restore (and overwrite the saved position with its own). Hold the
      // position until the tree settles.
      if (stable < 3 && attempt < 12) { attempt++; timer = setTimeout(apply, 60); } else { restoringRef.current = false; }
    };
    apply();
    return () => clearTimeout(timer);
  }, [dataReady]);

  const handleTreeScroll = useCallback((e) => {
    if (restoringRef.current) return;
    const y = e.currentTarget.scrollTop;
    if (scrollSaveRef.current) clearTimeout(scrollSaveRef.current);
    scrollSaveRef.current = setTimeout(() => writeSession(SCROLL_KEY, y), 150);
  }, []);

  // Quick actions straight off a tree row: open the job's PO page without
  // selecting it first, or record that its materials arrived.
  const handleOpenPO = useCallback((job) => {
    if (job.quote) queryClient.setQueryData(['quote', job.quote.id], [job.quote]);
    if (job.lineItems) queryClient.setQueryData(['materialLines', job.quote.id], job.lineItems);
    navigate(`/material-order/${job.quote.id}`);
  }, [queryClient, navigate]);

  const handleMarkArrived = useCallback(async (job) => {
    const mo = job.primaryOrder;
    if (!mo?.id) {
      toast({ title: 'No purchase order for this job', description: 'Create one from the PO page first.', variant: 'destructive' });
      return;
    }
    if (mo.materials_arrived_date) return;
    setMarkingArrivedId(job.quote.id);
    try {
      await base44.entities.MaterialOrder.update(mo.id, {
        materials_arrived_date: new Date().toISOString().split('T')[0],
      });
      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      queryClient.invalidateQueries({ queryKey: ['purchasing-tree-items'] });
      toast({ title: `Materials marked arrived — ${job.quote.quote_number || job.quote.customer_name}` });
    } catch {
      toast({ title: 'Could not mark materials arrived', variant: 'destructive' });
    } finally {
      setMarkingArrivedId(null);
    }
  }, [toast, queryClient]);
  // When searching, auto-expand every parent that still contains a matching job.
  useEffect(() => {
    if (!search) return;
    const jobs = filteredJobsRef.current || [];
    setExpanded(prev => {
      const n = new Set(prev);
      jobs.forEach(j => {
        n.add(`s:${j.stage}`);
        n.add(`s:${j.stage}|w:${j.startWeek}`);
        n.add(`s:${j.stage}|w:${j.startWeek}|t:${j.territory}`);
      });
      return n;
    });
    // eslint-disable-next-line
  }, [search]);

  const toggleNode = useCallback((key) => {
    setExpanded(prev => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; });
  }, []);

  // Option lists for filters
  const consultants = useMemo(() => Array.from(new Set(jobsFinal.map(j => j.quote.sales_rep_name).filter(Boolean))).sort(), [jobsFinal]);
  const projectManagers = useMemo(() => Array.from(new Set(jobsFinal.map(j => j.quote.project_manager_name).filter(Boolean))).sort(), [jobsFinal]);
  const contractors = useMemo(() => Array.from(new Set(jobsFinal.flatMap(j => Object.values(j.quote.trade_contractors || {}).filter(Boolean)))).sort(), [jobsFinal]);
  const vendors = useMemo(() => Array.from(new Set(jobsFinal.flatMap(j => j.vendorNames))).sort(), [jobsFinal]);
  const territories = useMemo(() => Array.from(new Set(jobsFinal.map(j => j.territory).filter(Boolean))).sort((a, b) => (a === 'unassigned') - (b === 'unassigned')), [jobsFinal]);

  // Apply filters + search + quick view
  const filteredJobs = useMemo(() => {
    let result = jobsFinal;
    const f = filters;
    if (f.stage) result = result.filter(j => j.stage === f.stage);
    if (f.startWeek) {
      if (f.startWeek === 'next_6_weeks') result = result.filter(j => NEXT_6_WEEKS.includes(j.startWeek));
      else result = result.filter(j => j.startWeek === f.startWeek);
    }
    if (f.territory) result = result.filter(j => j.territory === f.territory);
    if (f.consultant) result = result.filter(j => j.quote.sales_rep_name === f.consultant);
    if (f.projectManager) result = result.filter(j => j.quote.project_manager_name === f.projectManager);
    if (f.contractor) result = result.filter(j => Object.values(j.quote.trade_contractors || {}).includes(f.contractor));
    if (f.vendor) result = result.filter(j => j.vendorNames.includes(f.vendor));
    if (f.readiness === 'ready') result = result.filter(j => j.readyForStart);
    if (f.readiness === 'not_ready') result = result.filter(j => !j.readyForStart);
    if (f.readiness === 'high') result = result.filter(j => j.readinessPct >= 75);
    if (f.readiness === 'mid') result = result.filter(j => j.readinessPct >= 40 && j.readinessPct < 75);
    if (f.readiness === 'low') result = result.filter(j => j.readinessPct < 40);
    if (f.exceptionsOnly) result = result.filter(j => j.exceptions > 0);
    if (f.needsApproval) result = result.filter(j => j.pendingApprovals > 0);
    if (f.overdueTasks) result = result.filter(j => j.daysRemaining !== null && j.daysRemaining < 0 && !j.readyForStart);
    // The dedicated P1 Verified view narrows the active tree to jobs whose
    // Payment 1 is verified (replaces the old "P1 Verified only" checkbox).
    if (viewMode === 'p1_verified') result = result.filter(j => p1Map[j.quote.id] === true);

    if (search) {
      const s = search.toLowerCase();
      result = result.filter(j =>
        (j.quote.quote_number || '').toLowerCase().includes(s) ||
        (j.quote.customer_name || '').toLowerCase().includes(s) ||
        (j.quote.customer_address || '').toLowerCase().includes(s) ||
        j.vendorNames.some(v => v.toLowerCase().includes(s)) ||
        (ordersByQuote[j.quote.id] || []).some(o => (o.order_number || '').toLowerCase().includes(s))
      );
    }

    // Quick views
    if (activeQuickView === 'my_tasks') result = result.filter(j => j.quote.project_manager_email === user?.email || j.quote.sales_rep_email === user?.email);
    if (activeQuickView === 'urgent') result = result.filter(j => ['overdue', 'this_week'].includes(j.startWeek));
    if (activeQuickView === 'two_weeks') result = result.filter(j => ['overdue', 'this_week', 'week_1', 'week_2'].includes(j.startWeek));
    if (activeQuickView === 'waiting_approval') result = result.filter(j => j.pendingApprovals > 0);
    if (activeQuickView === 'vendor_missing') result = result.filter(j => {
      const item = j.checklist.items.find(i => i.key === 'vendor_confirmation_received');
      return item && item.status !== 'complete';
    });
    if (activeQuickView === 'delivery_risk') result = result.filter(j => j.exceptions > 0 && j.checklist.items.some(i => i.key === 'materials_not_received_before_start' && i.status === 'blocked'));
    if (activeQuickView === 'overdue') result = result.filter(j => j.daysRemaining !== null && j.daysRemaining < 0);
    if (activeQuickView === 'complete') result = result.filter(j => j.readyForStart);

    // Metric filters
    if (activeMetric === 'starting_6w') result = result.filter(j => NEXT_6_WEEKS.includes(j.startWeek));
    if (activeMetric === 'not_ready') result = result.filter(j => !j.readyForStart);
    if (activeMetric === 'overdue_tasks') result = result.filter(j => j.daysRemaining !== null && j.daysRemaining < 0 && !j.readyForStart);
    if (activeMetric === 'pending_approval') result = result.filter(j => j.pendingApprovals > 0);
    if (activeMetric === 'materials_at_risk') result = result.filter(j => j.exceptions > 0 && j.checklist.items.some(i => i.key === 'materials_not_received_before_start' && i.status === 'blocked'));
    if (activeMetric === 'deliveries_this_week') {
      const now = new Date(); const sow = new Date(now); sow.setHours(0, 0, 0, 0); const day = sow.getDay(); sow.setDate(sow.getDate() - (day === 0 ? 6 : day - 1));
      const eow = new Date(sow); eow.setDate(eow.getDate() + 6);
      result = result.filter(j => { const dd = (ordersByQuote[j.quote.id] || []).map(o => o.delivery_date).filter(Boolean).sort()[0]; if (!dd) return false; const d = new Date(dd + 'T12:00:00'); return d >= sow && d <= eow; });
    }

    // Badge drilldown: scope to the clicked node + category
    if (drilldown) {
      const { stage, week, terr } = parseNodeKey(drilldown.nodeKey);
      result = result.filter(j => j.stage === stage && (!week || j.startWeek === week) && (!terr || j.territory === terr));
      const cat = drilldown.category;
      if (cat === 'requiringAction') result = result.filter(j => !j.readyForStart);
      else if (cat === 'overdueTasks') result = result.filter(j => j.daysRemaining !== null && j.daysRemaining < 0 && !j.readyForStart);
      else if (cat === 'pendingApprovals') result = result.filter(j => j.pendingApprovals > 0);
      else if (cat === 'unassignedTrades') result = result.filter(j => (j.unassignedTrades || 0) > 0);
      else if (cat === 'scheduled') result = result.filter(j => j.readyForStart);
      else if (cat === 'completed') result = result.filter(j => j.completed);
      else if (cat === 'complete') result = result.filter(j => j.readyForStart);
    }

    return result;
  }, [jobsFinal, filters, search, activeQuickView, activeMetric, drilldown, user, ordersByQuote, p1Map, viewMode]);
  filteredJobsRef.current = filteredJobs;

  // Group into tree
  const tree = useMemo(() => {
    const byStage = {};
    filteredJobs.forEach(j => {
      (byStage[j.stage] = byStage[j.stage] || []).push(j);
    });
    return PURCHASING_STAGES.filter(s => byStage[s] && byStage[s].length).map(stage => {
      const stageJobs = byStage[stage];
      // Already-started jobs (start date in the past) no longer get a dedicated
      // "Overdue / Already Started" week bucket — they surface as a flat list
      // directly under their stage. Future-start jobs still group by week → territory.
      const directJobs = stageJobs.filter(j => j.startWeek === 'overdue').sort((a, b) => {
        const da = a.daysRemaining ?? 9999; const db = b.daysRemaining ?? 9999;
        if (da !== db) return da - db;
        return b.outstandingTaskCount - a.outstandingTaskCount;
      });
      const futureJobs = stageJobs.filter(j => j.startWeek !== 'overdue');
      const byWeek = {};
      futureJobs.forEach(j => { (byWeek[j.startWeek] = byWeek[j.startWeek] || []).push(j); });
      const weeks = START_WEEK_TREE.filter(w => byWeek[w.value] && byWeek[w.value].length).map(week => {
        const weekJobs = byWeek[week.value];
        const byTerr = {};
        weekJobs.forEach(j => { (byTerr[j.territory] = byTerr[j.territory] || []).push(j); });
        const territories = Object.keys(byTerr).sort((a, b) => (a === 'unassigned') - (b === 'unassigned')).map(name => {
          const jobs = byTerr[name].sort((a, b) => {
            const da = a.daysRemaining ?? 9999; const db = b.daysRemaining ?? 9999;
            if (da !== db) return da - db;
            return b.outstandingTaskCount - a.outstandingTaskCount;
          });
          return { name, jobs, counts: countBadge(jobs) };
        });
        return { value: week.value, label: week.label, territories, counts: countBadge(weekJobs) };
      });
      return { name: stage, weeks, directJobs, counts: countBadge(stageJobs) };
    });
  }, [filteredJobs]);

  const allNodeKeys = useMemo(() => {
    const keys = [];
    tree.forEach(s => {
      keys.push(`s:${s.name}`);
      s.weeks.forEach(w => {
        keys.push(`s:${s.name}|w:${w.value}`);
        w.territories.forEach(t => keys.push(`s:${s.name}|w:${w.value}|t:${t.name}`));
      });
    });
    return keys;
  }, [tree]);
  const expandAll = useCallback(() => setExpanded(new Set(allNodeKeys)), [allNodeKeys]);
  const collapseAll = useCallback(() => setExpanded(new Set()), []);

  // Summary metrics (computed from ALL jobs, not filtered)
  const metrics = useMemo(() => {
    const starting6w = jobsFinal.filter(j => NEXT_6_WEEKS.includes(j.startWeek)).length;
    const notReady = jobsFinal.filter(j => !j.readyForStart && NEXT_6_WEEKS.includes(j.startWeek)).length;
    const overdueTasks = jobsFinal.filter(j => j.daysRemaining !== null && j.daysRemaining < 0 && !j.readyForStart).length;
    const pendingApproval = jobsFinal.reduce((s, j) => s + j.pendingApprovals, 0);
    const materialsAtRisk = jobsFinal.filter(j => j.exceptions > 0 && j.checklist.items.some(i => i.key === 'materials_not_received_before_start' && i.status === 'blocked')).length;
    const now = new Date(); const sow = new Date(now); sow.setHours(0, 0, 0, 0); const day = sow.getDay(); sow.setDate(sow.getDate() - (day === 0 ? 6 : day - 1));
    const eow = new Date(sow); eow.setDate(eow.getDate() + 6);
    const deliveriesThisWeek = jobsFinal.filter(j => { const dd = (ordersByQuote[j.quote.id] || []).map(o => o.delivery_date).filter(Boolean).sort()[0]; if (!dd) return false; const d = new Date(dd + 'T12:00:00'); return d >= sow && d <= eow; }).length;
    return { starting6w, notReady, overdueTasks, pendingApproval, materialsAtRisk, deliveriesThisWeek, activeMetric };
  }, [jobsFinal, ordersByQuote]);

  const selectedJob = useMemo(() => jobsFinal.find(j => j.quote.id === selectedJobId) || null, [jobsFinal, selectedJobId]);

  // Auto-expand the path to the selected job
  useEffect(() => {
    if (!selectedJob) return;
    setExpanded(prev => {
      const n = new Set(prev);
      n.add(`s:${selectedJob.stage}`);
      n.add(`s:${selectedJob.stage}|w:${selectedJob.startWeek}`);
      n.add(`s:${selectedJob.stage}|w:${selectedJob.startWeek}|t:${selectedJob.territory}`);
      return n;
    });
  }, [selectedJob]);

  // Badge drilldown: expand the drilled node; clear when filters/search/views change.
  useEffect(() => {
    if (drilldown) setExpanded(prev => { const n = new Set(prev); n.add(drilldown.nodeKey); return n; });
  }, [drilldown]);
  useEffect(() => { setDrilldown(null); }, [filters, search, activeQuickView, activeMetric]);

  const handleSaveOverride = useCallback(async (key, draft) => {
    const job = selectedJob;
    if (!job) return;
    const orders = ordersByQuote[job.quote.id] || [];
    const mo = orders[0];
    if (!mo?.id) {
      toast({ title: 'No purchase order for this job', description: 'Open the PO page to create one first.', variant: 'destructive' });
      return;
    }
    const existing = mo.purchasing_checklist || {};
    const next = { ...existing, [key]: { ...draft, last_updated_by: user?.email || '', last_updated_at: new Date().toISOString() } };
    try {
      await base44.entities.MaterialOrder.update(mo.id, { purchasing_checklist: next });
      queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
      toast({ title: 'Checklist item updated' });
    } catch {
      toast({ title: 'Could not update checklist item', variant: 'destructive' });
    }
  }, [selectedJob, ordersByQuote, user, queryClient, toast]);

  const handleMetric = useCallback((m) => {
    setActiveMetric(m);
    setActiveQuickView(null);
    if (m) {
      setFilters(f => ({ ...f, startWeek: (m === 'starting_6w' || m === 'not_ready') ? 'next_6_weeks' : '', readiness: m === 'not_ready' ? 'not_ready' : '', needsApproval: m === 'pending_approval', overdueTasks: m === 'overdue_tasks' }));
    }
  }, []);

  if (dataReady) {
    return <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;
  }

  return (
    <div className="space-y-3">
      <HubHeroHeader
        image="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/4cd1ac048_generated_c8d23642.png"
        alt="Organized construction supply warehouse with staged materials"
        title="Purchasing Hub"
        subtitle="Materials · POs · Delivery"
        counts={[
          { value: jobsFinal.length, label: 'in the tree' },
          { value: archivedJobs.length, label: 'archived' },
        ]}
        actions={
          <button
            onClick={() => setManualOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] text-sm font-semibold text-[#22262a] hover:bg-[#22262a]/5 transition-colors"
            title="What does everything on this hub mean?"
          >
            <BookOpen className="w-4 h-4" /> Hub Manual
          </button>
        }
      />
      <PurchasingSummary metrics={metrics} onMetric={handleMetric} />

      {/* Active / Archived view toggle */}
      <div className="flex flex-wrap items-center gap-2 justify-between">
        <div className="flex gap-2">
          <button
            onClick={() => setViewMode('active')}
            className={`px-3.5 py-1.5 rounded-lg text-sm font-medium border transition-all ${viewMode === 'active' ? 'bg-primary text-primary-foreground border-primary' : 'bg-card border-border text-muted-foreground hover:border-primary/40'}`}
          >
            Active ({jobsFinal.length})
          </button>
          <button
            onClick={() => setViewMode('p1_verified')}
            className={`px-3.5 py-1.5 rounded-lg text-sm font-medium border transition-all ${viewMode === 'p1_verified' ? 'bg-primary text-primary-foreground border-primary' : 'bg-card border-border text-muted-foreground hover:border-primary/40'}`}
          >
            P1 Verified ({p1VerifiedJobs.length})
          </button>
          <button
            onClick={() => setViewMode('archived')}
            className={`px-3.5 py-1.5 rounded-lg text-sm font-medium border transition-all ${viewMode === 'archived' ? 'bg-primary text-primary-foreground border-primary' : 'bg-card border-border text-muted-foreground hover:border-primary/40'}`}
          >
            Archived ({archivedJobs.length})
          </button>
        </div>
        {viewMode !== 'archived' && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowSeparateAddOns(v => !v)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${showSeparateAddOns ? 'bg-primary/10 text-primary border-primary/30' : 'bg-card border-border text-muted-foreground hover:border-primary/40'}`}
              title="When off, add-on / AFS quotes fold under their parent job"
            >
              {showSeparateAddOns ? '✓ ' : ''}Show add-ons separately
            </button>
            {user?.role === 'admin' && (
              <button
                onClick={async () => {
                  setLinkingAddOns(true);
                  try {
                    const res = await base44.functions.invoke('linkAddonMaterialOrders', {});
                    toast({ title: `Linked ${res.data?.linked ?? 0} add-on PO${(res.data?.linked ?? 0) !== 1 ? 's' : ''}` });
                    queryClient.invalidateQueries({ queryKey: ['materialOrders'] });
                  } catch { toast({ title: 'Backfill failed', variant: 'destructive' }); }
                  finally { setLinkingAddOns(false); }
                }}
                disabled={linkingAddOns}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-border bg-card text-muted-foreground hover:border-primary/40 disabled:opacity-50"
                title="One-time: link existing add-on POs to their parent quote's PO"
              >
                {linkingAddOns ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
                Link add-on POs
              </button>
            )}
          </div>
        )}
      </div>

      {viewMode === 'archived' ? (
        <div className="border border-border rounded-lg bg-card overflow-hidden">
          <div className="px-3 py-2 border-b bg-muted/30">
            <span className="text-sm font-semibold">Archived Jobs</span>
            <span className="text-xs text-muted-foreground ml-2">P3 verified / Sold Paid in Full — read only</span>
          </div>
          {archivedJobs.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">No archived jobs.</div>
          ) : (
            <div className="divide-y">
              {archivedJobs.map(j => (
                <div key={j.quote.id} className="flex items-center justify-between gap-3 px-3 py-2.5 hover:bg-muted/40 transition-colors">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-primary">{j.quote.quote_number}</span>
                      <span className="text-sm font-semibold truncate">{j.quote.customer_name}</span>
                      {j.quote.parent_quote_id && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-semibold shrink-0">Add-On</span>}
                    </div>
                    <p className="text-xs text-muted-foreground">{j.quote.renovation_type || '—'}{j.quote.customer_address ? ` · ${j.quote.customer_address}` : ''}</p>
                  </div>
                  <a href={`#/quote/${j.quote.id}`} className="text-xs text-primary hover:underline shrink-0">Open</a>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
      <>
      <PurchasingTreeFilters
        filters={filters} setFilters={setFilters} search={search} setSearch={setSearch}
        consultants={consultants} projectManagers={projectManagers} contractors={contractors}
        vendors={vendors} territories={territories}
        activeQuickView={activeQuickView} setActiveQuickView={(v) => { setActiveQuickView(v); setActiveMetric(null); }}
      />
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-3">
        {/* Tree (left) */}
        <div className="border border-border rounded-lg bg-card overflow-hidden flex flex-col" style={{ maxHeight: 'calc(100vh - 230px)' }}>
          <div className="flex items-center justify-between px-3 py-2 border-b bg-muted/30">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold">Purchasing Tree</span>
              <div className="flex items-center gap-1">
                <button onClick={expandAll} title="Expand all" className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground">
                  <ChevronsUpDown className="w-3.5 h-3.5" />
                </button>
                <button onClick={collapseAll} title="Collapse all" className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground">
                  <ChevronsDownUp className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {drilldown && (
                <button onClick={() => setDrilldown(null)} className="flex items-center gap-1 text-[11px] bg-primary/10 text-primary border border-primary/30 rounded px-1.5 py-0.5 hover:bg-primary/20">
                  {drilldown.category} drilldown
                  <X className="w-3 h-3" />
                </button>
              )}
              <span className="text-xs text-muted-foreground">{filteredJobs.length} jobs</span>
            </div>
          </div>
          <div className="overflow-y-auto p-1.5" ref={treeScrollRef} onScroll={handleTreeScroll}>
            <PurchasingTree
              stages={tree}
              expanded={expanded}
              toggleNode={toggleNode}
              selectedJobId={selectedJobId}
              onSelectJob={(job) => setSelectedJobId(job.quote.id)}
              onBadgeDrilldown={(nodeKey, category) => setDrilldown({ nodeKey, category })}
              drilldownKey={drilldown?.nodeKey || null}
              rowActions={{ canEdit, onOpenPO: handleOpenPO, onMarkArrived: handleMarkArrived, markingArrivedId }}
            />
          </div>
        </div>
        {/* Workspace (right) */}
        <div className="border border-border rounded-lg bg-card p-3 overflow-hidden" style={{ maxHeight: 'calc(100vh - 230px)' }}>
          <PurchasingJobWorkspace
            job={selectedJob}
            canEdit={canEdit}
            onSaveOverride={handleSaveOverride}
            orders={selectedJob ? (ordersByQuote[selectedJob.quote.id] || []) : []}
            childOrders={selectedJob?.childOrders || []}
            childQuoteByOrder={selectedJob?.childQuoteByOrder || {}}
          />
        </div>
      </div>
      </>
      )}
      <PurchasingHubManual open={manualOpen} onOpenChange={setManualOpen} />
    </div>
  );
}