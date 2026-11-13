import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock, HardHat, AlertCircle, ShieldAlert,
  BookOpen, ChevronsDownUp, ChevronsUpDown, Loader2, X,
} from 'lucide-react';
import { format, startOfWeek } from 'date-fns';
import SubcontractorHubHeader from '@/components/dashboard/SubcontractorHubHeader';
import SubcontractorHubManual from '@/components/dashboard/SubcontractorHubManual';
import SubcontractorWorkFilters from '@/components/dashboard/SubcontractorWorkFilters';
import ScopeReviewAcksBanner from '@/components/shared/ScopeReviewAcksBanner';
import JobGanttSheet from '@/components/dashboard/JobGanttSheet';
import SubcontractorJobTree from '@/components/subcontractor/SubcontractorJobTree';
import SubcontractorJobWorkspace from '@/components/subcontractor/SubcontractorJobWorkspace';
import { getJobStartDate } from '@/lib/subcontractorJobBuckets';
import useSubcontractorWork from '@/lib/useSubcontractorWork';
import { buildSubcontractorTree, treeNodeKeys } from '@/lib/subcontractorTree';

// Job-state chips double as filters for the tree below the briefing.
const JOB_CHIPS = [
  { key: 'upcoming', label: 'Upcoming', icon: CalendarClock },
  { key: 'active', label: 'Active', icon: HardHat },
  { key: 'pending', label: 'Pending acceptance', icon: AlertCircle },
  { key: 'scopeChanged', label: 'Scope Changed', icon: ShieldAlert },
];

export default function SubcontractorDashboard() {
  const queryClient = useQueryClient();
  const [manualOpen, setManualOpen] = useState(false);
  // KPI cards on the dashboard deep-link here as /my-jobs?filter=<job state>,
  // so the tree opens already showing exactly the jobs that KPI counted.
  const initialFilter = new URLSearchParams(window.location.search).get('filter');
  const [viewMode, setViewMode] = useState(initialFilter === 'completed' ? 'completed' : 'active');
  const [jobFilter, setJobFilter] = useState(
    initialFilter && initialFilter !== 'completed' ? initialFilter : null
  );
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
    const params = new URLSearchParams(window.location.search);
    const jobId = params.get('job');
    if (jobId) setSelectedJobId(jobId);
  }, []);

  const {
    user,
    resolvedSubcontractor,
    contractorLookupName,
    contractorLineItems,
    contractorScheduleTasks,
    myQuotes,
    afsChangeQuoteIds,
    archivedIds,
    pendingAcceptance,
    jobBuckets,
    bucketIdSets,
    assignedTradesByQuote,
    startWeekOptions,
    pmOptions,
    allMaterials,
    isLoading,
  } = useSubcontractorWork();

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

      {/* Active / Completed view, with the job-state chips inside Active */}
      <div className="flex flex-wrap items-center gap-1.5 justify-between">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-muted/40 border border-border">
          <button
            onClick={() => { setViewMode('active'); setJobFilter(null); }}
            className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${viewMode === 'active' ? 'bg-teal-500 text-white' : 'text-muted-foreground hover:text-foreground hover:bg-muted'}`}
          >
            Active ({myQuotes.length - jobBuckets.completed.length})
          </button>
          <button
            onClick={() => { setViewMode('completed'); setJobFilter(null); }}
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