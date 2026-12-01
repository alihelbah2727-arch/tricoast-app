/**
 * Shared route-aware site-visit scheduling engine.
 *
 * The single source of truth for "when can a consultant realistically reach this
 * customer?" — used by the AI Calling Agent (vapiCheckAvailability /
 * vapiBookAppointment / bookAICallAppointment), the Map "Find Best Appointment"
 * action (findBestAppointment), and any future Scheduling Hub / consultant
 * calendar surface. Every caller resolves availability through these helpers so
 * the OS never shows a slot as free in one place and blocked in another.
 *
 * A slot is available only when:
 *   - there is no calendar conflict on the consultant's OS commitments,
 *   - the consultant can drive from their previous appointment (+ buffer) in time,
 *   - the consultant can finish and reach their next appointment (+ buffer) in time,
 *   - the drive is under the configured maximum,
 *   - the day is within working hours and the max-appointments-per-day cap,
 *   - the lead's region matches the consultant's territory rules.
 *
 * Drive time is resolved via the public OSRM routing service (same OSM ecosystem
 * as the Nominatim geocoder) with a haversine/average-speed fallback when OSRM is
 * unavailable, so the engine degrades gracefully instead of failing closed.
 */

import { autoAssignRep } from "./autoAssignRep.ts";
import { addressVariants } from "./addressVariants.ts";
import { isInCanada } from "./geoBounds.ts";

const OPEN_STATUSES = ["New", "In Progress", "Pending", "On Hold"];

/** Fixed minimum gap (minutes) required between the end of one booked appointment and the start of the next. */
export const APPT_BUFFER_MIN = 60;
/** Fixed minimum gap (minutes) between start times offered to a customer on the same day. */
export const OFFER_MIN_GAP_MIN = 90;
const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

export function normalizeAddress(a?: string | null): string {
  return (a || "").toString().trim().toLowerCase().replace(/\s+/g, " ");
}

export function leadAddress(lead: any): string {
  return [lead?.address, lead?.city, lead?.postal_code, lead?.region].filter(Boolean).join(", ");
}

export function quoteAddress(q: any, leadMap?: Record<string, any>): string {
  const lead = q?.lead_id && leadMap ? leadMap[q.lead_id] : null;
  if (!q?.customer_address) return lead ? leadAddress(lead) : "";
  const parts = [q.customer_address];
  const lower = q.customer_address.toLowerCase();
  const city = lead?.city;
  const region = q.region || lead?.region;
  const postal = lead?.postal_code;
  if (city && !lower.includes(city.toLowerCase())) parts.push(city);
  if (region && !lower.includes(region.toLowerCase())) parts.push(region);
  if (postal && !lower.includes(postal.toLowerCase())) parts.push(postal);
  return parts.filter(Boolean).join(", ");
}

function parseHM(v?: string | null): number | null {
  if (!v) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(v);
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (h < 0 || h > 23 || mm < 0 || mm > 59) return null;
  return h * 60 + mm;
}

