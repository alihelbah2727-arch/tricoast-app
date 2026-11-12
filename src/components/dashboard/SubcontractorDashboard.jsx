import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Link } from 'react-router-dom';
import {
  HardHat, CheckCircle2, CalendarClock, AlertCircle,
  Wrench, MapPin, ShieldAlert,
} from 'lucide-react';
import { format, isAfter, isBefore, addDays, parseISO, startOfWeek } from 'date-fns';
import SubcontractorBriefing from '@/components/dashboard/SubcontractorBriefing';
import SubcontractorHero from '@/components/dashboard/SubcontractorHero';
import SubcontractorHubManual from '@/components/dashboard/SubcontractorHubManual';
import SubcontractorKpiCard from '@/components/dashboard/SubcontractorKpiCard';
import SubcontractorJobsList from '@/components/dashboard/SubcontractorJobsList';
import SubcontractorWorkFilters from '@/components/dashboard/SubcontractorWorkFilters';
import ScopeReviewAcksBanner from '@/components/shared/ScopeReviewAcksBanner';
import ContractorJobDetailSheet from '@/components/contractors/ContractorJobDetailSheet';
import JobGanttSheet from '@/components/dashboard/JobGanttSheet';
import { bucketJobs, getJobStartDate, isJobCompleted } from '@/lib/subcontractorJobBuckets';
import { computeArchivedSet } from '@/lib/jobArchived';

const TRADES = ['Labour', 'Plumbing', 'Electrical', 'HVAC', 'Tile', 'Carpentry', 'General'];

// KPI cards double as filters for the My Work list below the AI briefing
const JOB_KPIS = [
  { key: 'upcoming', label: 'Upcoming Jobs', sub: 'Assigned, not started', icon: CalendarClock, color: 'bg-blue-100 text-blue-700' },
  { key: 'active', label: 'Active Jobs', sub: 'Accepted & in progress', icon: HardHat, color: 'bg-orange-100 text-orange-700' },
  { key: 'pending', label: 'Pending Acceptance', sub: 'Waiting on you', icon: AlertCircle, color: 'bg-amber-100 text-amber-700' },
  { key: 'completed', label: 'Completed Jobs', sub: 'All tasks completed', icon: CheckCircle2, color: 'bg-emerald-100 text-emerald-700' },
  { key: 'scopeChanged', label: 'Scope Changed', sub: 'AFS or after-sold notes', icon: ShieldAlert, color: 'bg-rose-100 text-rose-700' },
];

