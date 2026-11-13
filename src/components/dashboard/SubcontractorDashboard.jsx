import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import {
  CalendarClock, HardHat, AlertCircle, ShieldAlert,
  BookOpen, ChevronsDownUp, ChevronsUpDown, Loader2, X,
} from 'lucide-react';
import { format, isAfter, isBefore, addDays, parseISO, startOfWeek } from 'date-fns';
import SubcontractorBriefing from '@/components/dashboard/SubcontractorBriefing';
import SubcontractorHubHeader from '@/components/dashboard/SubcontractorHubHeader';
import SubcontractorHubManual from '@/components/dashboard/SubcontractorHubManual';
import SubcontractorWorkFilters from '@/components/dashboard/SubcontractorWorkFilters';
import SubcontractorUpcomingSchedule from '@/components/dashboard/SubcontractorUpcomingSchedule';
import ScopeReviewAcksBanner from '@/components/shared/ScopeReviewAcksBanner';
import JobGanttSheet from '@/components/dashboard/JobGanttSheet';
import SubcontractorJobTree from '@/components/subcontractor/SubcontractorJobTree';
import SubcontractorJobWorkspace from '@/components/subcontractor/SubcontractorJobWorkspace';
import { bucketJobs, getJobStartDate, isJobCompleted } from '@/lib/subcontractorJobBuckets';
import { computeArchivedSet } from '@/lib/jobArchived';
import { buildSubcontractorTree, treeNodeKeys } from '@/lib/subcontractorTree';

// Job-state chips double as filters for the tree below the briefing.
const JOB_CHIPS = [
  { key: 'upcoming', label: 'Upcoming', icon: CalendarClock },
  { key: 'active', label: 'Active', icon: HardHat },
  { key: 'pending', label: 'Pending acceptance', icon: AlertCircle },
  { key: 'scopeChanged', label: 'Scope Changed', icon: ShieldAlert },
];