function toHM(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Geocode a single address via Nominatim, using the GeocodeCache to avoid repeat lookups. */
export async function geocodeAddress(base44: any, address: string): Promise<{ lat: number; lng: number } | null> {
  if (!address) return null;
  const key = normalizeAddress(address);
  if (!key) return null;
  let staleRowId: string | null = null;
  try {
    const cached = await base44.asServiceRole.entities.GeocodeCache.filter({ address_key: key });
    const row = cached?.find((r: any) => typeof r.lat === "number" && typeof r.lng === "number");
    if (row) {
      if (isInCanada(row.lat, row.lng)) return { lat: row.lat, lng: row.lng };
      // A stored point outside Canada is a bad match from an earlier lookup (a
      // same-named place abroad). It is not trusted; the address is looked up
      // again below and that same row is corrected in place — nothing is deleted.
      staleRowId = row.id;
    }
  } catch { /* cache miss is non-fatal */ }
  // Try the address as written, then progressively simpler variants (no unit prefix,
  // no postal code, + Canada) so messy lead addresses still resolve.
  for (const variant of addressVariants(address).slice(0, 6)) {
    try {
      // Restrict the lookup to Canada: a partial query ("Scarborough, M1P5G4")
      // otherwise matches the same-named town abroad — Scarborough in Yorkshire,
      // Cambridge in England, Vernon in Arkansas — and the wrong coordinates are
      // cached and reused forever, sending the lead to a store thousands of km away.
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=ca&q=${encodeURIComponent(variant)}`;
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 5000);
      const resp = await fetch(url, { signal: controller.signal, headers: { "User-Agent": "TriCoast-OS/1.0 (tricoast-os.base44.app)" } });
      clearTimeout(t);
      if (resp.ok) {
        const data: any = await resp.json();
        const hit = Array.isArray(data) ? data[0] : null;
        const lat = hit ? parseFloat(hit.lat) : NaN;
        const lng = hit ? parseFloat(hit.lon) : NaN;
        // A coordinate outside Canada is a wrong match (the geocoder found a
        // same-named place abroad) — try the next variant instead of caching it.
        if (Number.isFinite(lat) && Number.isFinite(lng) && isInCanada(lat, lng)) {
          try {
            if (staleRowId) {
              await base44.asServiceRole.entities.GeocodeCache.update(staleRowId, { lat, lng, source: "nominatim" });
            } else {
              await base44.asServiceRole.entities.GeocodeCache.create({ address_key: key, lat, lng, source: "nominatim" });
            }
          } catch { /* ignore duplicate */ }
          return { lat, lng };
        }
      }
    } catch { /* network failure — try the next variant */ }
    await new Promise((r) => setTimeout(r, 300));
  }
  return null;
}

/** Resolve a lead's coordinates, geocoding + persisting them to Lead.latitude/longitude when missing. */
export async function ensureLeadCoordinates(base44: any, lead: any): Promise<{ lat: number; lng: number } | null> {
  if (!lead) return null;
  if (typeof lead.latitude === "number" && typeof lead.longitude === "number" &&
      (lead.latitude !== 0 || lead.longitude !== 0) &&
      isInCanada(lead.latitude, lead.longitude)) {
    return { lat: lead.latitude, lng: lead.longitude };
  }
  const coords = await geocodeAddress(base44, leadAddress(lead));
  if (coords && lead.id) {
    try {
      await base44.asServiceRole.entities.Lead.update(lead.id, { latitude: coords.lat, longitude: coords.lng });
    } catch { /* non-critical */ }
  }
  return coords;
}

/** Great-circle distance between two points, in km. */
export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

/** Estimated drive time + distance. Uses OSRM; falls back to a 50 km/h haversine estimate. */
export async function driveTimeMinutes(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): Promise<{ minutes: number; km: number; source: string }> {
  const km = haversineKm(a, b);
  if (!a || !b || (a.lat === b.lat && a.lng === b.lng)) return { minutes: 0, km: 0, source: "same" };
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=false`;
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 4000);
    const resp = await fetch(url, { signal: controller.signal, headers: { "User-Agent": "TriCoast-OS/1.0" } });
    clearTimeout(t);
    if (resp.ok) {
      const data: any = await resp.json();
      const route = data?.routes?.[0];
      if (route && typeof route.duration === "number") {
        return {
          minutes: Math.max(1, Math.round(route.duration / 60)),
          km: Math.round((route.distance / 1000) * 10) / 10,
          source: "osrm",
        };
      }
    }
  } catch { /* fall through to estimate */ }
  const minutes = Math.max(1, Math.round((km / 50) * 60));
  return { minutes, km: Math.round(km * 10) / 10, source: "estimate" };
}

/**
 * Drive time, distance AND route geometry (full polyline) between two points.
 * Uses OSRM with overview=full; falls back to a straight line + 50 km/h estimate
 * when OSRM is unavailable. Powers the Map route-line visualization.
 */
export async function driveRouteGeometry(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): Promise<{ minutes: number; km: number; geometry: [number, number][]; source: string }> {
  if (!a || !b || (a.lat === b.lat && a.lng === b.lng)) return { minutes: 0, km: 0, geometry: [[a.lat, a.lng]], source: "same" };
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`;
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(url, { signal: controller.signal, headers: { "User-Agent": "TriCoast-OS/1.0" } });
    clearTimeout(t);
    if (resp.ok) {
      const data: any = await resp.json();
      const route = data?.routes?.[0];
      if (route && typeof route.duration === "number" && Array.isArray(route.geometry?.coordinates) && route.geometry.coordinates.length) {
        const geom: [number, number][] = route.geometry.coordinates.map((c: [number, number]) => [c[1], c[0]]);
        return {
          minutes: Math.max(1, Math.round(route.duration / 60)),
          km: Math.round((route.distance / 1000) * 10) / 10,
          geometry: geom,
          source: "osrm",
        };
      }
    }
  } catch { /* fall through to estimate */ }
  const km = haversineKm(a, b);
  return { minutes: Math.max(1, Math.round((km / 50) * 60)), km: Math.round(km * 10) / 10, geometry: [[a.lat, a.lng], [b.lat, b.lng]], source: "estimate" };
}

interface TimedAppt {
  startMin: number;
  endMin: number;
  coords: { lat: number; lng: number } | null;
  title: string;
  kind: string;
}

interface DayAppts {
  timed: TimedAppt[];
  count: number;
}

// Convert a personal CallingAvailabilityBlock into the [startMin, endMin) window
// it occupies on `date` (naive local wall-clock, matching the rest of the engine).
// Returns null when the block doesn't touch that date. A block spanning past the
// day edges is clamped to 0 / 24h so the whole day is treated as blocked.
function blockSpanForDate(block: any, date: string): { startMin: number; endMin: number } | null {
  const s = String(block?.start_at || "").slice(0, 16);
  const e = String(block?.end_at || "").slice(0, 16);
  if (!s || !e) return null;
  const sd = s.slice(0, 10);
  const ed = e.slice(0, 10);
  if (ed < date || sd > date) return null;
  const startMin = sd < date ? 0 : parseHM(s.slice(11, 16));
  const endMin = ed > date ? 24 * 60 : parseHM(e.slice(11, 16));
  if (startMin == null || endMin == null || endMin <= startMin) return null;
  return { startMin, endMin };
}

function windowToMinutes(window: string, dur: number): { start: number; end: number } | null {
  const base =
    window === "morning" ? 9 * 60 :
    window === "afternoon" ? 13 * 60 :
    window === "evening" ? 17 * 60 : null;
  if (base == null) return null;
  return { start: base, end: base + dur };
}

/**
 * Collect a consultant's appointments for a single date from the OS Master
 * Calendar records (Lead site visits, Quote job/trade starts, LeadActivity
 * follow-ups). Timed appointments carry coordinates for travel-time checks;
 * untimed commitments still count toward the daily cap.
 */
export async function consultantAppointmentsForDate(
  base44: any,
  email: string | null,
  date: string,
  consultationDuration: number,
): Promise<DayAppts> {
  const timed: TimedAppt[] = [];
  let count = 0;
  if (!email) return { timed, count };

  const leads = await base44.asServiceRole.entities.Lead.filter({ assigned_to_email: email }, "-created_date", 500).catch(() => []);
  const leadById: Record<string, any> = {};
  for (const l of leads) leadById[l.id] = l;
  for (const l of leads) {
    if (l.site_visit_date && String(l.site_visit_date).slice(0, 10) === date) {
      count++;
      let start: number | null = null;
      let end: number | null = null;
      const st = parseHM(l.site_visit_start_time);
      const en = parseHM(l.site_visit_end_time);
      if (st != null) start = st;
      if (en != null) end = en;
      if (start == null && l.site_visit_time_window) {
        const w = windowToMinutes(l.site_visit_time_window, consultationDuration);
        if (w) { start = w.start; end = w.end; }
      }
      if (start == null) continue; // untimed — counts toward cap only
      if (end == null) end = start + consultationDuration;
      const coords = (typeof l.latitude === "number" && typeof l.longitude === "number")
        ? { lat: l.latitude, lng: l.longitude } : null;
      timed.push({ startMin: start, endMin: end, coords, title: `Site visit — ${l.customer_name || ""}`, kind: "site_visit" });
    }
  }

  const quotes = await base44.asServiceRole.entities.Quote.filter({ sales_rep_email: email }, "-created_date", 500).catch(() => []);
  for (const q of quotes) {
    if (q.job_start_date && String(q.job_start_date).slice(0, 10) === date) count++;
    if (q.trade_start_dates && typeof q.trade_start_dates === "object") {
      for (const v of Object.values(q.trade_start_dates)) {
        const dt = typeof v === "object" ? (v as any)?.date : v;
        if (dt && String(dt).slice(0, 10) === date) count++;
      }
    }
  }

  try {
    const acts = await base44.asServiceRole.entities.LeadActivity.filter({ type: "follow_up" }, "follow_up_date", 500);
    for (const a of acts) {
      if (a.follow_up_date && String(a.follow_up_date).slice(0, 10) === date && a.lead_id && leadById[a.lead_id]) count++;
    }
  } catch { /* best-effort */ }

  // Personal availability blocks — exclude any candidate slot overlapping the
  // rep's blocked windows. These are timed commitments (no coords) so they only
  // trip the hard conflict check, not the travel-time check, and don't count
  // toward the daily appointment cap.
  try {
    const blocks = await base44.asServiceRole.entities.CallingAvailabilityBlock.filter({ rep_email: email });
    for (const b of blocks || []) {
      const span = blockSpanForDate(b, date);
      if (!span) continue;
      timed.push({ startMin: span.startMin, endMin: span.endMin, coords: null, title: b.title || "Blocked time", kind: "availability_block" });
    }
  } catch { /* best-effort */ }

  timed.sort((a, b) => a.startMin - b.startMin);
  return { timed, count };
}

export interface RouteSlot {
  consultant_email: string;
  consultant_name: string;
  date: string;
  start: string; // HH:MM
  end: string; // HH:MM
  start_min: number;
  end_min: number;
  prev_drive_min: number;
  next_drive_min: number;
  total_drive_min: number;
  prev_km: number;
  next_km: number;
  has_existing_appts: boolean;
  score: number;
}

interface FindSlotsOpts {
  base44: any;
  leadCoords: { lat: number; lng: number };
  consultantEmail: string;
  consultantName: string;
  date: string;
  settings: any;
}

/**
 * Generate route-aware available slots for one consultant on one date.
 * Returns slots that pass conflict, travel-buffer, max-drive, working-hours and
 * daily-cap checks, ranked by lowest added driving.
 */
export async function findRouteAwareSlots(opts: FindSlotsOpts): Promise<RouteSlot[]> {
  const { base44, leadCoords, consultantEmail, consultantName, date, settings } = opts;
  const geoEnabled = settings.geo_optimization_enabled !== false;
  const workStart = parseHM(settings.consultant_working_hours_start) ?? 8 * 60;
  const workEnd = parseHM(settings.consultant_working_hours_end) ?? 18 * 60;
  const dur = Number(settings.consultation_duration_minutes) || 60;
  const buffer = Number(settings.travel_buffer_minutes) || 15;
  const maxDrive = Number(settings.max_drive_minutes) || 60;
  const maxAppts = Number(settings.max_appointments_per_day) || 5;

  const day = await consultantAppointmentsForDate(base44, consultantEmail, date, dur);
  if (day.count >= maxAppts) return [];
  const timed = day.timed;
  const hasExisting = timed.length > 0;

  const slots: RouteSlot[] = [];
  // Candidate start times every 30 minutes across the working window.
  for (let s = workStart; s + dur <= workEnd; s += 30) {
    const e = s + dur;
    // Hard calendar conflict: overlap with a timed commitment, including the
    // fixed 60-minute buffer required between booked appointments.
    const buffered = timed.filter((a) => a.kind !== "availability_block");
    if (timed.some((a) => a.kind === "availability_block" && s < a.endMin && e > a.startMin)) continue;
    if (buffered.some((a) => s < a.endMin + APPT_BUFFER_MIN && e + APPT_BUFFER_MIN > a.startMin)) continue;

    let prevDrive = { minutes: 0, km: 0, source: "none" };
    let nextDrive = { minutes: 0, km: 0, source: "none" };
    let ok = true;

    if (geoEnabled) {
      const prev = timed.filter((a) => a.endMin <= s && a.coords).sort((a, b) => b.endMin - a.endMin)[0];
      const next = timed.filter((a) => a.startMin >= e && a.coords).sort((a, b) => a.startMin - b.startMin)[0];
      if (prev) {
        prevDrive = await driveTimeMinutes(prev.coords!, leadCoords);
        if (prevDrive.minutes > maxDrive) ok = false;
        if (ok && prev.endMin + prevDrive.minutes + buffer > s) ok = false;
      }
      if (ok && next) {
        nextDrive = await driveTimeMinutes(leadCoords, next.coords!);
        if (nextDrive.minutes > maxDrive) ok = false;
        if (ok && e + nextDrive.minutes + buffer > next.startMin) ok = false;
      }
    }
    if (!ok) continue;

    const totalDrive = prevDrive.minutes + nextDrive.minutes;
    slots.push({
      consultant_email: consultantEmail,
      consultant_name: consultantName,
      date,
      start: toHM(s),
      end: toHM(e),
      start_min: s,
      end_min: e,
      prev_drive_min: prevDrive.minutes,
      next_drive_min: nextDrive.minutes,
      total_drive_min: totalDrive,
      prev_km: prevDrive.km,
      next_km: nextDrive.km,
      has_existing_appts: hasExisting,
      score: totalDrive,
    });
  }
  // Lowest added driving first.
  slots.sort((a, b) => a.score - b.score || a.start_min - b.start_min);
  return slots;
}

const SPREAD_MIN_GAP_MIN = OFFER_MIN_GAP_MIN; // minutes between offered same-day start times

/**
 * From an already-ranked list of slots, pick up to `maxCount` that are spread
 * apart in time so the caller is offered genuinely different appointment windows
 * instead of several nearly-adjacent times. Spacing is enforced per date: two
 * offered slots on the same date must differ by at least `minGapMin` minutes
 * (by start time). Ranking order (lowest driving, then earliest) is preserved —
 * a slot is only skipped when it sits too close to one already offered that day.
 * The gap is never relaxed: if fewer slots satisfy it, fewer are returned.
 * Within the allowed set, a greedy pass prefers slots that spread the offers
 * across the morning / midday / afternoon of the day.
 */
export function selectSpreadSlots<T extends RouteSlot>(
  slots: T[],
  maxCount: number,
  minGapMin: number = SPREAD_MIN_GAP_MIN,
): T[] {
  if (!slots.length || maxCount <= 0) return [];
  const picked: T[] = [];
  const farEnough = (s: T) =>
    picked.every((p) => p.date !== s.date || Math.abs(p.start_min - s.start_min) >= minGapMin);
  // Seed with the best-ranked slot (lowest driving).
  picked.push(slots[0]);
  while (picked.length < maxCount) {
    // Among remaining slots that respect the gap, take the one that sits
    // farthest (in time) from the already-picked same-day slots; ties keep
    // ranking order (lowest driving first).
    let best: T | null = null;
    let bestDist = -1;
    for (const s of slots) {
      if (picked.includes(s) || !farEnough(s)) continue;
      const dist = Math.min(
        ...picked.filter((p) => p.date === s.date).map((p) => Math.abs(p.start_min - s.start_min)),
        Infinity,
      );
      if (dist > bestDist) { best = s; bestDist = dist; }
    }
    if (!best) break;
    picked.push(best);
  }
  return picked.sort((a, b) => a.date.localeCompare(b.date) || a.start_min - b.start_min);
}

function isAllowedDay(date: string, callingDays: string[]): boolean {
  const d = new Date(date + "T00:00:00");
  return callingDays.includes(DAY_KEYS[d.getDay()]);
}

/** Next N working dates (respecting calling-days), starting from `fromDate`. */
export function nextWorkingDates(fromDate: string, callingDays: string[], count: number): string[] {
  const out: string[] = [];
  const cursor = new Date(fromDate + "T00:00:00");
  const allowed = callingDays?.length ? callingDays : ["mon", "tue", "wed", "thu", "fri"];
  for (let i = 0; i < 60 && out.length < count; i++) {
    const ds = cursor.toISOString().slice(0, 10);
    const isWeekend = cursor.getDay() === 0 || cursor.getDay() === 6;
    if (!isWeekend && allowed.includes(DAY_KEYS[cursor.getDay()])) out.push(ds);
    cursor.setDate(cursor.getDate() + 1);
  }
  return out;
}

/**
 * Earliest date a site visit may be booked by the AI calling flow — never the
 * same calendar day as the call. Returns tomorrow's date in the same naive
 * wall-clock convention the rest of the engine uses (ISO date slice), so the
 * guard lines up with the date strings stored on Lead.site_visit_date.
 */
export function earliestBookableDate(now: Date = new Date()): string {
  const d = new Date(now);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Build the pool of consultants eligible for a lead, using the same region /
 * store / lead-type / capacity rules as autoAssignRep — but returning ALL
 * candidates in priority order (existing assignment first) rather than a single
 * pick, so the engine can evaluate each one's route-aware availability.
 */
export async function eligibleConsultantsForLead(base44: any, lead: any): Promise<{ email: string; name: string; rule: string }[]> {
  const [users, stores, capacityConfigs, recentLeads] = await Promise.all([
    base44.asServiceRole.entities.User.list(),
    base44.asServiceRole.entities.StoreCatalog.list("-updated_date", 1000),
    base44.asServiceRole.entities.RepCapacityConfig.list("-updated_date", 200),
    base44.asServiceRole.entities.Lead.list("-created_date", 500),
  ]);
  const norm = (e?: string | null) => (e || "").toLowerCase();
  const userByEmail = new Map<string, any>();
  for (const u of users) if (u.email) userByEmail.set(norm(u.email), u);
  const nameFor = (e: string | null) => (e ? userByEmail.get(norm(e))?.full_name || "" : "");

  const openCount: Record<string, number> = {};
  for (const l of recentLeads) {
    if (!l.assigned_to_email || !OPEN_STATUSES.includes(l.status)) continue;
    openCount[norm(l.assigned_to_email)] = (openCount[norm(l.assigned_to_email)] || 0) + 1;
  }
  const capByRep = new Map<string, any>();
  for (const c of capacityConfigs) if (c.rep_email) capByRep.set(norm(c.rep_email), c);
  const today = new Date().toISOString().split("T")[0];

  const isAvailable = (e: string | null) => {
    if (!e) return false;
    const cap = capByRep.get(norm(e));
    if (!cap) return true;
    if (cap.is_active === false) return false;
    if (cap.on_leave) {
      if (!cap.leave_start_date && !cap.leave_end_date) return false;
      if (cap.leave_start_date && today < cap.leave_start_date) return true;
      if (cap.leave_end_date && today > cap.leave_end_date) return true;
      return false;
    }
    return true;
  };
  const hasCapacity = (e: string | null) => {
    if (!e) return false;
    const cap = capByRep.get(norm(e));
    if (!cap || !cap.max_open_leads || cap.max_open_leads <= 0) return true;
    return (openCount[norm(e)] || 0) < cap.max_open_leads;
  };
  const eligible = (e: string | null) => !!e && isAvailable(e) && hasCapacity(e);

  const out: { email: string; name: string; rule: string }[] = [];
  const seen = new Set<string>();
  const push = (e: string | null, rule: string) => {
    if (!e || !eligible(e) || seen.has(norm(e))) return;
    seen.add(norm(e));
    out.push({ email: e, name: nameFor(e), rule });
  };

  // 0. Existing assignment (highest priority).
  push(lead.assigned_to_email, "existing_assignment");

  // 1. Store match reps.
  if (lead.store_number) {
    const store = stores.find((s: any) => String(s.store_number) === String(lead.store_number) && s.status !== "Inactive");
    if (store) {
      const types: string[] = Array.isArray(store.lead_types) ? store.lead_types : [];
      const typeOk = !types.length || !lead.renovation_type ||
        types.some((t) => String(t).toLowerCase() === String(lead.renovation_type).toLowerCase());
      if (typeOk) for (const e of (Array.isArray(store.representative_emails) ? store.representative_emails : [])) push(e, "store");
    }
  }

  // 2. Lead-type reps from active stores.
  if (lead.renovation_type) {
    const type = String(lead.renovation_type).toLowerCase();
    for (const s of stores) {
      if (s.status === "Inactive") continue;
      const types: string[] = Array.isArray(s.lead_types) ? s.lead_types : [];
      if (!types.some((t) => String(t).toLowerCase() === type)) continue;
      for (const e of (Array.isArray(s.representative_emails) ? s.representative_emails : [])) push(e, "lead_type");
    }
  }

  // 3. Region active reps.
  if (lead.region) {
    for (const c of capacityConfigs) {
      if (!eligible(c.rep_email)) continue;
      const u = userByEmail.get(norm(c.rep_email));
      if (u && u.region === lead.region) push(c.rep_email, "capacity_region");
    }
  }

  // 4. Fallback — active non-admin reps.
  for (const u of users) {
    if (u.email && u.role !== "admin" && u.is_active !== false) push(u.email, "fallback");
  }
  return out;
}

/**
 * Revalidate a specific proposed slot (consultant + date + start time) against
 * the route-aware engine. Returns the slot if still valid, or the nearest valid
 * slot that day / the next working day if not — so booking never silently
 * double-books after the customer agreed on the phone.
 */
export async function revalidateSlot(opts: {
  base44: any;
  leadCoords: { lat: number; lng: number };
  consultantEmail: string;
  consultantName: string;
  date: string;
  startMin: number;
  settings: any;
}): Promise<{ valid: boolean; slot?: RouteSlot; reason?: string }> {
  const slots = await findRouteAwareSlots({
    base44: opts.base44,
    leadCoords: opts.leadCoords,
    consultantEmail: opts.consultantEmail,
    consultantName: opts.consultantName,
    date: opts.date,
    settings: opts.settings,
  });
  const exact = slots.find((s) => s.start_min === opts.startMin);
  if (exact) return { valid: true, slot: exact };
  // nearest valid slot same day
  const nearest = slots
    .map((s) => ({ s, diff: Math.abs(s.start_min - opts.startMin) }))
    .sort((a, b) => a.diff - b.diff)[0];
  if (nearest) return { valid: false, slot: nearest.s, reason: "requested_time_no_longer_valid" };
  return { valid: false, reason: "no_valid_slot" };
}

export interface BestOption extends RouteSlot {
  rule: string;
  rank: number;
}

/**
 * Evaluate every eligible consultant across the next N working days and return
 * the best route-aware appointment options, ranked. Powers the Map "Find Best
 * Appointment" action and the AI Calling fallback when the assigned rep is full.
 */
export async function findBestAppointment(opts: {
  base44: any;
  lead: any;
  settings: any;
  daysAhead?: number;
  maxPerConsultant?: number;
  /** Earliest bookable date (YYYY-MM-DD). Set by the AI calling flow to exclude same-day site visits; the manual Map tool leaves this unset. */
  minDate?: string;
}): Promise<{ lead_coords: { lat: number; lng: number } | null; options: BestOption[] }> {
  const { base44, lead, settings } = opts;
  const daysAhead = opts.daysAhead ?? 5;
  const maxPerConsultant = opts.maxPerConsultant ?? 2;
  const leadCoords = await ensureLeadCoordinates(base44, lead);
  if (!leadCoords) return { lead_coords: null, options: [] };

  const consultants = await eligibleConsultantsForLead(base44, lead);
  const todayStr = new Date().toISOString().slice(0, 10);
  const startDate = opts.minDate && opts.minDate > todayStr ? opts.minDate : todayStr;
  const dates = nextWorkingDates(startDate, settings.calling_days, daysAhead);

  const all: BestOption[] = [];
  for (const c of consultants) {
    for (const date of dates) {
      const slots = await findRouteAwareSlots({
        base44, leadCoords, consultantEmail: c.email, consultantName: c.name, date, settings,
      });
      for (const s of slots.slice(0, maxPerConsultant)) {
        all.push({ ...s, rule: c.rule, rank: 0 });
      }
      if (all.filter((o) => o.consultant_email === c.email).length >= maxPerConsultant) break;
    }
  }

  // Rank: lower added driving first, then allocation-rule priority (existing/store
  // beats lead_type beats region beats fallback), then earlier time.
  const ruleRank: Record<string, number> = { existing_assignment: 0, store: 1, lead_type: 2, capacity_region: 3, fallback: 4 };
  all.sort((a, b) =>
    a.score - b.score ||
    (ruleRank[a.rule] ?? 9) - (ruleRank[b.rule] ?? 9) ||
    a.start_min - b.start_min,
  );
  // Spread the ranked options apart so callers get distinct windows, not
  // several near-identical times from different consultants on the same day.
  const spread = selectSpreadSlots(all, 8);
  // Present in rank order (lowest driving first) rather than the chronological
  // order selectSpreadSlots returns.
  spread.sort((a, b) => a.score - b.score || a.start_min - b.start_min);
  spread.forEach((o, i) => (o.rank = i + 1));
  return { lead_coords: leadCoords, options: spread };
}

/**
 * For each consultant, build their ordered same-day appointment sequences across
 * a date range, with OSRM drive time + route geometry between consecutive stops.
 * Powers the Map "Routes" visualization and the smart-route alerts — a leg over
 * the configured max-drive threshold is flagged inefficient. Gathers the OS
 * Master Calendar records ONCE for the whole range (not per consultant/day) to
 * stay efficient.
 */
export async function consultantRoutesForRange(opts: {
  base44: any;
  startDate: string;
  endDate: string;
  settings: any;
  consultantEmail?: string;
}): Promise<{
  routes: Array<{
    consultant_email: string;
    consultant_name: string;
    date: string;
    stops: Array<{ lat: number; lng: number; title: string; start: string; end: string; kind: string }>;
    legs: Array<{ drive_min: number; km: number; geometry: [number, number][] }>;
    total_drive_min: number;
    max_leg_drive_min: number;
    inefficient: boolean;
  }>;
  alerts: Array<{ consultant_email: string; consultant_name: string; date: string; message: string }>;
}> {
  const { base44, startDate, endDate, settings } = opts;
  const onlyEmail = opts.consultantEmail ? String(opts.consultantEmail).trim().toLowerCase() : "";
  const dur = Number(settings.consultation_duration_minutes) || 60;
  const maxDrive = Number(settings.max_drive_minutes) || 60;

  const [allLeads, allQuotes] = await Promise.all([
    base44.asServiceRole.entities.Lead.list("-created_date", 1000).catch(() => []),
    base44.asServiceRole.entities.Quote.list("-created_date", 1000).catch(() => []),
  ]);
  // When a single consultant is requested, keep only their leads/quotes so every
  // site visit for that consultant on the chosen day(s) becomes a stop.
  const leads = onlyEmail ? allLeads.filter((l: any) => String(l.assigned_to_email || "").trim().toLowerCase() === onlyEmail) : allLeads;
  const quotes = onlyEmail ? allQuotes.filter((q: any) => String(q.sales_rep_email || "").trim().toLowerCase() === onlyEmail) : allQuotes;
  const leadById: Record<string, any> = {};
  for (const l of allLeads) leadById[l.id] = l;

  const inRange = (d?: string | null) => {
    const s = d ? String(d).slice(0, 10) : null;
    return !!s && s >= startDate && s <= endDate;
  };

  // Collect candidate stops with either resolved coords or an address to geocode,
  // plus the deduped set of addresses needing geocoding.
  const pendingStops: any[] = [];
  const addrToGeo: string[] = [];
  const addrSet = new Set<string>();
  const needGeo = (addr: string) => { if (addr && !addrSet.has(addr)) { addrSet.add(addr); addrToGeo.push(addr); } };

  let untimedSeq = 0;
  for (const l of leads) {
    if (!inRange(l.site_visit_date)) continue;
    let start = parseHM(l.site_visit_start_time);
    if (start == null && l.site_visit_time_window) {
      start = l.site_visit_time_window === "morning" ? 9 * 60 :
        l.site_visit_time_window === "afternoon" ? 13 * 60 :
        l.site_visit_time_window === "evening" ? 17 * 60 : 9 * 60;
    }
    // A single-consultant day route must include EVERY site visit that day. Visits
    // with no time set start at 9:00 and are spaced one consultation apart, in order.
    if (start == null) {
      if (!onlyEmail) continue;
      start = 9 * 60 + untimedSeq * dur;
      untimedSeq++;
    }
    const coords = (typeof l.latitude === "number" && typeof l.longitude === "number") ? { lat: l.latitude, lng: l.longitude } : null;
    const addr = coords ? null : leadAddress(l);
    if (addr) needGeo(addr);
    pendingStops.push({ email: l.assigned_to_email, name: l.assigned_to_name, date: String(l.site_visit_date).slice(0, 10), coords, addr, title: `Site visit — ${l.customer_name || ""}`, start, kind: "site_visit" });
  }
  for (const q of quotes) {
    const email = q.sales_rep_email;
    if (!email) continue;
    const lead = q.lead_id ? leadById[q.lead_id] : null;
    let coords = (typeof lead?.latitude === "number" && typeof lead?.longitude === "number") ? { lat: lead.latitude, lng: lead.longitude } : null;
    let addr = null;
    if (!coords) { addr = quoteAddress(q, leadById); if (addr) needGeo(addr); }
    const baseTitle = `${q.customer_name || q.quote_number}`;
    if (inRange(q.job_start_date)) pendingStops.push({ email, name: q.sales_rep_name, date: String(q.job_start_date).slice(0, 10), coords, addr, title: `Job start — ${baseTitle}`, start: 8 * 60, kind: "job_start" });
    if (q.trade_start_dates && typeof q.trade_start_dates === "object") {
      for (const [trade, v] of Object.entries(q.trade_start_dates)) {
        const dt = typeof v === "object" ? (v as any)?.date : v;
        if (!inRange(dt)) continue;
        pendingStops.push({ email, name: q.sales_rep_name, date: String(dt).slice(0, 10), coords, addr, title: `${baseTitle} — ${trade}`, start: 8 * 60, kind: "trade_start" });
      }
    }
  }

  // Geocode unique addresses in parallel (capped — Nominatim throttles bursts),
  // then resolve each stop's coords from cache or the batch result.
  const geoMap: Record<string, { lat: number; lng: number } | null> = {};
  const geoBatch = addrToGeo.slice(0, 40);
  if (geoBatch.length) {
    const settled = await Promise.all(geoBatch.map((a) => geocodeAddress(base44, a).catch(() => null)));
    geoBatch.forEach((a, i) => { geoMap[a] = settled[i]; });
  }
  const byCon: Record<string, Record<string, any[]>> = {};
  const conNames: Record<string, string> = {};
  for (const s of pendingStops) {
    const coords = s.coords || geoMap[s.addr];
    if (!coords) continue;
    if (!s.email) continue;
    conNames[s.email] = s.name || conNames[s.email] || s.email;
    (byCon[s.email] ||= {})[s.date] ||= [];
    byCon[s.email][s.date].push({ coords, title: s.title, startMin: s.start, endMin: s.start + dur, kind: s.kind });
  }

  // Gather all legs across every consultant/day so the OSRM calls run in parallel.
  const routeDrafts: any[] = [];
  const allLegPairs: { ri: number; a: any; b: any }[] = [];
  for (const [email, days] of Object.entries(byCon)) {
    for (const [date, stops] of Object.entries(days)) {
      if (stops.length < 2) continue;
      stops.sort((a, b) => a.startMin - b.startMin);
      const ri = routeDrafts.length;
      routeDrafts.push({ consultant_email: email, consultant_name: conNames[email] || email, date, stops });
      for (let i = 0; i < stops.length - 1; i++) allLegPairs.push({ ri, a: stops[i].coords, b: stops[i + 1].coords });
    }
  }
  const legResults = allLegPairs.length
    ? await Promise.all(allLegPairs.map((p) => driveRouteGeometry(p.a, p.b).catch(() => ({ minutes: 0, km: 0, geometry: [[p.a.lat, p.a.lng], [p.b.lat, p.b.lng]], source: "error" }))))
    : [];
  const legsByRoute: Record<number, any[]> = {};
  legResults.forEach((leg, i) => { (legsByRoute[allLegPairs[i].ri] ||= []).push({ drive_min: leg.minutes, km: leg.km, geometry: leg.geometry }); });

  const routes: any[] = [];
  const alerts: any[] = [];
  routeDrafts.forEach((rd, ri) => {
    const legs = legsByRoute[ri] || [];
    let total = 0, maxLeg = 0;
    for (const leg of legs) { total += leg.drive_min; if (leg.drive_min > maxLeg) maxLeg = leg.drive_min; }
    const inefficient = maxLeg > maxDrive;
    routes.push({
      consultant_email: rd.consultant_email,
      consultant_name: rd.consultant_name,
      date: rd.date,
      stops: rd.stops.map((s) => ({ lat: s.coords.lat, lng: s.coords.lng, title: s.title, start: toHM(s.startMin), end: toHM(s.endMin), kind: s.kind })),
      legs,
      total_drive_min: total,
      max_leg_drive_min: maxLeg,
      inefficient,
    });
    if (inefficient) {
      alerts.push({
        consultant_email: rd.consultant_email,
        consultant_name: rd.consultant_name,
        date: rd.date,
        message: `${rd.consultant_name} has back-to-back appointments on ${rd.date} with a ${maxLeg}-min drive (max ${maxDrive} min) — consider reordering or reassigning.`,
      });
    }
  });
  routes.sort((a, b) => a.date.localeCompare(b.date) || a.consultant_name.localeCompare(b.consultant_name));
  return { routes, alerts };
}