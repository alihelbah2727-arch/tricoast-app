/**
 * Meta lead routing by nearest Home Depot store.
 *
 * Meta (Facebook / Instagram) lead forms carry no store number, so the lead
 * cannot be routed with the normal store-number match. Instead:
 *   1. Geocode the lead's address / city / postal code (GeocodeCache-backed).
 *      A lead with no street address is geocoded from its city and postal code,
 *      which is all a Meta form usually captures.
 *   2. Geocode the stores in the system that could plausibly be nearest — the
 *      lead's postal district first, so a first-time run geocodes a handful of
 *      stores instead of the whole chain, with every result cached from then on.
 *   3. Take the nearest store by great-circle distance and route the lead through
 *      the standard store allocation (round-robin, rep percentages, capacity) for
 *      that store.
 *
 * Anything short of a real store-rep match leaves the lead unassigned: a lead
 * whose location cannot be geocoded, whose nearest store has no rep, or whose
 * nearest store has no eligible rep stays in Lead Intake for manual review. There
 * is deliberately no fallback to lead-type or region routing.
 *
 * Only Meta intake uses this — every other lead source keeps autoAssignRep.
 */

import { autoAssignRep } from "./autoAssignRep.ts";
import { geocodeAddress, haversineKm, leadAddress, normalizeAddress } from "./routeScheduling.ts";
import { isInCanada } from "./geoBounds.ts";

/** Upper bound on stores geocoded per lead when the postal district can't narrow the set. */
const CANDIDATE_CAP = 80;
/** Parallel Nominatim lookups — enough to stay quick without flooding the geocoder. */
const GEO_CONCURRENCY = 5;

export interface NearestStoreInput {
  renovation_type?: string | null;
  region?: string | null;
  address?: string | null;
  city?: string | null;
  postal_code?: string | null;
}

export interface MetaStoreAssignment {
  rep_email: string | null;
  rep_name: string | null;
  matched_rule: "store" | "none";
  store_number?: string;
  store_name?: string;
  store_distance_km?: number;
}

const UNASSIGNED: MetaStoreAssignment = { rep_email: null, rep_name: null, matched_rule: "none" };

/** First character of a Canadian postal code (the postal district), or "" when unparseable. */
export function postalDistrict(value?: string | null): string {
  const m = String(value || "").toUpperCase().replace(/\s+/g, "").match(/^([A-Z])\d[A-Z]/);
  return m ? m[1] : "";
}

/** The FSA (first three characters) of the postal code inside a store address, or "". */
export function storeFsa(address?: string | null): string {
  const m = String(address || "").toUpperCase().match(/\b([A-Z]\d[A-Z])\s*\d[A-Z]\d\b/);
  return m ? m[1] : "";
}

function storeAddress(store: any): string {
  return String(store?.address || "").trim();
}

/** Nearest of the geocoded stores to the lead's coordinates, or null when none resolved. */
export function pickNearestStore(
  leadCoords: { lat: number; lng: number },
  geoStores: { store: any; coords: { lat: number; lng: number } }[],
): { store: any; distance_km: number } | null {
  let best: { store: any; distance_km: number } | null = null;
  for (const entry of geoStores) {
    const distance_km = haversineKm(leadCoords, entry.coords);
    if (!best || distance_km < best.distance_km) best = { store: entry.store, distance_km };
  }
  return best;
}

/**
 * Store for a lead that could not be geocoded: the store in the lead's exact
 * postal FSA (a store and a home sharing an FSA are neighbours), else the one
 * store whose address names the lead's city. Anything ambiguous returns null —
 * a wrong store is worse than a blank one. Without this, a Meta lead whose
 * address can't be geocoded is routed later by a generic fallback that assigns a
 * rep but no store, leaving the Store column empty.
 */
export function matchStoreWithoutCoordinates(
  ctx: NearestStoreInput,
  stores: any[],
): any | null {
  const fsa = String(ctx.postal_code || '').toUpperCase().replace(/\s+/g, '').match(/^[A-Z]\d[A-Z]/);
  if (fsa) {
    const exact = stores.find((s: any) => storeFsa(s.address) === fsa[0]);
    if (exact) return exact;
  }
  const city = String(ctx.city || '').trim().toLowerCase();
  if (city.length >= 4) {
    const byCity = stores.filter((s: any) => storeAddress(s).toLowerCase().includes(city));
    if (byCity.length === 1) return byCity[0];
  }
  return null;
}

/** Resolve coordinates for each distinct store address, reading GeocodeCache first. */
async function resolveStoreCoords(
  base44: any,
  stores: any[],
): Promise<{ store: any; coords: { lat: number; lng: number } }[]> {
  const byKey = new Map<string, any[]>();
  for (const store of stores) {
    const key = normalizeAddress(storeAddress(store));
    if (!key) continue;
    const list = byKey.get(key);
    if (list) list.push(store);
    else byKey.set(key, [store]);
  }
  const keys = Array.from(byKey.keys());
  if (!keys.length) return [];

  const coords = new Map<string, { lat: number; lng: number }>();
  for (let i = 0; i < keys.length; i += 100) {
    try {
      const rows = await base44.asServiceRole.entities.GeocodeCache.filter({
        address_key: { $in: keys.slice(i, i + 100) },
      });
      for (const row of rows || []) {
        // A store point outside Canada is a bad match from an earlier lookup; leave
        // it uncached so the store is geocoded properly below.
        if (typeof row.lat === "number" && typeof row.lng === "number" && isInCanada(row.lat, row.lng)) {
          coords.set(row.address_key, { lat: row.lat, lng: row.lng });
        }
      }
    } catch {
      /* cache read is best-effort — uncached stores are geocoded below */
    }
  }

  const missing = keys.filter((k) => !coords.has(k));
  for (let i = 0; i < missing.length; i += GEO_CONCURRENCY) {
    const batch = missing.slice(i, i + GEO_CONCURRENCY);
    const settled = await Promise.all(
      batch.map((key) => geocodeAddress(base44, storeAddress(byKey.get(key)![0])).catch(() => null)),
    );
    settled.forEach((c, idx) => { if (c) coords.set(batch[idx], c); });
  }

  const out: { store: any; coords: { lat: number; lng: number } }[] = [];
  for (const [key, list] of byKey) {
    const c = coords.get(key);
    if (!c) continue;
    for (const store of list) out.push({ store, coords: c });
  }
  return out;
}