export default function SubcontractorDashboard() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [manualOpen, setManualOpen] = useState(false);
  const [jobFilter, setJobFilter] = useState(null);
  const [detailJob, setDetailJob] = useState(null);
  const [ganttJob, setGanttJob] = useState(null);
  const [search, setSearch] = useState('');
  const [tradeFilter, setTradeFilter] = useState('all');
  const [renoFilter, setRenoFilter] = useState('all');
  const [startWeekFilter, setStartWeekFilter] = useState('all');
  const [pmFilter, setPmFilter] = useState('all');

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
  // subcontractor: they drop out of the active buckets and show as Completed.
  const archivedIds = useMemo(
    () => computeArchivedSet(myQuotes, quoteReports, { includeManual: false, includePayment3: true }),
    [myQuotes, quoteReports]
  );

  // Metrics — a completed or archived job never waits on the contractor
  const pendingAcceptance = useMemo(
    () => myQuotes.filter(q => !q.job_accepted_by_contractor && !isJobCompleted(q, contractorScheduleTasks, archivedIds)),
    [myQuotes, contractorScheduleTasks, archivedIds]
  );

  // KPI buckets for the job filters
  const jobBuckets = useMemo(
    () => bucketJobs(myQuotes, contractorScheduleTasks, new Date(), afsChangeQuoteIds, archivedIds),
    [myQuotes, contractorScheduleTasks, afsChangeQuoteIds, archivedIds]
  );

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

  const visibleJobs = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = jobFilter ? jobBuckets[jobFilter] : myQuotes;
    return list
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
  }, [jobBuckets, jobFilter, myQuotes, search, tradeFilter, renoFilter, startWeekFilter, pmFilter, contractorNameNorm, assignedTradesByQuote]);

  const activeFilterLabel = jobFilter ? JOB_KPIS.find(k => k.key === jobFilter)?.label : null;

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

  if (isLoading) {
    return (
      <div className="flex justify-center items-center py-20">
        <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Welcome header — executive header treatment, subcontractor content */}
      <SubcontractorHero
        name={user?.full_name || 'Subcontractor'}
        jobCount={myQuotes.length}
        pendingCount={pendingAcceptance.length}
        onOpenManual={() => setManualOpen(true)}
      />

      {/* KPI cards */}
      <section>
        <div className="flex items-center gap-2 mb-4">
          <span className="h-4 w-1 rounded-full bg-gradient-to-b from-orange-400 to-emerald-400" />
          <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider">My Jobs at a Glance</h2>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {JOB_KPIS.map(kpi => (
            <SubcontractorKpiCard
              key={kpi.key}
              label={kpi.label}
              value={jobBuckets[kpi.key].length}
              sub={kpi.sub}
              icon={kpi.icon}
              color={kpi.color}
              active={jobFilter === kpi.key}
              onClick={() => setJobFilter(prev => (prev === kpi.key ? null : kpi.key))}
            />
          ))}
        </div>
      </section>

      {/* Scope reviews this subcontractor still has to acknowledge */}
      <ScopeReviewAcksBanner jobs={myQuotes} linkTo={(job) => `/contractor-dashboard?job=${job.id}`} />

      {/* AI Briefing */}
      <SubcontractorBriefing
        myQuotes={myQuotes}
        pendingAcceptance={pendingAcceptance}
        upcomingTasks={upcomingTasks}
        overdueTasks={overdueTasks}
        completedTasks={completedTasks}
        materialsPending={materialsPending}
      />

      {/* My Work — filtered by the KPI card selected above */}
      <SubcontractorJobsList
        jobs={visibleJobs}
        tasks={contractorScheduleTasks}
        contractorName={contractorLookupName}
        afsChangeQuoteIds={afsChangeQuoteIds}
        archivedIds={archivedIds}
        filterLabel={activeFilterLabel}
        onClear={() => setJobFilter(null)}
        onSelectJob={setDetailJob}
        onViewGantt={setGanttJob}
        hasQueryFilters={hasQueryFilters}
        filters={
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
            onClear={() => {
              setSearch(''); setTradeFilter('all'); setRenoFilter('all');
              setStartWeekFilter('all'); setPmFilter('all');
            }}
          />
        }
      />

      {/* Per-job Gantt schedule, scoped to the job you picked */}
      <JobGanttSheet
        job={ganttJob}
        open={!!ganttJob}
        onOpenChange={(o) => !o && setGanttJob(null)}
        contractorName={contractorLookupName || ''}
      />

      {/* Job details open in a centered modal, right here on the dashboard */}
      <ContractorJobDetailSheet
        quote={detailJob}
        open={!!detailJob}
        onOpenChange={(o) => !o && setDetailJob(null)}
        assignedItems={contractorLineItems}
        allMaterials={allMaterials}
        contractorLookupName={contractorLookupName}
        contractorEmail={user?.email}
        resolvedSubcontractor={resolvedSubcontractor}
        onAccepted={(updated) => {
          setDetailJob(updated);
          queryClient.invalidateQueries({ queryKey: ['contractorAllQuotes'] });
        }}
      />

      {/* Overdue alert */}
      {overdueTasks.length > 0 && (
        <section>
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-amber-800">
                {overdueTasks.length} task{overdueTasks.length !== 1 ? 's are' : ' is'} overdue
              </p>
              <p className="text-xs text-amber-700 mt-0.5">
                Please review and update the status in My Work.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Upcoming tasks list */}
      {upcomingTasks.length > 0 && (
        <section>
          <div className="flex items-center gap-2 mb-4">
            <span className="h-4 w-1 rounded-full bg-gradient-to-b from-orange-400 to-emerald-400" />
            <h2 className="text-sm font-bold text-slate-700 uppercase tracking-wider">Upcoming Schedule</h2>
          </div>
          <div className="rounded-2xl border border-slate-200/70 bg-white overflow-hidden">
            {upcomingTasks.map((tk, i) => {
              const quote = myQuotes.find(q => q.id === tk.quote_id);
              return (
                <Link
                  key={tk.id || i}
                  to="/contractor-dashboard"
                  className={`flex items-center gap-4 px-5 py-3.5 hover:bg-slate-50 transition-colors ${i !== 0 ? 'border-t border-slate-100' : ''}`}
                >
                  <div className="flex flex-col items-center justify-center w-14 shrink-0">
                    <span className="text-xs font-semibold text-slate-400 uppercase">
                      {format(parseISO(tk.start_date), 'MMM')}
                    </span>
                    <span className="text-xl font-bold text-slate-800 leading-none">
                      {format(parseISO(tk.start_date), 'd')}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-slate-800 truncate">{tk.name}</p>
                    <div className="flex items-center gap-3 mt-0.5 flex-wrap">
                      {tk.trade && (
                        <span className="flex items-center gap-1 text-xs text-slate-500">
                          <Wrench className="w-3 h-3" />{tk.trade}
                        </span>
                      )}
                      {quote?.customer_name && (
                        <span className="text-xs text-slate-500 truncate">{quote.customer_name}</span>
                      )}
                      {quote?.customer_address && (
                        <span className="flex items-center gap-1 text-xs text-slate-400 truncate">
                          <MapPin className="w-3 h-3" />{quote.customer_address}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className={`text-xs font-medium px-2.5 py-1 rounded-full shrink-0 ${
                    tk.status === 'In Progress' ? 'bg-amber-100 text-amber-700'
                    : tk.status === 'Delayed' ? 'bg-red-100 text-red-700'
                    : 'bg-slate-100 text-slate-600'
                  }`}>
                    {tk.status === 'NotStarted' ? 'To Do' : tk.status}
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <SubcontractorHubManual open={manualOpen} onOpenChange={setManualOpen} />
    </div>
  );
}