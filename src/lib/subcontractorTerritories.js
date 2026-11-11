// Groups a subcontractor's assigned jobs into flat territory sections derived
// from each job's install address, so the My Work list can be scanned by area.
// Territory names come from the shared jobTerritory map; jobs with no usable
// address are collected under 'Unknown territory'.

import { getJobTerritory } from '@/lib/jobTerritory';

export const UNKNOWN_TERRITORY = 'Unknown territory';

// Address-first resolution: only the install address and its province fallback
// are considered (store name is ignored here — this is about where the work is).
export function getJobTerritoryFromAddress(quote) {
  const territory = getJobTerritory({
    customer_address: quote?.customer_address || '',
    region: quote?.region || '',
  });
  return !territory || territory === 'unassigned' ? UNKNOWN_TERRITORY : territory;
}

// Returns [{ territory, jobs }] with jobs kept in the order they were given
// (callers pass them already date-sorted), alphabetically by territory and
// with 'Unknown territory' last.
export function groupJobsByTerritory(jobs = []) {
  const groups = new Map();
  jobs.forEach(job => {
    const territory = getJobTerritoryFromAddress(job);
    if (!groups.has(territory)) groups.set(territory, []);
    groups.get(territory).push(job);
  });

  return [...groups.entries()]
    .map(([territory, list]) => ({ territory, jobs: list }))
    .sort((a, b) => {
      if (a.territory === UNKNOWN_TERRITORY) return 1;
      if (b.territory === UNKNOWN_TERRITORY) return -1;
      return a.territory.localeCompare(b.territory);
    });
}