/**
 * Location queries for a lead, in order of precision.
 *
 * Meta forms often capture only a city and a postal code — sometimes just the
 * postal FSA ("M5H") — and no street address. Geocoding that whole line as if it
 * were a street address fails, so a lead without a street address is also
 * geocoded from the location fields it does have: postal code + city, then city
 * alone. A lead WITH a street address keeps a single query, so a bad address is
 * still handled by the no-coordinate store match rather than a city centroid.
 */
export function leadLocationQueries(ctx: NearestStoreInput, leadText: string): string[] {
  const out = [leadText];
  if (ctx.address) return out;
  const city = String(ctx.city || "").trim();
  const postal = String(ctx.postal_code || "").trim();
  const region = String(ctx.region || "").trim();
  if (!city && !postal) return out;
  const add = (parts: (string | undefined | null)[]) => {
    const q = parts.filter(Boolean).join(", ");
    if (q && !out.some((v) => normalizeAddress(v) === normalizeAddress(q))) out.push(q);
  };
  add([postal, city, region, "Canada"]);
  add([city, region, "Canada"]);
  return out;
}

async function geocodeLeadLocation(
  base44: any,
  ctx: NearestStoreInput,
  leadText: string,
): Promise<{ lat: number; lng: number } | null> {
  for (const query of leadLocationQueries(ctx, leadText)) {
    const coords = await geocodeAddress(base44, query);
    if (coords) return coords;
  }
  return null;
}

export async function assignMetaLeadByNearestStore(
  base44: any,
  ctx: NearestStoreInput,
): Promise<MetaStoreAssignment> {
  const leadText = leadAddress({
    address: ctx.address,
    city: ctx.city,
    postal_code: ctx.postal_code,
    region: ctx.region,
  });
  if (!leadText) return UNASSIGNED;

  const leadCoords = await geocodeLeadLocation(base44, ctx, leadText);

  let stores: any[] = [];
  try {
    stores = await base44.asServiceRole.entities.StoreCatalog.list("-updated_date", 1000);
  } catch {
    return UNASSIGNED;
  }
  stores = (stores || []).filter((s: any) => s.status !== "Inactive" && storeAddress(s));
  if (!stores.length) return UNASSIGNED;

  // Nearest store by distance. When the address can't be geocoded (Nominatim
  // outage or rate limit), fall back to the store's postal FSA / city so the lead
  // still records the store it came from.
  let nearest: { store: any; distance_km?: number } | null = null;
  if (leadCoords) {
    // Narrow to the lead's postal district (keeping stores whose address carries no
    // postal code, since one of those could still be the closest). A lead with no
    // usable postal code, or one whose district has no stores, falls back to every
    // store in the system.
    const district = postalDistrict(ctx.postal_code);
    let candidates = stores;
    if (district) {
      const sameDistrict = stores.filter((s: any) => storeFsa(s.address).charAt(0) === district);
      if (sameDistrict.length) {
        candidates = [...sameDistrict, ...stores.filter((s: any) => !storeFsa(s.address))];
      }
    }
    candidates = candidates.slice(0, CANDIDATE_CAP);

    const geoStores = await resolveStoreCoords(base44, candidates);
    nearest = pickNearestStore(leadCoords, geoStores);
  } else {
    const fallback = matchStoreWithoutCoordinates(ctx, stores);
    if (fallback) nearest = { store: fallback };
  }
  if (!nearest) return UNASSIGNED;

  // The nearest store must actually have a rep — otherwise the lead stays open.
  const reps = (Array.isArray(nearest.store.representative_emails) ? nearest.store.representative_emails : [])
    .filter(Boolean);
  if (!reps.length) return UNASSIGNED;

  // Reuse the standard store routing for the nearest store so rep percentages,
  // capacity and round-robin behave exactly as for a store-number match.
  const assignment = await autoAssignRep(base44, {
    lead_type: (ctx as any).lead_type || null,
    renovation_type: ctx.renovation_type || null,
    region: ctx.region || null,
    store_number: nearest.store.store_number,
    store_name: nearest.store.store_name,
  });
  if (assignment.matched_rule !== "store" || !assignment.rep_email) return UNASSIGNED;

  return {
    rep_email: assignment.rep_email,
    rep_name: assignment.rep_name,
    matched_rule: "store",
    store_number: String(nearest.store.store_number || ""),
    store_name: String(nearest.store.store_name || ""),
    ...(typeof nearest.distance_km === "number"
      ? { store_distance_km: Math.round(nearest.distance_km * 10) / 10 }
      : {}),
  };
}