import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { useAuth } from '@/lib/AuthContext';
import { Loader2, ChevronsDownUp, ChevronsUpDown, X } from 'lucide-react';
import {
  PM_STAGES, getPMStage, getProgressPct, countBadge, parseNodeKey,
  getStartWeek, getJobTerritory, daysUntilStart, getEarliestTradeStart,
  START_WEEK_TREE, NEXT_6_WEEKS,
} from './pmTree';
import PMSummary from './PMSummary';
import PMTreeFilters from './PMTreeFilters';
import PMJobWorkspace from './PMJobWorkspace';
// Reuse the generic tree renderer (it only needs job objects with the right shape).
import PurchasingTree from '@/components/purchasing/tree/PurchasingTree';
import { computeArchivedSet } from '@/lib/jobArchived';

const EXP_KEY = 'pm-tree-expanded';
const SEL_KEY = 'pm-tree-selected';

export default function PMTreeHub({ quotes, quoteReports, materialLineItems, roughMaterialLists }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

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

  // PM assignment scope
  const myJobs = useMemo(() => {
    if (!user) return [];
    return soldQuotes.filter(q => isAdmin || q.project_manager_email?.toLowerCase() === user.email?.toLowerCase());
  }, [soldQuotes, user, isAdmin]);

  const myActiveJobs = useMemo(
    () => myJobs.filter(q => reportMap[q.id]?.payment_2_verified),
    [myJobs, reportMap]
  );

  // Scope toggle (mirrors the old PM filter buttons).
  const [scope, setScope] = useState('my_jobs'); // 'my_jobs' | 'my_jobs_all' | 'all_sold'

  // Per-job summaries
  const jobs = useMemo(() => {
    return soldQuotes.map(q => {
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
      };
    });
  }, [soldQuotes, reportMap, itemsByQuote, roughMaterialLists, myJobs, myActiveJobs]);

  // Filter state
  const [filters, setFilters] = useState({ startWeek: 'next_6_weeks' });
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
  const [expanded, setExpanded] = useState(() => {
    try { return new Set(JSON.parse(sessionStorage.getItem(EXP_KEY) || '[]')); } catch { return new Set(); }
  });

  useEffect(() => { sessionStorage.setItem(EXP_KEY, JSON.stringify([...expanded])); }, [expanded]);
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
      jobs.forEach(j => {
        n.add(`s:${j.stage}`);
        n.add(`s:${j.stage}|w:${j.startWeek}`);
        n.add(`s:${j.stage}|w:${j.startWeek}|t:${j.territory}`);
      });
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
    let result = jobs;
    // Scope
    if (scope === 'my_jobs') result = result.filter(j => j.isMyActive);
    else if (scope === 'my_jobs_all') result = result.filter(j => j.isMyJob);
    // 'all_sold' keeps everything

    const f = filters;
    if (f.stage) result = result.filter(j => j.stage === f.stage);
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
      result = result.filter(j =>
        (j.quote.quote_number || '').toLowerCase().includes(s) ||
        (j.quote.customer_name || '').toLowerCase().includes(s) ||
        (j.quote.customer_address || '').toLowerCase().includes(s) ||
        (j.quote.renovation_type || '').toLowerCase().includes(s)
      );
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

    // Badge drilldown
    if (drilldown) {
      const { stage, week, terr } = parseNodeKey(drilldown.nodeKey);
      result = result.filter(j => j.stage === stage && (!week || j.startWeek === week) && (!terr || j.territory === terr));
      const cat = drilldown.category;
      if (cat === 'requiringAction') result = result.filter(j => !j.readyForStart);
      else if (cat === 'overdueTasks') result = result.filter(j => j.daysRemaining !== null && j.daysRemaining < 0 && !j.readyForStart);
      else if (cat === 'complete') result = result.filter(j => j.readyForStart);
    }

    return result;
  }, [jobs, scope, filters, search, activeQuickView, activeMetric, drilldown, roughMaterialLists]);
  filteredJobsRef.current = filteredJobs;

  // Group into tree (Stage → Week → Territory), preserving PM_STAGES order.
  const tree = useMemo(() => {
    const byStage = {};
    filteredJobs.forEach(j => { (byStage[j.stage] = byStage[j.stage] || []).push(j); });
    return PM_STAGES.filter(s => byStage[s] && byStage[s].length).map(stage => {
      const stageJobs = byStage[stage];
      const byWeek = {};
      stageJobs.forEach(j => { (byWeek[j.startWeek] = byWeek[j.startWeek] || []).push(j); });
      const weeks = START_WEEK_TREE.filter(w => byWeek[w.value] && byWeek[w.value].length).map(week => {
        const weekJobs = byWeek[week.value];
        const byTerr = {};
        weekJobs.forEach(j => { (byTerr[j.territory] = byTerr[j.territory] || []).push(j); });
        const territories = Object.keys(byTerr).sort((a, b) => (a === 'unassigned') - (b === 'unassigned')).map(name => {
          const tJobs = byTerr[name].sort((a, b) => {
            const da = a.daysRemaining ?? 9999; const db = b.daysRemaining ?? 9999;
            if (da !== db) return da - db;
            return b.outstandingTaskCount - a.outstandingTaskCount;
          });
          return { name, jobs: tJobs, counts: countBadge(tJobs) };
        });
        return { value: week.value, label: week.label, territories, counts: countBadge(weekJobs) };
      });
      return { name: stage, weeks, counts: countBadge(stageJobs) };
    });
  }, [filteredJobs]);

  // Expand top-level stage nodes on first build.
  useEffect(() => {
    if (expanded.size === 0 && tree.length > 0) {
      setExpanded(new Set(tree.map(s => `s:${s.name}`)));
    }
    // eslint-disable-next-line
  }, [tree.length]);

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
    const complete = myJobs.filter(j => j.status === 'Sold Paid in Full' || reportMap[j.id]?.payment_3_verified).length;
    return {
      ongoing: myActiveJobs.length,
      roughNotApproved, vocNotSent, etaConflicts, startingThisWeek, complete,
      activeMetric,
    };
  }, [myJobs, myActiveJobs, roughMaterialLists, itemsByQuote, reportMap]);

  const selectedJob = useMemo(() => jobs.find(j => j.quote.id === selectedJobId) || null, [jobs, selectedJobId]);

  // Auto-expand path to selected job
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

  useEffect(() => { if (drilldown) setExpanded(prev => { const n = new Set(prev); n.add(drilldown.nodeKey); return n; }); }, [drilldown]);
  useEffect(() => { setDrilldown(null); }, [filters, search, activeQuickView, activeMetric, scope]);

  const handleMetric = useCallback((m) => {
    setActiveMetric(m);
    setActiveQuickView(null);
    if (m) {
      setFilters(f => ({ ...f, startWeek: '', stage: '', readiness: m === 'complete' ? 'complete' : '', exceptionsOnly: m === 'eta_conflicts' }));
      if (m === 'ongoing') setScope('my_jobs');
      else if (m === 'complete') setScope('my_jobs_all');
    }
  }, []);

  return (
    <div className="space-y-3">
      <PMSummary metrics={metrics} onMetric={handleMetric} />

      {/* Scope toggle */}
      <div className="flex gap-2 flex-wrap">
        <button
          onClick={() => { setScope('my_jobs'); setActiveQuickView(null); setActiveMetric(null); }}
          className={`px-4 py-2 rounded-lg text-sm font-medium border transition-all ${scope === 'my_jobs' ? 'bg-teal-500 text-white border-teal-500' : 'bg-card border-border text-muted-foreground hover:border-teal-400'}`}
        >
          Ongoing Jobs ({myActiveJobs.length})
        </button>
        <button
          onClick={() => { setScope('my_jobs_all'); setActiveQuickView(null); setActiveMetric(null); }}
          className={`px-4 py-2 rounded-lg text-sm font-medium border transition-all ${scope === 'my_jobs_all' ? 'bg-teal-600 text-white border-teal-600' : 'bg-card border-border text-muted-foreground hover:border-teal-400'}`}
        >
          Assigned — Not Started ({myJobs.length})
        </button>
        <button
          onClick={() => { setScope('all_sold'); setActiveQuickView(null); setActiveMetric(null); }}
          className={`px-4 py-2 rounded-lg text-sm font-medium border transition-all ${scope === 'all_sold' ? 'bg-primary text-primary-foreground border-primary' : 'bg-card border-border text-muted-foreground hover:border-primary/40'}`}
        >
          All Projects ({soldQuotes.length})
        </button>
        <button
          onClick={() => { setScope('archived'); setActiveQuickView(null); setActiveMetric(null); }}
          className={`px-4 py-2 rounded-lg text-sm font-medium border transition-all ${scope === 'archived' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-card border-border text-muted-foreground hover:border-emerald-400'}`}
        >
          Archived ({archivedQuotes.length})
        </button>
      </div>

      {scope === 'archived' ? (
        <div className="border border-border rounded-lg bg-card overflow-hidden">
          <div className="px-3 py-2 border-b bg-muted/30">
            <span className="text-sm font-semibold">Archived Jobs</span>
            <span className="text-xs text-muted-foreground ml-2">P3 verified / Sold Paid in Full — read only</span>
          </div>
          {archivedQuotes.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">No archived jobs.</div>
          ) : (
            <div className="divide-y">
              {archivedQuotes.map(q => (
                <div key={q.id} className="flex items-center justify-between gap-3 px-3 py-2.5 hover:bg-muted/40 transition-colors">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-primary">{q.quote_number}</span>
                      <span className="text-sm font-semibold truncate">{q.customer_name}</span>
                      {q.parent_quote_id && <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-semibold shrink-0">Add-On</span>}
                    </div>
                    <p className="text-xs text-muted-foreground">{q.renovation_type || '—'}{q.customer_address ? ` · ${q.customer_address}` : ''}</p>
                  </div>
                  <a href={`#/quote/${q.id}`} className="text-xs text-primary hover:underline shrink-0">Open</a>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
      <>
      <PMTreeFilters
        filters={filters} setFilters={setFilters} search={search} setSearch={setSearch}
        consultants={consultants} projectManagers={projectManagers} territories={territories}
        activeQuickView={activeQuickView} setActiveQuickView={(v) => { setActiveQuickView(v); setActiveMetric(null); }}
      />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-3">
        {/* Tree (left) */}
        <div className="border border-border rounded-lg bg-card overflow-hidden flex flex-col" style={{ maxHeight: 'calc(100vh - 320px)' }}>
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
          <div className="overflow-y-auto p-1.5">
            <PurchasingTree
              stages={tree}
              expanded={expanded}
              toggleNode={toggleNode}
              selectedJobId={selectedJobId}
              onSelectJob={(job) => setSelectedJobId(job.quote.id)}
              onBadgeDrilldown={(nodeKey, category) => setDrilldown({ nodeKey, category })}
              drilldownKey={drilldown?.nodeKey || null}
            />
          </div>
        </div>
        {/* Workspace (right) */}
        <div className="border border-border rounded-lg bg-card p-4 overflow-y-auto" style={{ maxHeight: 'calc(100vh - 320px)' }}>
          <PMJobWorkspace job={selectedJob} roughLists={roughMaterialLists} />
        </div>
      </div>
      </>
      )}
    </div>
  );
}