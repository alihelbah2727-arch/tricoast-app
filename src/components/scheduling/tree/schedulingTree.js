// Pure derivation helpers for the Scheduling Hub tree (Territory → Start Week → Job).
// Reuses the shared start-week / days-until-start derivations so the scheduling
// tree groups jobs consistently with the Purchasing and PM hubs.

import {
  getTerritory, getSchedulingStatus, hasSchedulingConflict, hasUnassignedTrades, startOfWeek,
} from '@/lib/schedulingCascade';
import { getStartWeek, daysUntilStart, START_WEEK_TREE, NEXT_6_WEEKS } from '@/lib/purchasingChecklist';

// Start-week buckets ordered most-urgent → least-urgent. "overdue" leads (jobs
// already started / past their start date), then the shared future-week ladder.
export const SCHED_WEEK_TREE = [
  { value: 'overdue', label: 'Overdue / Already Started' },
  ...START_WEEK_TREE,
];

export const SCHED_NEXT_6 = NEXT_6_WEEKS;

// Rolled-up badges for a tree node (matches the shape the shared JobRow/Badges expect).
export function countBadge(jobs) {
  return {
    total: jobs.length,
    requiringAction: jobs.filter(j => !j.readyForStart).length,
    overdueTasks: jobs.filter(j => j.daysRemaining !== null && j.daysRemaining < 0 && !j.readyForStart).length,
    pendingApprovals: jobs.reduce((s, j) => s + (j.pendingApprovals || 0), 0),
    unassignedTrades: jobs.reduce((s, j) => s + (j.unassignedTrades || 0), 0),
    complete: jobs.filter(j => j.readyForStart).length,
    completed: jobs.filter(j => j.completed).length,
    scheduled: jobs.filter(j => j.readyForStart && !j.completed).length,
  };
}

export function parseNodeKey(key) {
  const parts = key.split('|');
  const territory = parts[0].replace(/^s:/, '');
  const week = parts.find(p => p.startsWith('w:'))?.slice(2);
  return { territory, week };
}

// Build the Territory → Start Week → Job tree from a list of job summary objects.
// Each job must carry { territory, startWeek, daysRemaining, outstandingTaskCount, readyForStart }.
export function buildSchedulingTree(jobs) {
  const byTerr = {};
  jobs.forEach(j => { (byTerr[j.territory] = byTerr[j.territory] || []).push(j); });
  return Object.keys(byTerr)
    .sort((a, b) => (a === 'unassigned') - (b === 'unassigned') || a.localeCompare(b))
    .map(name => {
      const tJobs = byTerr[name];
      const byWeek = {};
      tJobs.forEach(j => { (byWeek[j.startWeek] = byWeek[j.startWeek] || []).push(j); });
      const weeks = SCHED_WEEK_TREE
        .filter(w => byWeek[w.value] && byWeek[w.value].length)
        .map(week => {
          const wJobs = byWeek[week.value].sort((a, b) => {
            // "New" stage (on-hold, no start date) → sort by sold date oldest → newest.
            if (a.stage === 'New' && b.stage === 'New') {
              return (a.quote?.sold_date || '').localeCompare(b.quote?.sold_date || '');
            }
            const da = a.daysRemaining ?? 9999;
            const db = b.daysRemaining ?? 9999;
            if (da !== db) return da - db;
            return b.outstandingTaskCount - a.outstandingTaskCount;
          });
          return { value: week.value, label: week.label, jobs: wJobs, counts: countBadge(wJobs) };
        });
      return { name, weeks, counts: countBadge(tJobs) };
    });
}

// Map a start-week bucket value to the Monday (YYYY-MM-DD) that anchors it.
// Used by bulk "Set delivery week" and drag-to-reassign-week: dropping a job
// onto a week node sets its job_start_date to that week's Monday.
export function weekBucketToMonday(value, now = new Date()) {
  if (value === 'none') return null;
  const base = startOfWeek(now);
  let weeksAhead = 0;
  switch (value) {
    case 'overdue':
    case 'this_week': weeksAhead = 0; break;
    case 'week_1': weeksAhead = 1; break;
    case 'week_2': weeksAhead = 2; break;
    case 'week_3': weeksAhead = 3; break;
    case 'week_4': weeksAhead = 4; break;
    case 'week_5': weeksAhead = 5; break;
    case 'week_6': weeksAhead = 6; break;
    case 'more_6': weeksAhead = 7; break;
    default: return null;
  }
  base.setDate(base.getDate() + weeksAhead * 7);
  return base.toISOString().slice(0, 10);
}

export { getTerritory, getSchedulingStatus, hasSchedulingConflict, hasUnassignedTrades, getStartWeek, daysUntilStart };