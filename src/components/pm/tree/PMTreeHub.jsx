import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { Loader2, ChevronsDownUp, ChevronsUpDown, X, HardHat, AlertTriangle, ShieldCheck, Hammer, ArrowLeft } from 'lucide-react';
import { useIsMobile } from '@/hooks/use-mobile';
import {
  getPMStage, getProgressPct, countBadge,
  getStartWeek, getJobTerritory, daysUntilStart, getEarliestTradeStart,
  NEXT_6_WEEKS,
} from './pmTree';
import PMSummary from './PMSummary';
import RescheduleAlertsBanner from '@/components/scheduling/RescheduleAlertsBanner';
import PMTreeFilters from './PMTreeFilters';
import PMJobWorkspace from './PMJobWorkspace';
import PMRoughMaterialsPanel from './PMRoughMaterialsPanel';
// Reuse the generic tree renderer (it only needs job objects with the right shape).
import PurchasingTree from '@/components/purchasing/tree/PurchasingTree';
import EscalationsPanel from '@/components/escalations/EscalationsPanel';
import Warranties from '@/pages/Warranties';
import { computeArchivedSet } from '@/lib/jobArchived';
import { getAddOnType } from '@/lib/quoteUtils';
import { isAfsQuote } from '@/lib/jobAfsRollup';
import { quotesByIdMap, buildChildQuotesByParent } from '@/lib/purchasingAddOnLink';

const SEL_KEY = 'pm-tree-selected';

