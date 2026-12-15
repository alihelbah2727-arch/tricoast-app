// New UI: which regions a sales manager looks after, and the "My regions / All regions" switch.
//
// Owner decision 2026-12-14: there are two sales managers and they cover for each other.
// Each sees their own regions by default and can switch to all regions. This is a view
// filter only: the access rules still let a manager read every region (backend-changes B16).
//
// A manager's regions are User.managed_regions (set by an admin). Without it, the old
// dashboard read the manager's own `region` as a comma-separated list; that is the fallback.
// Records carry sub-regions ("Kelowna", "Red Deer", "BC") while managers' lists mix
// provinces and cities, so both sides are compared by province.
import { useMemo, useSyncExternalStore } from 'react';

const PROVINCE_OF = {
  alberta: 'Alberta', ab: 'Alberta', calgary: 'Alberta', edmonton: 'Alberta', 'red deer': 'Alberta',
  'british columbia': 'British Columbia', bc: 'British Columbia', 'b.c.': 'British Columbia',
  'vancouver - mainland': 'British Columbia', 'vancouver-mainland': 'British Columbia', vancouver: 'British Columbia',
  victoria: 'British Columbia', kelowna: 'British Columbia',
  ontario: 'Ontario', on: 'Ontario', gta: 'Ontario', ottawa: 'Ontario', toronto: 'Ontario',
  quebec: 'Quebec', qc: 'Quebec', montreal: 'Quebec', 'quebec city': 'Quebec',
};

/** The province a region name belongs to ("Kelowna" → "British Columbia"); '' for none. */
export function provinceOf(region) {
  const raw = String(region ?? '').trim();
  if (!raw || raw.toLowerCase() === 'null') return '';
  return PROVINCE_OF[raw.toLowerCase()] || raw;
}

/** The region names a manager looks after, as stored. */
export function managerRegions(user) {
  const managed = Array.isArray(user?.managed_regions) ? user.managed_regions.filter(Boolean) : [];
  const list = managed.length ? managed : String(user?.region || '').split(',').map((s) => s.trim()).filter(Boolean);
  return [...new Set(list)];
}

/** The provinces a manager looks after (a Set). Empty when none are set. */
export function managerProvinces(user) {
  return new Set(managerRegions(user).map(provinceOf).filter(Boolean));
}

/**
 * Whether a record with this region belongs to these provinces. A record with no region,
 * or a manager with no regions set, always matches: nothing is hidden by a missing value.
 */
export function inProvinces(region, provinces) {
  if (!provinces || provinces.size === 0) return true;
  const p = provinceOf(region);
  return !p || provinces.has(p);
}

// The switch is shared by every manager page and remembered on this computer.
const KEY = 'tc.managerRegionScope';
const listeners = new Set();
const readScope = () => {
  try { return globalThis.localStorage?.getItem(KEY) === 'all' ? 'all' : 'mine'; } catch { return 'mine'; }
};
let current = readScope();
export function setManagerScope(value) {
  current = value === 'all' ? 'all' : 'mine';
  try { globalThis.localStorage?.setItem(KEY, current); } catch { /* private window: not remembered */ }
  listeners.forEach((f) => f());
}
const subscribe = (f) => { listeners.add(f); return () => listeners.delete(f); };

/**
 * { isManager, scope, setScope, regions, provinces, label, filtering, inScope(region) }.
 * `filtering` is true when a manager is limited to their regions; for everyone else
 * (and a manager with no regions set) inScope always returns true.
 */
export function useManagerScope(user) {
  const scope = useSyncExternalStore(subscribe, () => current, () => 'mine');
  const isManager = user?.role === 'sales_manager';
  const regionsKey = managerRegions(user).join('|');
  return useMemo(() => {
    const regions = regionsKey ? regionsKey.split('|') : [];
    const provinces = new Set(regions.map(provinceOf).filter(Boolean));
    const filtering = isManager && scope === 'mine' && provinces.size > 0;
    return {
      isManager,
      scope,
      setScope: setManagerScope,
      regions,
      provinces,
      label: [...provinces].sort().join(', '),
      filtering,
      inScope: (region) => !filtering || inProvinces(region, provinces),
    };
  }, [isManager, scope, regionsKey]);
}