export default function SubcontractorDashboard() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [manualOpen, setManualOpen] = useState(false);
  const [viewMode, setViewMode] = useState('active'); // 'active' | 'completed'
  const [jobFilter, setJobFilter] = useState(null);
  const [selectedJobId, setSelectedJobId] = useState(null);
  const [ganttJob, setGanttJob] = useState(null);
  const [search, setSearch] = useState('');
  const [tradeFilter, setTradeFilter] = useState('all');
  const [renoFilter, setRenoFilter] = useState('all');
  const [startWeekFilter, setStartWeekFilter] = useState('all');
  const [pmFilter, setPmFilter] = useState('all');
  const [expanded, setExpanded] = useState(() => new Set());

  // Deep link from the scope review banner: /my-jobs?job=<id>
  useEffect(() => {
    const jobId = new URLSearchParams(window.location.search).get('job');
    if (jobId) setSelectedJobId(jobId);
  }, []);

  // Resolve the subcontractor record linked to this user (same logic as ContractorDashboard)
  const { data: resolvedSubcontractor } = useQuery({
    queryKey: ['subcontractor-for-user', user?.email, user?.full_name],
    queryFn: async () => {
      const all = await base44.entities.Subcontractor.list('name', 500);
      let found = all.find(s => s.name === user?.full_name);
      if (!found && user?.email) {
        found = all.find(s =>
          s.installer_email === user.email ||
          (s.installers || []).some(i => i.email === user.email) ||
          (s.contacts || []).some(c => c.email === user.email)
        );
      }
      return found || null;
    },
    enabled: !!(user?.full_name || user?.email),
    staleTime: 5 * 60 * 1000,
  });

  const contractorLookupName = resolvedSubcontractor?.name || user?.full_name;
  const contractorNameNorm = contractorLookupName?.toLowerCase();

  // Assigned scope line items + schedule tasks (source of truth for assignments)
  const { data: contractorLineItems = [] } = useQuery({
    queryKey: ['contractorAssignedLineItems', contractorNameNorm],
    queryFn: () => base44.entities.ServiceLineItem.filter({ assigned_contractor_name: contractorLookupName }, null, 500),
    enabled: !!contractorLookupName,
    staleTime: 60000,
  });

  const { data: contractorScheduleTasks = [] } = useQuery({
    queryKey: ['contractorAssignedScheduleTasks', contractorNameNorm],
    queryFn: () => base44.entities.ScheduleTask.filter({ assigned_contractor_name: contractorLookupName }, null, 500),
    enabled: !!contractorLookupName,
    staleTime: 60000,
  });

  const assignedQuoteIds = useMemo(() => {
    const ids = new Set();
    contractorLineItems.forEach(li => ids.add(li.quote_id));
    contractorScheduleTasks.forEach(tk => ids.add(tk.quote_id));
    return ids;
  }, [contractorLineItems, contractorScheduleTasks]);

  // All sold quotes, filtered to those assigned to this contractor
  const { data: allSoldQuotes = [], isLoading } = useQuery({
    queryKey: ['contractorAllQuotes', contractorLookupName],
    queryFn: () => base44.entities.Quote.filter({ status: { $in: ['Sold', 'Sold Paid in Full'] } }, '-updated_date', 500),
    enabled: !!contractorLookupName,
    staleTime: 60000,
  });

  // Only live assignments count: once scheduling removes a trade's contractor,
  // the job leaves that subcontractor's portal.
  const myQuotes = useMemo(
    () => allSoldQuotes.filter(q => assignedQuoteIds.has(q.id)),
    [allSoldQuotes, assignedQuoteIds]
  );

  // AFS change orders raised on this contractor's jobs — each one is a post-sale scope change
  const myQuoteIds = useMemo(() => myQuotes.map(q => q.id), [myQuotes]);
  const { data: afsChildQuotes = [] } = useQuery({
    queryKey: ['subcontractor-dash-afs-changes', myQuoteIds.join(',')],
    queryFn: () => base44.entities.Quote.filter({ parent_quote_id: { $in: myQuoteIds } }),
    enabled: myQuoteIds.length > 0,
    staleTime: 60000,
  });
  const afsChangeQuoteIds = useMemo(
    () => new Set(afsChildQuotes.map(a => a.parent_quote_id).filter(Boolean)),
    [afsChildQuotes]
  );

  // Job reports — payment 3 verified means the job is finished for the trade
  const { data: quoteReports = [] } = useQuery({
    queryKey: ['subcontractor-dash-quote-reports', myQuoteIds.join(',')],
    queryFn: () => base44.entities.QuoteReport.filter({ quote_id: { $in: myQuoteIds } }, null, 500),
    enabled: myQuoteIds.length > 0,
    staleTime: 60000,
  });

  // Archived jobs (job complete / paid in full) count as completed work for the
  // subcontractor: they drop out of the active tree and show as Completed.
  const archivedIds = useMemo(
    () => computeArchivedSet(myQuotes, quoteReports, { includeManual: false, includePayment3: true }),
    [myQuotes, quoteReports]
  );

  // Metrics — a completed or archived job never waits on the contractor
  const pendingAcceptance = useMemo(
    () => myQuotes.filter(q => !q.job_accepted_by_contractor && !isJobCompleted(q, contractorScheduleTasks, archivedIds)),
    [myQuotes, contractorScheduleTasks, archivedIds]
  );

  // Job-state buckets driving the chips and the Active/Completed split
  const jobBuckets = useMemo(
    () => bucketJobs(myQuotes, contractorScheduleTasks, new Date(), afsChangeQuoteIds, archivedIds),
    [myQuotes, contractorScheduleTasks, afsChangeQuoteIds, archivedIds]
  );
  const bucketIdSets = useMemo(() => {
    const map = {};
    Object.entries(jobBuckets).forEach(([key, list]) => { map[key] = new Set(list.map(q => q.id)); });
    return map;
  }, [jobBuckets]);

  // Trades this contractor holds on each job (assignment records + trade contractor map)
  const assignedTradesByQuote = useMemo(() => {
    const map = {};
    contractorLineItems.forEach(li => {
      if (!li.quote_id || !li.assigned_contractor_trade) return;
      (map[li.quote_id] = map[li.quote_id] || new Set()).add(li.assigned_contractor_trade);
    });
    return map;
  }, [contractorLineItems]);

  // Job start weeks (Monday-based) and PMs actually present in this contractor's work
  const startWeekOptions = useMemo(() => {
    const map = new Map();
    myQuotes.forEach(q => {
      const d = getJobStartDate(q);
      if (!d) return;
      const week = startOfWeek(d, { weekStartsOn: 1 });
      const key = format(week, 'yyyy-MM-dd');
      if (!map.has(key)) map.set(key, { value: key, label: `Week of ${format(week, 'MMM d')}` });
    });
    return Array.from(map.values()).sort((a, b) => a.value.localeCompare(b.value));
  }, [myQuotes]);

  const pmOptions = useMemo(() => {
    const names = new Set();
    myQuotes.forEach(q => { if (q.project_manager_name) names.add(q.project_manager_name); });
    return Array.from(names).sort();
  }, [myQuotes]);

  const hasQueryFilters = !!search.trim() || tradeFilter !== 'all' || renoFilter !== 'all'
    || startWeekFilter !== 'all' || pmFilter !== 'all';

  // The pool the tree draws from: Active (everything not completed) or Completed.
  const visibleJobs = useMemo(() => {
    const pool = viewMode === 'completed'
      ? jobBuckets.completed
      : myQuotes.filter(q => !bucketIdSets.completed.has(q.id));

    const chipFiltered = viewMode === 'active' && jobFilter
      ? pool.filter(q => bucketIdSets[jobFilter]?.has(q.id))
      : pool;

    const term = search.trim().toLowerCase();
    return chipFiltered
      .filter(q => {
        if (term) {
          const hit = [q.customer_name, q.quote_number, q.customer_address]
            .some(v => (v || '').toLowerCase().includes(term));
          if (!hit) return false;
        }
        if (tradeFilter !== 'all') {
          const liTrades = assignedTradesByQuote[q.id] ? Array.from(assignedTradesByQuote[q.id]) : [];
          if (!liTrades.includes(tradeFilter)) return false;
        }
        if (renoFilter !== 'all' && q.renovation_type !== renoFilter) return false;
        if (startWeekFilter !== 'all') {
          const d = getJobStartDate(q);
          if (!d) return false;
          if (format(startOfWeek(d, { weekStartsOn: 1 }), 'yyyy-MM-dd') !== startWeekFilter) return false;
        }
        if (pmFilter !== 'all' && (q.project_manager_name || '') !== pmFilter) return false;
        return true;
      })
      .sort((a, b) => {
        const da = getJobStartDate(a)?.getTime() ?? Number.MAX_SAFE_INTEGER;
        const db = getJobStartDate(b)?.getTime() ?? Number.MAX_SAFE_INTEGER;
        return da - db;
      });
  }, [viewMode, jobBuckets, myQuotes, bucketIdSets, jobFilter, search, tradeFilter, renoFilter, startWeekFilter, pmFilter, assignedTradesByQuote]);

  // Group into the Territory → Start Week tree
  const tree = useMemo(() => buildSubcontractorTree(visibleJobs), [visibleJobs]);

  const allNodeKeys = useMemo(() => treeNodeKeys(tree), [tree]);
  const toggleNode = useCallback((key) => {
    setExpanded(prev => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }, []);
  const expandAll = useCallback(() => setExpanded(new Set(allNodeKeys)), [allNodeKeys]);
  const collapseAll = useCallback(() => setExpanded(new Set()), []);

  const selectedJob = useMemo(
    () => myQuotes.find(q => q.id === selectedJobId) || null,
    [myQuotes, selectedJobId]
  );

  const activeFilterLabel = jobFilter ? JOB_CHIPS.find(c => c.key === jobFilter)?.label : null;

  const today = new Date();
  const upcomingTasks = useMemo(() => {
    return contractorScheduleTasks
      .filter(tk => tk.start_date && isAfter(parseISO(tk.start_date), addDays(today, -1)) && tk.status !== 'Completed')
      .sort((a, b) => new Date(a.start_date) - new Date(b.start_date))
      .slice(0, 6);
  }, [contractorScheduleTasks, today]);

  const overdueTasks = useMemo(() => {
    return contractorScheduleTasks.filter(tk =>
      tk.start_date && isBefore(parseISO(tk.start_date), today) && tk.status !== 'Completed'
    );
  }, [contractorScheduleTasks, today]);

  const completedTasks = useMemo(
    () => contractorScheduleTasks.filter(tk => tk.status === 'Completed'),
    [contractorScheduleTasks]
  );

  const quoteIds = myQuoteIds;
  const { data: allMaterials = [] } = useQuery({
    queryKey: ['subcontractor-dash-materials', quoteIds.join(',')],
    queryFn: () => Promise.all(quoteIds.map(qid => base44.entities.MaterialLineItem.filter({ quote_id: qid }))).then(r => r.flat()),
    enabled: quoteIds.length > 0,
    staleTime: 60000,
  });

  const materialsPending = useMemo(
    () => allMaterials.filter(m => m.material && !m.received_on_site).length,
    [allMaterials]
  );

  const clearFilters = () => {
    setSearch(''); setTradeFilter('all'); setRenoFilter('all');
    setStartWeekFilter('all'); setPmFilter('all');
  };

  if (isLoading) {
    return (
      <div className="flex justify-center items-center py-20">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <SubcontractorHubHeader
        contractorName={contractorLookupName}
        activeCount={myQuotes.length - jobBuckets.completed.length}
        completedCount={jobBuckets.completed.length}
        pendingCount={pendingAcceptance.length}
        actions={
          <button
            onClick={() => setManualOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border border-border bg-card text-muted-foreground hover:border-teal-400 hover:text-foreground transition-colors"
            title="What does everything on this hub mean?"
          >
            <BookOpen className="w-4 h-4" /> Hub Manual
          </button>
        }
      />

      {/* Scope reviews this subcontractor still has to acknowledge */}
      <ScopeReviewAcksBanner jobs={myQuotes} linkTo={(job) => `/my-jobs?job=${job.id}`} />

      {/* AI Briefing */}
      <SubcontractorBriefing
        myQuotes={myQuotes}
        pendingAcceptance={pendingAcceptance}
        upcomingTasks={upcomingTasks}
        overdueTasks={overdueTasks}
        completedTasks={completedTasks}
        materialsPending={materialsPending}
      />

      {/* Active / Completed view, with the job-state chips inside Active */}
      <div className="flex flex-wrap items-center gap-1.5 justify-between">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-muted/40 border border-border">
          <button
            onClick={() => setViewMode('active')}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${viewMode === 'active' ? 'bg-teal-500 text-white' : 'text-muted-foreground hover:text-foreground hover:bg-muted'}`}
          >
            Active ({myQuotes.length - jobBuckets.completed.length})
          </button>
          <button
            onClick={() => setViewMode('completed')}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${viewMode === 'completed' ? 'bg-emerald-600 text-white' : 'text-muted-foreground hover:text-foreground hover:bg-muted'}`}
            title="Finished and archived work"
          >
            Completed ({jobBuckets.completed.length})
          </button>
        </div>

        {viewMode === 'active' && (
          <div className="flex flex-wrap items-center gap-1.5">
            {JOB_CHIPS.map(chip => {
              const Icon = chip.icon;
              const active = jobFilter === chip.key;
              return (
                <button
                  key={chip.key}
                  onClick={() => setJobFilter(prev => (prev === chip.key ? null : chip.key))}
                  title={active ? 'Click again to show all jobs' : `Filter the tree to ${chip.label.toLowerCase()}`}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-all ${active ? 'bg-primary text-primary-foreground border-primary' : 'bg-card border-border text-muted-foreground hover:border-primary/40 hover:text-foreground'}`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {chip.label}
                  <span className={`text-[10px] font-bold ${active ? 'text-primary-foreground/80' : 'text-muted-foreground/70'}`}>
                    {jobBuckets[chip.key].length}
                  </span>
                </button>
              );
            })}
            {activeFilterLabel && (
              <button
                onClick={() => setJobFilter(null)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 text-white text-xs font-semibold px-2.5 py-1 hover:bg-slate-700 transition-colors"
              >
                {activeFilterLabel} <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
      </div>

      <SubcontractorWorkFilters
        search={search}
        onSearchChange={setSearch}
        trade={tradeFilter}
        onTradeChange={setTradeFilter}
        reno={renoFilter}
        onRenoChange={setRenoFilter}
        startWeek={startWeekFilter}
        onStartWeekChange={setStartWeekFilter}
        startWeekOptions={startWeekOptions}
        pm={pmFilter}
        onPmChange={setPmFilter}
        pmOptions={pmOptions}
        onClear={clearFilters}
      />

      {/* Tree (left) + selected job workspace (right) */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-2">
        <div className="border border-border rounded-lg bg-card overflow-hidden flex flex-col" style={{ maxHeight: 'calc(100vh - 240px)' }}>
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b bg-muted/30">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-semibold truncate">
                {viewMode === 'completed' ? 'Completed Jobs' : 'My Job Tree'}
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <button onClick={expandAll} title="Expand all" className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground">
                  <ChevronsUpDown className="w-3.5 h-3.5" />
                </button>
                <button onClick={collapseAll} title="Collapse all" className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground">
                  <ChevronsDownUp className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <span className="text-xs text-muted-foreground shrink-0">
              {visibleJobs.length} job{visibleJobs.length !== 1 ? 's' : ''}
              {tree.length > 0 && ` · ${tree.length} territor${tree.length !== 1 ? 'ies' : 'y'}`}
            </span>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto p-1.5">
            <SubcontractorJobTree
              tree={tree}
              expanded={expanded}
              toggleNode={toggleNode}
              expandAll={!!search.trim()}
              selectedJobId={selectedJobId}
              onSelectJob={(q) => setSelectedJobId(q.id)}
              onViewGantt={setGanttJob}
              tasks={contractorScheduleTasks}
              contractorName={contractorLookupName}
              afsChangeQuoteIds={afsChangeQuoteIds}
              archivedIds={archivedIds}
              emptyMessage={
                viewMode === 'completed'
                  ? 'No completed jobs yet.'
                  : hasQueryFilters || activeFilterLabel
                    ? 'No jobs match your filters.'
                    : 'No jobs assigned yet — they appear here once scheduling assigns you.'
              }
            />
          </div>
        </div>

        <div className="border border-border rounded-lg bg-card overflow-hidden flex flex-col" style={{ maxHeight: 'calc(100vh - 240px)' }}>
          <SubcontractorJobWorkspace
            quote={selectedJob}
            tasks={contractorScheduleTasks}
            archivedIds={archivedIds}
            assignedItems={contractorLineItems}
            allMaterials={allMaterials}
            contractorLookupName={contractorLookupName}
            contractorEmail={user?.email}
            resolvedSubcontractor={resolvedSubcontractor}
            onAccepted={(updated) => {
              setSelectedJobId(updated.id);
              queryClient.invalidateQueries({ queryKey: ['contractorAllQuotes'] });
            }}
          />
        </div>
      </div>

      {/* Task-level look-ahead + overdue alert */}
      <SubcontractorUpcomingSchedule
        tasks={upcomingTasks}
        overdueTasks={overdueTasks}
        jobs={myQuotes}
      />

      {/* Per-job Gantt schedule, scoped to the job you picked */}
      <JobGanttSheet
        job={ganttJob}
        open={!!ganttJob}
        onOpenChange={(o) => !o && setGanttJob(null)}
        contractorName={contractorLookupName || ''}
      />

      <SubcontractorHubManual open={manualOpen} onOpenChange={setManualOpen} />
    </div>
  );
}