export default function PMTreeHub({ quotes, quoteReports, materialLineItems, roughMaterialLists }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  // On phones the tree and the workspace are shown one at a time so neither is
  // squeezed into a half-height panel.
  const isMobile = useIsMobile();
  const workspaceRef = useRef(null);

  // Maps
  const reportMap = useMemo(() => { const m = {}; quoteReports.forEach(r => { if (r.quote_id) m[r.quote_id] = r; }); return m; }, [quoteReports]);
  const itemsByQuote = useMemo(() => { const m = {}; materialLineItems.forEach(i => { (m[i.quote_id] = m[i.quote_id] || []).push(i); }); return m; }, [materialLineItems]);

  // Archived set (P3 verified / Sold Paid in Full; add-ons inherit parent).
  const archivedSet = useMemo(() => computeArchivedSet(quotes, quoteReports), [quotes, quoteReports]);

  // Sold, active jobs only — archived jobs are excluded from the PM tree and
  // surfaced in the dedicated "Archived" scope.
  const soldQuotes = useMemo(
    () => quotes.filter(q => (q.status === 'Sold' || q.status === 'Sold Paid in Full') && q.is_active !== false && !archivedSet.has(q.id)),
    [quotes, archivedSet]
  );
  const archivedQuotes = useMemo(
    () => quotes.filter(q => (q.status === 'Sold' || q.status === 'Sold Paid in Full') && archivedSet.has(q.id)),
    [quotes, archivedSet]
  );

  // Archived search + selected archived job (opens in the PM workspace).
  const [archivedSearch, setArchivedSearch] = useState('');
  const [selectedArchivedId, setSelectedArchivedId] = useState(null);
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
    const report = reportMap[q.id];
    const materials = itemsByQuote[q.id] || [];
    const progressPct = getProgressPct(q, materials, report);
    return {
      quote: q, report, materials,
      stage: getPMStage(q, report, materials),
      progressPct, readinessPct: progressPct, readyForStart: true,
      outstandingTaskCount: 0, pendingApprovals: 0, unassignedTrades: 0, exceptions: 0,
      daysRemaining: daysUntilStart(q), startWeek: getStartWeek(q), territory: getJobTerritory(q),
      lastChecklistUpdate: q.updated_date,
      addOnType: getAddOnType(q),
      childJobs: [],
    };
  }, [archivedQuotes, selectedArchivedId, reportMap, itemsByQuote]);

  // PM assignment scope
  // Only main jobs are tree rows. An AFS change order is part of its parent's job —
  // its scope, materials and payments all roll up there — so it never appears as a
  // row of its own or as a fold-out child in the tree.
  const mainJobs = useMemo(() => soldQuotes.filter(q => !isAfsQuote(q)), [soldQuotes]);

  const myJobs = useMemo(() => {
    if (!user) return [];
    return mainJobs.filter(q => isAdmin || q.project_manager_email?.toLowerCase() === user.email?.toLowerCase());
  }, [mainJobs, user, isAdmin]);

  const myJobIds = useMemo(() => new Set(myJobs.map(q => q.id)), [myJobs]);

  const myActiveJobs = useMemo(
    () => myJobs.filter(q => reportMap[q.id]?.payment_2_verified),
    [myJobs, reportMap]
  );

  // Add-on / AFS links — add-on quotes fold under their parent job, mirroring the
  // Purchasing hub. Children inherit the parent's stage/positioning when folded.
  // AFS change orders are linked to their parent job whatever their own status is:
  // a change order still pending approval has to stay visible on the job it was
  // raised against, so they are linked independently of the sold-only tree filter.
  const afsQuotesAll = useMemo(() => quotes.filter(q => isAfsQuote(q)), [quotes]);
  const linkedQuotes = useMemo(() => {
    const ids = new Set(soldQuotes.map(q => q.id));
    return [...soldQuotes, ...afsQuotesAll.filter(q => !ids.has(q.id))];
  }, [soldQuotes, afsQuotesAll]);

  const childQuotesByParent = useMemo(() => buildChildQuotesByParent(linkedQuotes), [linkedQuotes]);
  const quotesById = useMemo(() => quotesByIdMap(linkedQuotes), [linkedQuotes]);

  // Scope toggle (mirrors the old PM filter buttons).
  const [scope, setScope] = useState('my_jobs'); // 'my_jobs' | 'my_jobs_all' | 'all_sold'

  // Folded-in (default): add-on / AFS quotes nest under their parent job and are
  // removed from the top-level tree. Toggling re-surfaces them as standalone rows.
  const [showSeparateAddOns, setShowSeparateAddOns] = useState(() => {
    try { return sessionStorage.getItem('pm-tree-separate-addons') === '1'; } catch { return false; }
  });
  useEffect(() => { try { sessionStorage.setItem('pm-tree-separate-addons', showSeparateAddOns ? '1' : '0'); } catch {} }, [showSeparateAddOns]);

  // Jobs carrying an AFS change order — each one is a post-sale scope change.
  const afsChangeParentIds = useMemo(
    () => new Set(afsQuotesAll.map(q => q.parent_quote_id).filter(Boolean)),
    [afsQuotesAll]
  );

  // Per-job summaries
  const jobs = useMemo(() => {
    return mainJobs.map(q => {
      const report = reportMap[q.id];
      const materials = itemsByQuote[q.id] || [];
      const stage = getPMStage(q, report, materials);
      const progressPct = getProgressPct(q, materials, report);
      const onlineMats = materials.filter(m => m.source === 'Online');
      const earliest = getEarliestTradeStart(q);
      const etaConflicts = onlineMats.filter(m => {
        if (!m.eta || !earliest) return false;
        const d = new Date((m.eta.includes('T') ? m.eta : m.eta + 'T12:00:00'));
        return !isNaN(d.getTime()) && d > earliest;
      });
      const missingEta = onlineMats.filter(m => !m.eta).length;
      const missingContract = !q.customer_signature && !q.signed_contract_url;
      const p2Pending = !!report?.payment_1_verified && !report?.payment_2_verified;
      const roughLists = (roughMaterialLists || []).filter(r => r.quote_number === q.quote_number);
      const roughNotApproved = roughLists.length === 0 || !roughLists.some(r => r.status === 'approved');
      const vocNotSent = (q.voc_review_status || 'none') === 'none';
      const outstandingTaskCount =
        (missingContract ? 1 : 0) + (roughNotApproved ? 1 : 0) + (vocNotSent ? 1 : 0) +
        (p2Pending ? 1 : 0) + missingEta + etaConflicts.length;
      return {
        quote: q,
        report,
        materials,
        stage,
        progressPct,
        readinessPct: progressPct,
        readyForStart: stage === 'Complete',
        outstandingTaskCount,
        pendingApprovals: 0,
        unassignedTrades: 0,
        exceptions: etaConflicts.length,
        daysRemaining: daysUntilStart(q),
        startWeek: getStartWeek(q),
        territory: getJobTerritory(q),
        lastChecklistUpdate: q.updated_date,
        isMyJob: myJobs.some(mq => mq.id === q.id),
        isMyActive: myActiveJobs.some(mq => mq.id === q.id),
        addOnType: getAddOnType(q),
        parentQuoteNumber: q.parent_quote_id ? (quotesById[q.parent_quote_id]?.quote_number || '') : '',
        // Scope changed after sold: after-sold notes were updated or an AFS
        // change order was raised on this job.
        scopeChanged: !!q.scope_change_for_scheduling || afsChangeParentIds.has(q.id),
      };
    });
  }, [mainJobs, reportMap, itemsByQuote, roughMaterialLists, myJobs, myActiveJobs, quotesById, afsChangeParentIds]);

  const jobsById = useMemo(() => { const m = {}; jobs.forEach(j => { m[j.quote.id] = j; }); return m; }, [jobs]);
  const jobsWithChildren = useMemo(() => jobs.map(j => ({
    ...j,
    childJobs: showSeparateAddOns ? [] : (childQuotesByParent[j.quote.id] || []).map(cq => jobsById[cq.id]).filter(Boolean),
  })), [jobs, childQuotesByParent, jobsById, showSeparateAddOns]);

  // Filter state
  // Filter loads in a clear-all state (no default start-week restriction).
  const [filters, setFilters] = useState({ startWeek: '' });
  const [search, setSearch] = useState(() => {
    try { return sessionStorage.getItem('pmSearch') || ''; } catch { return ''; }
  });
  useEffect(() => {
    try { sessionStorage.setItem('pmSearch', search); } catch {}
  }, [search]);
  const [activeQuickView, setActiveQuickView] = useState(null);
  const [activeMetric, setActiveMetric] = useState(null);
  const [drilldown, setDrilldown] = useState(null);
  const [selectedJobId, setSelectedJobId] = useState(() => sessionStorage.getItem(SEL_KEY) || null);
  // Tree loads collapsed on every page load.
  const [expanded, setExpanded] = useState(() => new Set());
  useEffect(() => { if (selectedJobId) sessionStorage.setItem(SEL_KEY, selectedJobId); }, [selectedJobId]);

  // "Ongoing Jobs" (my_jobs) restricts to P2-verified jobs, which by definition have
  // already started — so future start-week buckets (week_1…week_6, more_6) are always
  // empty under that scope. When the user picks a future week, auto-widen the scope
  // to "Assigned — Not Started" so the upcoming jobs actually surface.
  useEffect(() => {
    const w = filters.startWeek;
    const isFutureWeek = w && !['', 'next_6_weeks', 'overdue', 'this_week', 'none'].includes(w);
    if (isFutureWeek && scope === 'my_jobs') {
      setScope('my_jobs_all');
    }
  }, [filters.startWeek]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleNode = useCallback((key) => {
    setExpanded(prev => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; });
  }, []);

  const filteredJobsRef = useRef([]);
  useEffect(() => {
    if (!search) return;
    const jobs = filteredJobsRef.current || [];
    setExpanded(prev => {
      const n = new Set(prev);
      jobs.forEach(j => { n.add(`t:${j.territory}`); });
      return n;
    });
    // eslint-disable-next-line
  }, [search]);

  // Option lists
  const consultants = useMemo(() => Array.from(new Set(jobs.map(j => j.quote.sales_rep_name).filter(Boolean))).sort(), [jobs]);
  const projectManagers = useMemo(() => Array.from(new Set(jobs.map(j => j.quote.project_manager_name).filter(Boolean))).sort(), [jobs]);
  const territories = useMemo(() => Array.from(new Set(jobs.map(j => j.territory).filter(Boolean))).sort((a, b) => (a === 'unassigned') - (b === 'unassigned')), [jobs]);

  // Apply scope + filters + search + quick views + metrics + drilldown
  const filteredJobs = useMemo(() => {
    let result = jobsWithChildren;
    // Scope
    if (scope === 'my_jobs') result = result.filter(j => j.isMyActive);
    else if (scope === 'my_jobs_all') result = result.filter(j => j.isMyJob);
    // 'all_sold' keeps everything

    // Folded-in (default): remove add-on quotes from the top-level tree — they
    // nest under their parent job instead. Toggling re-surfaces them as standalone rows.
    if (!showSeparateAddOns) result = result.filter(j => !j.addOnType);

    const f = filters;
    if (f.startWeek) {
      if (f.startWeek === 'next_6_weeks') result = result.filter(j => NEXT_6_WEEKS.includes(j.startWeek));
      else result = result.filter(j => j.startWeek === f.startWeek);
    }
    if (f.territory) result = result.filter(j => j.territory === f.territory);
    if (f.consultant) result = result.filter(j => j.quote.sales_rep_name === f.consultant);
    if (f.projectManager) result = result.filter(j => j.quote.project_manager_name === f.projectManager);
    if (f.readiness === 'complete') result = result.filter(j => j.readyForStart);
    if (f.readiness === 'not_complete') result = result.filter(j => !j.readyForStart);
    if (f.readiness === 'high') result = result.filter(j => j.progressPct >= 75);
    if (f.readiness === 'mid') result = result.filter(j => j.progressPct >= 40 && j.progressPct < 75);
    if (f.readiness === 'low') result = result.filter(j => j.progressPct < 40);
    if (f.exceptionsOnly) result = result.filter(j => j.exceptions > 0);

    if (search) {
      const s = search.toLowerCase();
      const matchJob = (j) =>
        (j.quote.quote_number || '').toLowerCase().includes(s) ||
        (j.quote.customer_name || '').toLowerCase().includes(s) ||
        (j.quote.customer_address || '').toLowerCase().includes(s) ||
        (j.quote.renovation_type || '').toLowerCase().includes(s);
      if (!showSeparateAddOns) {
        // Folded: keep a parent if it matches OR any of its nested children match;
        // narrow the nested children to the matching ones so the child isn't hidden.
        result = result
          .filter(j => matchJob(j) || (j.childJobs || []).some(matchJob))
          .map(j => ({ ...j, childJobs: (j.childJobs || []).filter(matchJob) }));
      } else {
        result = result.filter(matchJob);
      }
    }

    // Quick views
    if (activeQuickView === 'my_tasks') result = result.filter(j => j.isMyJob);
    if (activeQuickView === 'urgent') result = result.filter(j => ['overdue', 'this_week'].includes(j.startWeek));
    if (activeQuickView === 'two_weeks') result = result.filter(j => ['overdue', 'this_week', 'week_1', 'week_2'].includes(j.startWeek));
    if (activeQuickView === 'rough_not_approved') result = result.filter(j => {
      const roughLists = (roughMaterialLists || []).filter(r => r.quote_number === j.quote.quote_number);
      return roughLists.length === 0 || !roughLists.some(r => r.status === 'approved');
    });
    if (activeQuickView === 'voc_not_sent') result = result.filter(j => (j.quote.voc_review_status || 'none') === 'none');
    if (activeQuickView === 'eta_conflict') result = result.filter(j => j.exceptions > 0);
    if (activeQuickView === 'overdue') result = result.filter(j => j.daysRemaining !== null && j.daysRemaining < 0);
    if (activeQuickView === 'complete') result = result.filter(j => j.readyForStart);

    // Metrics
    if (activeMetric === 'ongoing') result = result.filter(j => j.isMyActive);
    if (activeMetric === 'rough_not_approved') result = result.filter(j => {
      const rl = (roughMaterialLists || []).filter(r => r.quote_number === j.quote.quote_number);
      return rl.length === 0 || !rl.some(r => r.status === 'approved');
    });
    if (activeMetric === 'voc_not_sent') result = result.filter(j => (j.quote.voc_review_status || 'none') === 'none');
    if (activeMetric === 'eta_conflicts') result = result.filter(j => j.exceptions > 0);
    if (activeMetric === 'starting_this_week') result = result.filter(j => ['overdue', 'this_week'].includes(j.startWeek));
    if (activeMetric === 'complete') result = result.filter(j => j.readyForStart);
    if (activeMetric === 'scope_changed') result = result.filter(j => j.scopeChanged);

    // Badge drilldown
    if (drilldown) {
      const terr = String(drilldown.nodeKey || '').replace(/^t:/, '');
      if (terr) result = result.filter(j => j.territory === terr);
      const cat = drilldown.category;
      if (cat === 'requiringAction') result = result.filter(j => !j.readyForStart);
      else if (cat === 'overdueTasks') result = result.filter(j => j.daysRemaining !== null && j.daysRemaining < 0 && !j.readyForStart);
      else if (cat === 'scheduled') result = result.filter(j => j.readyForStart && !j.completed);
      else if (cat === 'completed') result = result.filter(j => j.completed);
      else if (cat === 'complete') result = result.filter(j => j.readyForStart);
    }

    return result;
  }, [jobsWithChildren, scope, filters, search, activeQuickView, activeMetric, drilldown, roughMaterialLists, showSeparateAddOns]);
  filteredJobsRef.current = filteredJobs;

  // Group into tree (Territory → Jobs). There is no stage level: a job is reached
  // by picking its territory, then the job.
  const tree = useMemo(() => {
    const byTerr = {};
    filteredJobs.forEach(j => { (byTerr[j.territory] = byTerr[j.territory] || []).push(j); });
    const territories = Object.keys(byTerr).sort((a, b) => (a === 'unassigned') - (b === 'unassigned')).map(name => {
      const tJobs = byTerr[name].sort((a, b) => {
        const da = a.daysRemaining ?? 9999; const db = b.daysRemaining ?? 9999;
        if (da !== db) return da - db;
        return b.outstandingTaskCount - a.outstandingTaskCount;
      });
      return { name, jobs: tJobs, counts: countBadge(tJobs) };
    });
    if (territories.length === 0) return [];
    return [{ name: 'All Jobs', territories, counts: countBadge(filteredJobs) }];
  }, [filteredJobs]);

  const allNodeKeys = useMemo(
    () => tree.flatMap(g => g.territories.map(t => `t:${t.name}`)),
    [tree]
  );
  const expandAll = useCallback(() => setExpanded(new Set(allNodeKeys)), [allNodeKeys]);
  const collapseAll = useCallback(() => setExpanded(new Set()), []);

  // Summary metrics (computed from myJobs — mirrors the old PM StatCards).
  const metrics = useMemo(() => {
    const roughNotApproved = myJobs.filter(j => {
      const rl = (roughMaterialLists || []).filter(r => r.quote_number === j.quote_number);
      return rl.length === 0 || !rl.some(r => r.status === 'approved');
    }).length;
    const vocNotSent = myJobs.filter(j => (j.voc_review_status || 'none') === 'none').length;
    const etaConflicts = myJobs.reduce((s, j) => {
      const onlineMats = (itemsByQuote[j.id] || []).filter(m => m.source === 'Online');
      const earliest = getEarliestTradeStart(j);
      return s + onlineMats.filter(m => {
        if (!m.eta || !earliest) return false;
        const d = new Date(m.eta.includes('T') ? m.eta : m.eta + 'T12:00:00');
        return !isNaN(d.getTime()) && d > earliest;
      }).length;
    }, 0);
    const startingThisWeek = myJobs.filter(j => {
      const dd = getEarliestTradeStart(j);
      if (!dd) return false;
      const now = new Date(); const sow = new Date(now); sow.setHours(0, 0, 0, 0); const day = sow.getDay(); sow.setDate(sow.getDate() - (day === 0 ? 6 : day - 1));
      const eow = new Date(sow); eow.setDate(eow.getDate() + 6);
      return dd >= sow && dd <= eow;
    }).length;
    const complete = myJobs.filter(j => j.status === 'Sold Paid in Full').length;
    return {
      ongoing: myActiveJobs.length,
      roughNotApproved, vocNotSent, etaConflicts, startingThisWeek, complete,
      scopeChanged: myJobs.filter(j => j.scope_change_for_scheduling || afsChangeParentIds.has(j.id)).length,
      activeMetric,
    };
  }, [myJobs, myActiveJobs, roughMaterialLists, itemsByQuote, reportMap, afsChangeParentIds]);

  const selectedJob = useMemo(() => jobsWithChildren.find(j => j.quote.id === selectedJobId) || null, [jobsWithChildren, selectedJobId]);

  // Mobile: opening a job hides the tree, so bring the workspace into view.
  useEffect(() => {
    if (isMobile && selectedJob) {
      workspaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [isMobile, selectedJob?.quote?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-expand path to selected job
  useEffect(() => {
    if (!selectedJob) return;
    setExpanded(prev => {
      const n = new Set(prev);
      n.add(`t:${selectedJob.territory}`);
      return n;
    });
  }, [selectedJob]);

  useEffect(() => { if (drilldown) setExpanded(prev => { const n = new Set(prev); n.add(drilldown.nodeKey); return n; }); }, [drilldown]);
  useEffect(() => { setDrilldown(null); }, [filters, search, activeQuickView, activeMetric, scope]);

  const handleMetric = useCallback((m) => {
    setActiveMetric(m);
    setActiveQuickView(null);
    if (m) {
      setFilters(f => ({ ...f, startWeek: '', readiness: m === 'complete' ? 'complete' : '', exceptionsOnly: m === 'eta_conflicts' }));
      if (m === 'ongoing') setScope('my_jobs');
      else if (m === 'complete' || m === 'scope_changed') setScope('my_jobs_all');
    }
  }, []);

  return (
    <div className="space-y-3">
      {/* The page already renders the hub title in its hero on phones. */}
      <div className="hidden lg:flex items-center gap-3">
        <div className="p-2.5 rounded-xl bg-teal-500/10"><HardHat className="w-5 h-5 text-teal-600" /></div>
        <div>
          <h1 className="text-2xl font-bold">Project Manager Hub</h1>
          <p className="text-sm text-muted-foreground">Ongoing · Rough Materials · VOC</p>
        </div>
      </div>
      <div className="space-y-2.5">
        <RescheduleAlertsBanner />
      </div>

      <PMSummary metrics={metrics} onMetric={handleMetric} />

      {/* Scope toggle */}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        {/* One swipeable rail on phones instead of five stacked rows of tabs. */}
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 [&>button]:shrink-0 [&>button]:whitespace-nowrap">
          <button
            onClick={() => { setScope('my_jobs'); setActiveQuickView(null); setActiveMetric(null); }}
            className={`px-4 py-2 rounded-lg text-sm font-medium border transition-all ${scope === 'my_jobs' ? 'bg-teal-500 text-white border-teal-500' : 'bg-card border-border text-muted-foreground hover:border-teal-400'}`}
          >
            Ongoing Jobs ({showSeparateAddOns ? myActiveJobs.length : myActiveJobs.filter(q => !getAddOnType(q)).length})
          </button>
          <button
            onClick={() => { setScope('my_jobs_all'); setActiveQuickView(null); setActiveMetric(null); }}
            className={`px-4 py-2 rounded-lg text-sm font-medium border transition-all ${scope === 'my_jobs_all' ? 'bg-teal-600 text-white border-teal-600' : 'bg-card border-border text-muted-foreground hover:border-teal-400'}`}
          >
            Assigned — Not Started ({showSeparateAddOns ? myJobs.length : myJobs.filter(q => !getAddOnType(q)).length})
          </button>
          <button
            onClick={() => { setScope('all_sold'); setActiveQuickView(null); setActiveMetric(null); }}
            className={`px-4 py-2 rounded-lg text-sm font-medium border transition-all ${scope === 'all_sold' ? 'bg-primary text-primary-foreground border-primary' : 'bg-card border-border text-muted-foreground hover:border-primary/40'}`}
          >
            All Projects ({showSeparateAddOns ? jobs.length : jobs.filter(j => !j.addOnType).length})
          </button>
          <button
            onClick={() => { setScope('rough'); setActiveQuickView(null); setActiveMetric(null); }}
            className={`px-4 py-2 rounded-lg text-sm font-medium border transition-all inline-flex items-center gap-1.5 ${scope === 'rough' ? 'bg-amber-600 text-white border-amber-600' : 'bg-card border-border text-muted-foreground hover:border-amber-400'}`}
          >
            <Hammer className="w-4 h-4" /> Rough Materials Due
          </button>
          <button
            onClick={() => { setScope('archived'); setActiveQuickView(null); setActiveMetric(null); }}
            className={`px-4 py-2 rounded-lg text-sm font-medium border transition-all ${scope === 'archived' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-card border-border text-muted-foreground hover:border-emerald-400'}`}
          >
            Archived ({archivedQuotes.length})
          </button>
          <button
            onClick={() => { setScope('escalations'); setActiveQuickView(null); setActiveMetric(null); }}
            className={`px-4 py-2 rounded-lg text-sm font-medium border transition-all inline-flex items-center gap-1.5 ${scope === 'escalations' ? 'bg-red-600 text-white border-red-600' : 'bg-card border-border text-muted-foreground hover:border-red-400'}`}
          >
            <AlertTriangle className="w-4 h-4" /> Escalations
          </button>
          <button
            onClick={() => { setScope('warranties'); setActiveQuickView(null); setActiveMetric(null); }}
            className={`px-4 py-2 rounded-lg text-sm font-medium border transition-all inline-flex items-center gap-1.5 ${scope === 'warranties' ? 'bg-sky-600 text-white border-sky-600' : 'bg-card border-border text-muted-foreground hover:border-sky-400'}`}
          >
            <ShieldCheck className="w-4 h-4" /> Warranties
          </button>
        </div>
        {scope !== 'archived' && scope !== 'escalations' && scope !== 'warranties' && scope !== 'rough' && (
          <button
            onClick={() => setShowSeparateAddOns(v => !v)}
            className={`w-full justify-center sm:w-auto px-3 py-2 rounded-lg text-xs font-medium border transition-all ${showSeparateAddOns ? 'bg-primary/10 text-primary border-primary/30' : 'bg-card border-border text-muted-foreground hover:border-primary/40'}`}
            title="When off, add-on / AFS quotes fold under their parent job"
          >
            {showSeparateAddOns ? '✓ ' : ''}Show add-ons separately
          </button>
        )}
      </div>

      {scope === 'escalations' ? (
        <EscalationsPanel embedded />
      ) : scope === 'warranties' ? (
        <Warranties embedded />
      ) : scope === 'rough' ? (
        <PMRoughMaterialsPanel
          quotes={mainJobs}
          roughLists={roughMaterialLists}
          myJobIds={myJobIds}
          isAdmin={isAdmin}
        />
      ) : scope === 'archived' ? (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-3">
        <div className="border border-border rounded-lg bg-card overflow-hidden self-start">
          <div className="px-3 py-2 border-b bg-muted/30">
            <span className="text-sm font-semibold">Archived Jobs</span>
            <span className="text-xs text-muted-foreground ml-2">P3 verified / Sold Paid in Full — read only</span>
            <input
              type="text"
              value={archivedSearch}
              onChange={(e) => setArchivedSearch(e.target.value)}
              placeholder="Search archived jobs by quote #, customer, address..."
              className="mt-2 w-full h-8 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
          </div>
          {filteredArchivedQuotes.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">{archivedQuotes.length === 0 ? 'No archived jobs.' : 'No archived jobs match your search.'}</div>
          ) : (
            <div className="divide-y max-h-[60vh] overflow-y-auto">
              {filteredArchivedQuotes.map(q => (
                <div key={q.id} className={`flex items-center justify-between gap-3 px-3 py-2.5 hover:bg-muted/40 transition-colors ${selectedArchivedId === q.id ? 'bg-primary/5' : ''}`}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-primary">{q.quote_number}</span>
                      <span className="text-sm font-semibold truncate">{q.customer_name}</span>
                      {q.parent_quote_id && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-semibold shrink-0">Add-On</span>}
                    </div>
                    <p className="text-xs text-muted-foreground">{q.renovation_type || '—'}{q.customer_address ? ` · ${q.customer_address}` : ''}</p>
                  </div>
                  <button onClick={() => setSelectedArchivedId(q.id)} className="text-xs text-primary hover:underline shrink-0">Open</button>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="border border-border rounded-lg bg-card p-3 sm:p-4 overflow-y-auto lg:max-h-[calc(100vh-320px)]">
          <PMJobWorkspace
            job={selectedArchivedJob}
            roughLists={roughMaterialLists}
            childQuotes={[]}
            materialsByQuote={itemsByQuote}
          />
        </div>
        </div>
      ) : (
      <>
      <PMTreeFilters
        filters={filters} setFilters={setFilters} search={search} setSearch={setSearch}
        consultants={consultants} projectManagers={projectManagers} territories={territories}
        activeQuickView={activeQuickView} setActiveQuickView={(v) => { setActiveQuickView(v); setActiveMetric(null); }}
      />

      <div className="grid grid-cols-1 min-w-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-3">
        {/* Tree (left) — on phones it steps aside while a job is open. */}
        {(!isMobile || !selectedJob) && (
        <div className="min-w-0 border border-border rounded-lg bg-card overflow-hidden flex flex-col lg:max-h-[calc(100vh-320px)]">
          <div className="flex items-center justify-between px-3 py-2 border-b bg-muted/30">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold">PM Job Tree</span>
              <div className="flex items-center gap-1">
                <button onClick={expandAll} title="Expand all" className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"><ChevronsUpDown className="w-3.5 h-3.5" /></button>
                <button onClick={collapseAll} title="Collapse all" className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"><ChevronsDownUp className="w-3.5 h-3.5" /></button>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {drilldown && (
                <button onClick={() => setDrilldown(null)} className="flex items-center gap-1 text-[11px] bg-primary/10 text-primary border border-primary/30 rounded px-1.5 py-0.5 hover:bg-primary/20">
                  {drilldown.category} drilldown <X className="w-3 h-3" />
                </button>
              )}
              <span className="text-xs text-muted-foreground">{filteredJobs.length} jobs</span>
            </div>
          </div>
          <div className="p-1.5 lg:overflow-y-auto">
            <PurchasingTree
              stages={tree}
              expanded={expanded}
              toggleNode={toggleNode}
              selectedJobId={selectedJobId}
              onSelectJob={(job) => setSelectedJobId(job.quote.id)}
              onBadgeDrilldown={(nodeKey, category) => setDrilldown({ nodeKey, category })}
              drilldownKey={drilldown?.nodeKey || null}
              hideStages
            />
          </div>
        </div>
        )}
        {/* Workspace (right) */}
        {(!isMobile || selectedJob) && (
        <div ref={workspaceRef} className="min-w-0 border border-border rounded-lg bg-card p-3 sm:p-4 lg:overflow-y-auto lg:max-h-[calc(100vh-320px)]">
          {isMobile && (
            <button
              onClick={() => setSelectedJobId(null)}
              className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="w-4 h-4" /> Back to job list
            </button>
          )}
          <PMJobWorkspace
            job={selectedJob}
            roughLists={roughMaterialLists}
            childQuotes={(selectedJob?.childJobs || []).map(j => j.quote)}
            addOnQuotes={selectedJob ? (childQuotesByParent[selectedJob.quote.id] || []) : []}
            materialsByQuote={itemsByQuote}
          />
        </div>
        )}
      </div>
      </>
      )}
    </div>
  );
}