import { base44 } from '@/api/base44Client';

/**
 * Maps route planner preferences — shared by the ad-hoc address mode and the
 * consultant-day mode. Saved defaults live on the user profile
 * (User.route_planner_prefs); per-route overrides are kept in component state.
 *
 * NOTE on routing provider: drive legs are resolved with the public OSRM demo
 * server, which does NOT expose toll/highway avoidance. The avoid_tolls /
 * avoid_highways toggles are recorded and surfaced to the user, but we never
 * silently imply the constraints were applied — the planner shows a clear
 * notice whenever either is on.
 */

export const OFFICE_ADDRESS = '4 Abacus Road, Ontario, Canada';

export const DEFAULT_PREFS = {
  start_time: '08:00',
  finish_time: '17:00',
  route_order: 'nearest_first', // 'nearest_first' (shortest→furthest) | 'furthest_first' (furthest→shortest)
  return_to_office: true,
  avoid_tolls: false,
  avoid_highways: false,
};

// Default store-hours window used when no store hours are configured.
export const DEFAULT_STORE_WINDOW = { open: '06:00', close: '22:00' };

// The public OSRM demo server does not support toll/highway avoidance.
export const ROUTING_SUPPORTS_AVOID = false;

export function mergePrefs(saved = {}) {
  return { ...DEFAULT_PREFS, ...(saved || {}) };
}

// Haversine distance in km between two {lat, lng} points.
export function haversineKm(a, b) {
  const R = 6371;
  const d2r = (d) => (d * Math.PI) / 180;
  const dLat = d2r(b.lat - a.lat);
  const dLng = d2r(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(d2r(a.lat)) * Math.cos(d2r(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Reorder stops, keeping the first stop as the start anchor.
 *  - 'nearest_first': greedy nearest-neighbour from the start (shortest→furthest)
 *  - 'furthest_first': greedy furthest-neighbour from the start (furthest→shortest)
 */
export function orderStops(stops, order) {
  if (!stops?.length || stops.length <= 2) return stops;
  if (order !== 'nearest_first' && order !== 'furthest_first') return stops;
  const start = stops[0];
  const remaining = stops.slice(1);
  const ordered = [start];
  const cmp = order === 'nearest_first'
    ? (best, d) => d < best.d
    : (best, d) => d > best.d;
  let from = start;
  while (remaining.length) {
    let pick = 0;
    let best = { i: 0, d: order === 'nearest_first' ? Infinity : -1 };
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineKm(from, remaining[i]);
      if (i === 0 || cmp(best, d)) best = { i: d === best.d ? best.i : i, d };
      if (i === 0) { best = { i: 0, d }; }
    }
    const next = remaining.splice(best.i, 1)[0];
    ordered.push(next);
    from = next;
  }
  return ordered;
}

// Office geocode, cached for the session.
let _officeCoord = null;
let _officePromise = null;
export async function getOfficeCoord() {
  if (_officeCoord) return _officeCoord;
  if (_officePromise) return _officePromise;
  _officePromise = (async () => {
    try {
      const res = await base44.functions.invoke('geocodeAddresses', { addresses: [OFFICE_ADDRESS] });
      const hit = (res.data?.results || []).find((r) => typeof r.lat === 'number' && typeof r.lng === 'number');
      if (hit) _officeCoord = { lat: hit.lat, lng: hit.lng, title: 'Office — 4 Abacus Road' };
    } catch (e) { /* ignore — office return skipped */ }
    return _officeCoord;
  })();
  return _officePromise;
}

/**
 * Validate a finish time (HH:MM) against a store-hours window.
 * window = { open, close } | null → falls back to the default window.
 * Returns { ok, message?, window, usedDefault }.
 */
export function validateFinishTime(finish, window) {
  const w = window && window.open && window.close ? window : DEFAULT_STORE_WINDOW;
  const toMin = (t) => {
    const [h, m] = (t || '').split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  };
  const f = toMin(finish);
  const o = toMin(w.open);
  const c = toMin(w.close);
  const usedDefault = !window || !window.open || !window.close;
  if (f < o) return { ok: false, message: `Finish time ${finish} is before store hours (${w.open}).`, window: w, usedDefault };
  if (f > c) return { ok: false, message: `Finish time ${finish} is after store hours (${w.close}).`, window: w, usedDefault };
  return { ok: true, window: w, usedDefault };
}

/**
 * Compute the store-hours window for a consultant from their assigned stores.
 * Returns the widest window (earliest open, latest close) across matching
 * stores that have hours set, or null when none have hours configured.
 */
export function computeStoreWindow(stores, email) {
  const em = String(email || '').toLowerCase();
  const matched = (stores || []).filter((s) =>
    (s.representative_emails || []).some((e) => String(e).toLowerCase() === em),
  );
  if (!matched.length) return null;
  let open = null;
  let close = null;
  for (const s of matched) {
    if (s.store_hours_open && s.store_hours_close) {
      if (open === null || s.store_hours_open < open) open = s.store_hours_open;
      if (close === null || s.store_hours_close > close) close = s.store_hours_close;
    }
  }
  return open && close ? { open, close } : null;
}

// Fetch all stores (cached for the session) for store-window lookups.
let _storesCache = null;
export async function getStoresForWindow() {
  if (_storesCache) return _storesCache;
  try {
    const page = await base44.entities.StoreCatalog.list('store_number', 1000);
    _storesCache = page?.items || page || [];
  } catch (e) {
    _storesCache = [];
  }
  return _storesCache;
}