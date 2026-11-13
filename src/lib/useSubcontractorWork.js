import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/lib/AuthContext';
import { base44 } from '@/api/base44Client';
import { format, isAfter, isBefore, addDays, parseISO, startOfWeek } from 'date-fns';
import { bucketJobs, getJobStartDate, isJobCompleted } from '@/lib/subcontractorJobBuckets';
import { computeArchivedSet } from '@/lib/jobArchived';

/**
 * Single source of the subcontractor's assigned work: the subcontractor record
 * linked to the signed-in user, their scope line items and schedule tasks, the
 * sold jobs they are assigned to, AFS changes, archive state and material status.
 *
 * Shared by the subcontractor Dashboard (AI briefing + upcoming schedule) and the
 * My Jobs hub (job tree), so both read the same cached data instead of each
 * loading its own copy.
 */
export default function useSubcontractorWork() {
  const { user } = useAuth();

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

  // A completed or archived job never waits on the contractor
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

  // Trades this contractor holds on each job (assignment records only)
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

  const today = new Date();
  const upcomingTasks = useMemo(() => {
    return contractorScheduleTasks
      .filter(tk => tk.start_date && isAfter(parseISO(tk.start_date), addDays(today, -1)) && tk.status !== 'Completed')
      .sort((a, b) => new Date(a.start_date) - new Date(b.start_date))
      .slice(0, 6);
  }, [contractorScheduleTasks]);

  const overdueTasks = useMemo(() => {
    return contractorScheduleTasks.filter(tk =>
      tk.start_date && isBefore(parseISO(tk.start_date), today) && tk.status !== 'Completed'
    );
  }, [contractorScheduleTasks]);

  const completedTasks = useMemo(
    () => contractorScheduleTasks.filter(tk => tk.status === 'Completed'),
    [contractorScheduleTasks]
  );

  const { data: allMaterials = [] } = useQuery({
    queryKey: ['subcontractor-dash-materials', myQuoteIds.join(',')],
    queryFn: () => Promise.all(myQuoteIds.map(qid => base44.entities.MaterialLineItem.filter({ quote_id: qid }))).then(r => r.flat()),
    enabled: myQuoteIds.length > 0,
    staleTime: 60000,
  });

  const materialsPending = useMemo(
    () => allMaterials.filter(m => m.material && !m.received_on_site).length,
    [allMaterials]
  );

  return {
    user,
    resolvedSubcontractor,
    contractorLookupName,
    contractorLineItems,
    contractorScheduleTasks,
    myQuotes,
    myQuoteIds,
    afsChangeQuoteIds,
    archivedIds,
    pendingAcceptance,
    jobBuckets,
    bucketIdSets,
    assignedTradesByQuote,
    startWeekOptions,
    pmOptions,
    allMaterials,
    materialsPending,
    upcomingTasks,
    overdueTasks,
    completedTasks,
    isLoading,
  };
}