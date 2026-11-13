// Builds the Subcontractor Hub's job tree: Territory → Start Week → Job.
// Mirrors the Scheduling Hub's tree so a subcontractor can scan their work the
// same way scheduling does, grouped by where the work is and when it starts.

import { format, startOfWeek } from 'date-fns';
import { getJobStartDate } from '@/lib/subcontractorJobBuckets';
import { getJobTerritoryFromAddress, UNKNOWN_TERRITORY } from '@/lib/subcontractorTerritories';

export const NO_START_WEEK = 'unscheduled';

// Monday-based start week key (yyyy-MM-dd), or 'unscheduled'.
export function getStartWeekKey(quote) {
  const d = getJobStartDate(quote);
  if (!d) return NO_START_WEEK;
  return format(startOfWeek(d, { weekStartsOn: 1 }), 'yyyy-MM-dd');
}

export function getStartWeekLabel(key) {
  if (!key || key === NO_START_WEEK) return 'No start date';
  return `Week of ${format(new Date(key + 'T12:00:00'), 'MMM d')}`;
}

// [{ territory, weeks: [{ value, label, jobs }] }] — territories alphabetical
// with 'Unknown territory' last, weeks chronological with 'No start date' last.
export function buildSubcontractorTree(jobs = []) {
  const byTerritory = new Map();

  jobs.forEach(job => {
    const territory = getJobTerritoryFromAddress(job);
    const week = getStartWeekKey(job);
    if (!byTerritory.has(territory)) byTerritory.set(territory, new Map());
    const weeks = byTerritory.get(territory);
    if (!weeks.has(week)) weeks.set(week, []);
    weeks.get(week).push(job);
  });

  return [...byTerritory.entries()]
    .map(([territory, weeks]) => ({
      territory,
      weeks: [...weeks.entries()]
        .map(([value, list]) => ({ value, label: getStartWeekLabel(value), jobs: list }))
        .sort((a, b) => a.value.localeCompare(b.value)),
    }))
    .sort((a, b) => {
      if (a.territory === UNKNOWN_TERRITORY) return 1;
      if (b.territory === UNKNOWN_TERRITORY) return -1;
      return a.territory.localeCompare(b.territory);
    });
}

// Every expandable node key, for "Expand all".
export function treeNodeKeys(tree = []) {
  const keys = [];
  tree.forEach(t => {
    keys.push(`t:${t.territory}`);
    t.weeks.forEach(w => keys.push(`t:${t.territory}|w:${w.value}`));
  });
  return keys;
}