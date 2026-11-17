// Builds the Subcontractor Hub's job tree: Territory → Job.
// Mirrors the Scheduling Hub's tree so a subcontractor can scan their work the
// same way scheduling does, grouped by where the work is.

import { getJobStartDate } from '@/lib/subcontractorJobBuckets';
import { getJobTerritoryFromAddress, UNKNOWN_TERRITORY } from '@/lib/subcontractorTerritories';

// [{ territory, jobs }] — territories alphabetical with 'Unknown territory'
// last, jobs earliest start first (jobs without a start date at the end).
export function buildSubcontractorTree(jobs = []) {
  const byTerritory = new Map();

  jobs.forEach(job => {
    const territory = getJobTerritoryFromAddress(job);
    if (!byTerritory.has(territory)) byTerritory.set(territory, []);
    byTerritory.get(territory).push(job);
  });

  return [...byTerritory.entries()]
    .map(([territory, list]) => ({
      territory,
      jobs: [...list].sort((a, b) => {
        const da = getJobStartDate(a)?.getTime() ?? Number.MAX_SAFE_INTEGER;
        const db = getJobStartDate(b)?.getTime() ?? Number.MAX_SAFE_INTEGER;
        return da - db;
      }),
    }))
    .sort((a, b) => {
      if (a.territory === UNKNOWN_TERRITORY) return 1;
      if (b.territory === UNKNOWN_TERRITORY) return -1;
      return a.territory.localeCompare(b.territory);
    });
}

// Every expandable node key, for "Expand all".
export function treeNodeKeys(tree = []) {
  return tree.map(t => `t:${t.territory}`);
}