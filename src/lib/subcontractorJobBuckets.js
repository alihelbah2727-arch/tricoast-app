import { parseISO, startOfDay, isBefore } from 'date-fns';

// Earliest known start date for a job (job start date, or the first trade start date)
export function getJobStartDate(quote) {
  const raw = [];
  if (quote?.job_start_date) raw.push(quote.job_start_date);
  Object.values(quote?.trade_start_dates || {}).forEach(d => { if (d) raw.push(d); });
  const parsed = raw
    .map(d => (typeof d === 'string' ? parseISO(d) : new Date(d)))
    .filter(d => d instanceof Date && !isNaN(d));
  if (!parsed.length) return null;
  return new Date(Math.min(...parsed.map(d => d.getTime())));
}

// A job counts as completed when it is archived (paid in full / job complete),
// or when every schedule task assigned for it is Completed.
// archivedIds is the set from computeArchivedSet for the contractor's own jobs.
export function isJobCompleted(quote, tasks = [], archivedIds = new Set()) {
  if (quote?.id && archivedIds.has(quote.id)) return true;
  const jobTasks = tasks.filter(t => t.quote_id === quote?.id);
  if (!jobTasks.length) return false;
  return jobTasks.every(t => t.status === 'Completed');
}

// A job's scope changed after it was sold: after-sold notes were updated, or an AFS
// change order was raised on it (afsChangeIds holds the parent ids of those add-ons).
export function hasScopeChanged(quote, afsChangeIds = new Set()) {
  return !!(quote?.scope_change_for_scheduling || afsChangeIds.has(quote?.id));
}

// Buckets a contractor's jobs for the hub KPIs.
// upcoming      — assigned work that has not started yet (start date today or later), not completed
// pending       — not yet accepted by the contractor, not completed
// active        — accepted by the contractor, not completed
// completed     — archived jobs, or every assigned task completed
// scopeChanged  — scope changed after the sale (after-sold notes updated or an AFS change order)
export function bucketJobs(quotes = [], tasks = [], now = new Date(), afsChangeIds = new Set(), archivedIds = new Set()) {
  const today = startOfDay(now);
  const buckets = { upcoming: [], pending: [], active: [], completed: [], scopeChanged: [] };

  quotes.forEach(q => {
    if (hasScopeChanged(q, afsChangeIds)) buckets.scopeChanged.push(q);
    if (isJobCompleted(q, tasks, archivedIds)) {
      buckets.completed.push(q);
      return;
    }
    if (q.job_accepted_by_contractor) buckets.active.push(q);
    else buckets.pending.push(q);

    const start = getJobStartDate(q);
    if (start && !isBefore(start, today)) buckets.upcoming.push(q);
  });

  return buckets;
}