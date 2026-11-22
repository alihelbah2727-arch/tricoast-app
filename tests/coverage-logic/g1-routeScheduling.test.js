/**
 * Modules covered: base44/shared/routeScheduling.ts (geocoding with cache,
 * drive time / route geometry with OSRM and the 50 km/h fallback, a
 * consultant's day from the OS calendar, route-aware slot generation, spread
 * offers, working dates, earliest bookable date, eligible consultant pool,
 * slot revalidation, best-appointment ranking, consultant day routes).
 * The pure address/haversine helpers are already pinned in
 * tests/routeSchedulingPure.test.js and are not repeated here.
 * Findings: D6 family (UTC dates), NEW-G1-4 (evening calls cannot book
 * tomorrow), NEW-G1-5 (fallback pool offers subcontractors / finance users as
 * site-visit consultants), NEW-G1-6 (store rule here does not map renovation
 * subtypes to categories, unlike autoAssignRep).
 *
 * Plain English: this engine decides which site-visit times the AI agent and
 * the Map can offer. A slot needs a 60-minute gap around other booked visits,
 * enough drive time (OSRM, or 50 km/h straight-line when OSRM is down), drive
 * legs under the maximum, and the daily cap not reached. Found: (1) the
 * "earliest bookable date" is tomorrow in UTC, so from 7 pm Toronto the AI
 * cannot book a visit for the next day; (2) when nobody else fits, any
 * non-admin user, including subcontractors and finance staff, is offered as
 * the consultant; (3) a store set up for "Bathroom" does not count its reps as
 * store reps for a "3PC Bathroom" lead here, although lead assignment does.
 *
 * Synthetic data only.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createFakeBase44, activate, deactivate } from '../harness/index.js';
import {
  geocodeAddress, ensureLeadCoordinates, driveTimeMinutes, driveRouteGeometry,
  consultantAppointmentsForDate, findRouteAwareSlots, selectSpreadSlots, nextWorkingDates,
  earliestBookableDate, eligibleConsultantsForLead, revalidateSlot, findBestAppointment,
  consultantRoutesForRange, normalizeAddress, leadAddress,
} from '../../base44/shared/routeScheduling.ts';

afterEach(() => { deactivate(); vi.useRealTimers(); });

function env(opts = {}) {
  const e = createFakeBase44(opts);
  activate(e);
  return e;
}
const R = 'rep@example.test';
const LEAD = { lat: 43.0, lng: -79.0 };
const P50 = { lat: 43.45, lng: -79.0 }; // ~50.0 km north → 60 min at 50 km/h
const P111 = { lat: 44.0, lng: -79.0 }; // ~111.2 km → 133 min
const S = (o = {}) => ({ consultant_working_hours_start: '08:00', consultant_working_hours_end: '18:00', ...o });

describe('geocodeAddress / ensureLeadCoordinates', () => {
  it('returns null for an empty address without any lookup', async () => {
    const e = env();
    expect(await geocodeAddress(e.client, '')).toBeNull();
    expect(await geocodeAddress(e.client, '   ')).toBeNull();
    expect(e.fetchCalls()).toHaveLength(0);
  });
  it('uses the GeocodeCache (normalized key) before the network', async () => {
    const e = env({ data: { GeocodeCache: [{ address_key: '1 test st, testville', lat: 43.1, lng: -79.2 }] } });
    expect(await geocodeAddress(e.client, '  1 Test St,   TESTVILLE ')).toEqual({ lat: 43.1, lng: -79.2 });
    expect(e.fetchCalls()).toHaveLength(0);
  });
  it('geocodes via Nominatim and caches the result', async () => {
    const e = env({ fetch: [{ match: /nominatim/, respond: () => ({ json: [{ lat: '43.5', lon: '-79.5' }] }) }] });
    expect(await geocodeAddress(e.client, '1 Test St, Testville')).toEqual({ lat: 43.5, lng: -79.5 });
    expect(e.records('GeocodeCache')).toMatchObject([{ address_key: '1 test st, testville', lat: 43.5, lng: -79.5, source: 'nominatim' }]);
    expect(e.fetchCalls(/nominatim/)[0].url).toContain('q=1%20Test%20St%2C%20Testville');
  });
  it('tries each address variant, then gives up with null', async () => {
    const e = env({ fetch: [{ match: /nominatim/, respond: () => ({ json: [] }) }] });
    expect(await geocodeAddress(e.client, 'Nowhere')).toBeNull();
    expect(e.fetchCalls(/nominatim/).map((c) => decodeURIComponent(c.url.split('q=')[1]))).toEqual(['Nowhere', 'Nowhere, Canada']);
  });
  it('ensureLeadCoordinates keeps stored coords, treats 0,0 as missing and persists new ones', async () => {
    const e = env({
      data: { Lead: [{ id: 'L0', latitude: 0, longitude: 0, address: '1 Test St', city: 'Testville' }] },
      fetch: [{ match: /nominatim/, respond: () => ({ json: [{ lat: '43.2', lon: '-79.3' }] }) }],
    });
    expect(await ensureLeadCoordinates(e.client, null)).toBeNull();
    expect(await ensureLeadCoordinates(e.client, { latitude: 44, longitude: -80 })).toEqual({ lat: 44, lng: -80 });
    expect(e.fetchCalls()).toHaveLength(0);
    const lead = e.records('Lead')[0];
    expect(await ensureLeadCoordinates(e.client, lead)).toEqual({ lat: 43.2, lng: -79.3 });
    expect(e.records('Lead')[0]).toMatchObject({ latitude: 43.2, longitude: -79.3 });
  });
});

describe('driveTimeMinutes / driveRouteGeometry', () => {
  it('same point is zero', async () => {
    env();
    expect(await driveTimeMinutes(LEAD, { ...LEAD })).toEqual({ minutes: 0, km: 0, source: 'same' });
    expect(await driveRouteGeometry(LEAD, { ...LEAD })).toEqual({ minutes: 0, km: 0, geometry: [[43, -79]], source: 'same' });
  });
  it('uses OSRM duration/distance when available (1,500 s → 25 min, 20,345 m → 20.3 km)', async () => {
    const e = env({ fetch: [{ match: /router\.project-osrm\.org/, respond: () => ({ json: { routes: [{ duration: 1500, distance: 20345 }] } }) }] });
    expect(await driveTimeMinutes(LEAD, P50)).toEqual({ minutes: 25, km: 20.3, source: 'osrm' });
    expect(e.fetchCalls(/osrm/)[0].url).toBe('https://router.project-osrm.org/route/v1/driving/-79,43;-79,43.45?overview=false');
  });
  it('falls back to 50 km/h straight line when OSRM fails or has no route', async () => {
    const e = env({ fetch: [{ match: /osrm/, respond: () => ({ status: 503 }) }] });
    expect(await driveTimeMinutes(LEAD, P111)).toEqual({ minutes: 133, km: 111.2, source: 'estimate' });
    e.fetch.on(/osrm/, () => ({ json: { routes: [] } }));
    expect(await driveTimeMinutes(LEAD, P50)).toEqual({ minutes: 60, km: 50, source: 'estimate' });
    e.fetch.on(/osrm/, () => new TypeError('network down'));
    expect((await driveTimeMinutes(LEAD, P50)).source).toBe('estimate');
    // Very short hops still count as at least 1 minute.
    expect((await driveTimeMinutes(LEAD, { lat: 43.0001, lng: -79 })).minutes).toBe(1);
  });
  it('route geometry swaps OSRM [lng,lat] into [lat,lng]; fallback is a straight line', async () => {
    const e = env({ fetch: [{ match: /osrm/, respond: () => ({ json: { routes: [{ duration: 600, distance: 8000, geometry: { coordinates: [[-79, 43], [-79.1, 43.05]] } }] } }) }] });
    expect(await driveRouteGeometry(LEAD, { lat: 43.05, lng: -79.1 }))
      .toEqual({ minutes: 10, km: 8, geometry: [[43, -79], [43.05, -79.1]], source: 'osrm' });
    e.fetch.on(/osrm/, () => ({ json: { routes: [{ duration: 600, distance: 8000, geometry: { coordinates: [] } }] } }));
    expect(await driveRouteGeometry(LEAD, P111)).toEqual({ minutes: 133, km: 111.2, geometry: [[43, -79], [44, -79]], source: 'estimate' });
  });
});

describe('consultantAppointmentsForDate', () => {
  it('builds the day from site visits, job/trade starts, follow-ups and personal blocks', async () => {
    const e = env({ data: {
      Lead: [
        { id: 'L1', assigned_to_email: R, site_visit_date: '2026-11-24', site_visit_start_time: '10:00', site_visit_end_time: '11:30', latitude: 43, longitude: -79, customer_name: 'Cust One' },
        { id: 'L2', assigned_to_email: R, site_visit_date: '2026-11-24T00:00:00', site_visit_time_window: 'afternoon' },
        { id: 'L3', assigned_to_email: R, site_visit_date: '2026-11-24' },
        { id: 'L4', assigned_to_email: R, site_visit_date: '2026-11-24', site_visit_time_window: 'night' },
        { id: 'L5', assigned_to_email: R, site_visit_date: '2026-11-25', site_visit_start_time: '09:00' },
        { id: 'L6', assigned_to_email: R, site_visit_date: '2026-11-24', site_visit_start_time: '15:00' },
        { id: 'LX', assigned_to_email: 'other@example.test', site_visit_date: '2026-11-24', site_visit_start_time: '09:00' },
      ],
      Quote: [{ sales_rep_email: R, job_start_date: '2026-11-24', trade_start_dates: { Plumbing: { date: '2026-11-24' }, Electrical: '2026-11-24T08:00', HVAC: '2026-11-26' } }],
      LeadActivity: [
        { type: 'follow_up', lead_id: 'L3', follow_up_date: '2026-11-24' },
        { type: 'follow_up', lead_id: 'LX', follow_up_date: '2026-11-24' },
      ],
      CallingAvailabilityBlock: [
        { rep_email: R, start_at: '2026-11-23T20:00', end_at: '2026-11-24T08:30' },
        { rep_email: R, start_at: '2026-11-24T16:00', end_at: '2026-11-24T17:00', title: 'Dentist' },
        { rep_email: R, start_at: '2026-11-24T12:00', end_at: '2026-11-24T11:00' },
        { rep_email: R, start_at: '2026-11-26T12:00', end_at: '2026-11-26T13:00' },
        { rep_email: R, start_at: '', end_at: '' },
      ],
    } });
    const day = await consultantAppointmentsForDate(e.client, R, '2026-11-24', 60);
    // Leads L1 L2 L3 L4 L6 (5) + job start (1) + 2 trade starts + 1 follow-up on own lead = 9.
    expect(day.count).toBe(9);
    expect(day.timed.map((t) => [t.startMin, t.endMin, t.kind, t.title])).toEqual([
      [0, 510, 'availability_block', 'Blocked time'],
      [600, 690, 'site_visit', 'Site visit — Cust One'],
      [780, 840, 'site_visit', 'Site visit — '],
      [900, 960, 'site_visit', 'Site visit — '],
      [960, 1020, 'availability_block', 'Dentist'],
    ]);
    expect(day.timed[1].coords).toEqual({ lat: 43, lng: -79 });
    expect(day.timed[2].coords).toBeNull();
    expect(await consultantAppointmentsForDate(e.client, null, '2026-11-24', 60)).toEqual({ timed: [], count: 0 });
  });
});

describe('findRouteAwareSlots', () => {
  const visit = (coords, o = {}) => ({ id: 'V1', assigned_to_email: R, site_visit_date: '2026-11-24', site_visit_start_time: '12:00', site_visit_end_time: '13:00', latitude: coords.lat, longitude: coords.lng, ...o });
  const run = (e, settings) => findRouteAwareSlots({ base44: e.client, leadCoords: LEAD, consultantEmail: R, consultantName: 'Rep', date: '2026-11-24', settings });

  it('empty day: every 30 min from 08:00 to a 17:00 start, zero driving', async () => {
    const e = env();
    const slots = await run(e, S());
    expect(slots).toHaveLength(19);
    expect(slots[0]).toEqual({
      consultant_email: R, consultant_name: 'Rep', date: '2026-11-24', start: '08:00', end: '09:00',
      start_min: 480, end_min: 540, prev_drive_min: 0, next_drive_min: 0, total_drive_min: 0,
      prev_km: 0, next_km: 0, has_existing_appts: false, score: 0,
    });
    expect(slots.at(-1).start).toBe('17:00');
  });
  it('a 12:00–13:00 visit 50 km away: 60-min booking gap + 60-min drive + 15-min buffer', async () => {
    const e = env({ data: { Lead: [visit(P50)] } });
    const slots = await run(e, S());
    expect(slots.map((s) => s.start)).toEqual(['08:00', '08:30', '09:00', '09:30', '14:30', '15:00', '15:30', '16:00', '16:30', '17:00']);
    const morning = slots.find((s) => s.start === '09:30');
    expect(morning).toMatchObject({ prev_drive_min: 0, next_drive_min: 60, next_km: 50, score: 60, has_existing_appts: true });
    const after = slots.find((s) => s.start === '14:30');
    expect(after).toMatchObject({ prev_drive_min: 60, next_drive_min: 0, prev_km: 50, total_drive_min: 60 });
  });
  it('geo optimisation off: only the 60-minute booking gap applies', async () => {
    const e = env({ data: { Lead: [visit(P50)] } });
    const slots = await run(e, S({ geo_optimization_enabled: false }));
    expect(slots.map((s) => s.start)).toEqual(['08:00', '08:30', '09:00', '09:30', '10:00', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30', '17:00']);
  });
  it('a neighbour over the maximum drive (133 > 60 min) blocks every slot', async () => {
    const e = env({ data: { Lead: [visit(P111)] } });
    expect(await run(e, S())).toEqual([]);
    expect((await run(e, S({ max_drive_minutes: 180 }))).length).toBeGreaterThan(0);
  });
  it('the daily cap returns no slots', async () => {
    const e = env({ data: { Lead: [visit(P50)] } });
    expect(await run(e, S({ max_appointments_per_day: 1 }))).toEqual([]);
  });
  it('personal blocks exclude overlapping times only (no 60-min gap)', async () => {
    const e = env({ data: { CallingAvailabilityBlock: [{ rep_email: R, start_at: '2026-11-24T12:00', end_at: '2026-11-24T13:00' }] } });
    const starts = (await run(e, S())).map((s) => s.start);
    expect(starts).toHaveLength(16);
    expect(starts).toContain('11:00');
    expect(starts).toContain('13:00');
    expect(starts).not.toContain('11:30');
    expect(starts).not.toContain('12:30');
  });
  it('custom working hours and duration (09:00–12:00, 90 min)', async () => {
    const e = env();
    const slots = await run(e, S({ consultant_working_hours_start: '09:00', consultant_working_hours_end: '12:00', consultation_duration_minutes: 90 }));
    expect(slots.map((s) => `${s.start}-${s.end}`)).toEqual(['09:00-10:30', '09:30-11:00', '10:00-11:30', '10:30-12:00']);
  });
});

describe('revalidateSlot', () => {
  const visit = { id: 'V1', assigned_to_email: R, site_visit_date: '2026-11-24', site_visit_start_time: '12:00', site_visit_end_time: '13:00', latitude: P50.lat, longitude: P50.lng };
  const opts = (e, startMin, settings = S()) => ({ base44: e.client, leadCoords: LEAD, consultantEmail: R, consultantName: 'Rep', date: '2026-11-24', startMin, settings });
  it('confirms a still-valid time, offers the nearest valid one otherwise', async () => {
    const e = env({ data: { Lead: [visit] } });
    const ok = await revalidateSlot(opts(e, 480));
    expect(ok.valid).toBe(true);
    expect(ok.slot.start).toBe('08:00');
    const moved = await revalidateSlot(opts(e, 600));
    expect(moved).toMatchObject({ valid: false, reason: 'requested_time_no_longer_valid' });
    expect(moved.slot.start).toBe('09:30');
  });
  it('reports no_valid_slot when the day is full', async () => {
    const e = env({ data: { Lead: [visit] } });
    expect(await revalidateSlot(opts(e, 480, S({ max_appointments_per_day: 1 })))).toEqual({ valid: false, reason: 'no_valid_slot' });
  });
});

describe('selectSpreadSlots', () => {
  const mk = (date, start_min) => ({ date, start_min, score: 0 });
  it('seeds with the best slot then spreads ≥90 min apart per day', () => {
    const a = mk('2026-11-24', 600), b = mk('2026-11-24', 630), c = mk('2026-11-24', 900), d = mk('2026-11-24', 780), f = mk('2026-11-25', 600);
    expect(selectSpreadSlots([a, b, c, d, f], 3)).toEqual([a, c, f]);
    expect(selectSpreadSlots([a, b, c, d, f], 10)).toEqual([a, d, c, f]);
  });
  it('never relaxes the gap and handles empty input / zero count', () => {
    const a = mk('2026-11-24', 600), b = mk('2026-11-24', 660);
    expect(selectSpreadSlots([a, b], 5)).toEqual([a]);
    expect(selectSpreadSlots([a, b], 5, 60)).toEqual([a, b]);
    expect(selectSpreadSlots([], 3)).toEqual([]);
    expect(selectSpreadSlots([a], 0)).toEqual([]);
  });
});

describe('nextWorkingDates', () => {
  it('skips weekends and non-calling days', () => {
    expect(nextWorkingDates('2026-11-27', ['mon', 'tue', 'wed', 'thu', 'fri'], 3)).toEqual(['2026-11-27', '2026-11-30', '2026-12-01']);
    expect(nextWorkingDates('2026-11-23', [], 2)).toEqual(['2026-11-23', '2026-11-24']);
    expect(nextWorkingDates('2026-11-23', ['wed'], 2)).toEqual(['2026-11-25', '2026-12-02']);
    expect(nextWorkingDates('2026-11-23', ['mon'], 0)).toEqual([]);
  });
  describe('CURRENT BEHAVIOUR — pending owner decision: weekend site visits', () => {
    it('Saturday in calling_days is still never offered', () => {
      expect(nextWorkingDates('2026-11-21', ['sat'], 2)).toEqual([]);
    });
  });
});

describe('earliestBookableDate', () => {
  it('daytime call on Mon 23 Nov → Tue 24 Nov', () => {
    expect(earliestBookableDate(new Date('2026-11-23T15:00:00Z'))).toBe('2026-11-24');
  });
  it('pins today: a call at 20:30 Toronto on Mon 23 Nov returns Wed 25 Nov (UTC date + 1)', () => {
    expect(earliestBookableDate(new Date('2026-11-24T01:30:00Z'))).toBe('2026-11-25');
  });
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G1-4: a call at 19:30 Toronto may still book the next local day', () => {
    expect(earliestBookableDate(new Date('2026-11-24T00:30:00Z'))).toBe('2026-11-24');
  });
});

describe('eligibleConsultantsForLead', () => {
  const A = 'a@example.test', B = 'b@example.test', C = 'c@example.test';
  const data = () => ({
    StoreCatalog: [
      { store_number: '7001', status: 'Active', lead_types: ['Bathroom'], representative_emails: [B] },
      { store_number: '7002', status: 'Active', lead_types: ['Tile Install'], representative_emails: [C] },
    ],
    RepCapacityConfig: [{ rep_email: C }, { rep_email: 'away@example.test', is_active: false }],
  });
  const users = [
    { email: A, full_name: 'Rep A', role: 'user', region: 'Ontario' },
    { email: B, full_name: 'Rep B', role: 'user', region: 'Ontario' },
    { email: C, full_name: 'Rep C', role: 'user', region: 'Alberta' },
    { email: 'away@example.test', full_name: 'Away', role: 'user', region: 'Alberta' },
    { email: 'boss@example.test', full_name: 'Boss', role: 'admin' },
    { email: 'sub@example.test', full_name: 'Sub Co', role: 'subcontractor' },
    { email: 'fin@example.test', full_name: 'Fin', role: 'finance' },
    { email: 'gone@example.test', full_name: 'Gone', role: 'user', is_active: false },
  ];
  it('orders existing assignment, store, lead type, region, then fallback, without duplicates', async () => {
    const e = env({ users, data: data() });
    const pool = await eligibleConsultantsForLead(e.client, { assigned_to_email: A, store_number: '7002', renovation_type: 'tile install', region: 'Alberta' });
    expect(pool.slice(0, 2)).toEqual([
      { email: A, name: 'Rep A', rule: 'existing_assignment' },
      { email: C, name: 'Rep C', rule: 'store' },
    ]);
    const emails = pool.map((p) => p.email);
    expect(new Set(emails).size).toBe(emails.length);
    expect(emails).not.toContain('boss@example.test');
    expect(emails).not.toContain('gone@example.test');
    expect(emails).not.toContain('away@example.test');
  });
  it('pins today: the fallback offers subcontractor and finance users as consultants', async () => {
    const e = env({ users, data: data() });
    const pool = await eligibleConsultantsForLead(e.client, { region: 'Quebec' });
    const fallback = pool.filter((p) => p.rule === 'fallback').map((p) => p.email).sort();
    expect(fallback).toEqual([A, B, C, 'fin@example.test', 'sub@example.test']);
  });
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G1-5: subcontractor / finance users are never offered as site-visit consultants', async () => {
    const e = env({ users, data: data() });
    const emails = (await eligibleConsultantsForLead(e.client, { region: 'Quebec' })).map((p) => p.email);
    expect(emails).not.toContain('sub@example.test');
    expect(emails).not.toContain('fin@example.test');
  });
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G1-6: a "Bathroom" store\'s rep counts as a store rep for a "3PC Bathroom" lead (as in autoAssignRep)', async () => {
    const e = env({ users, data: data() });
    const pool = await eligibleConsultantsForLead(e.client, { store_number: '7001', renovation_type: '3PC Bathroom' });
    expect(pool.find((p) => p.email === B)?.rule).toBe('store');
  });
  it('region rule: active capacity reps in the lead region', async () => {
    const e = env({ users, data: data() });
    const pool = await eligibleConsultantsForLead(e.client, { region: 'Alberta' });
    expect(pool[0]).toEqual({ email: C, name: 'Rep C', rule: 'capacity_region' });
  });
});

describe('findBestAppointment', () => {
  it('returns nothing when the lead cannot be located', async () => {
    const e = env();
    expect(await findBestAppointment({ base44: e.client, lead: {}, settings: S() })).toEqual({ lead_coords: null, options: [] });
  });
  it('ranks spread options from the first bookable day (minDate excludes same day)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-23T15:00:00Z'));
    const e = env({ users: [{ email: R, full_name: 'Rep', role: 'user' }] });
    const res = await findBestAppointment({
      base44: e.client, lead: { latitude: 43, longitude: -79, assigned_to_email: R },
      settings: S(), maxPerConsultant: 10, minDate: '2026-11-24',
    });
    expect(res.lead_coords).toEqual({ lat: 43, lng: -79 });
    expect(res.options.map((o) => [o.date, o.start, o.rule, o.rank])).toEqual([
      ['2026-11-24', '08:00', 'existing_assignment', 1],
      ['2026-11-24', '10:00', 'existing_assignment', 2],
      ['2026-11-24', '12:30', 'existing_assignment', 3],
    ]);
  });
  it('a minDate in the past is ignored (starts today)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-23T15:00:00Z'));
    const e = env({ users: [{ email: R, full_name: 'Rep', role: 'user' }] });
    const res = await findBestAppointment({ base44: e.client, lead: { latitude: 43, longitude: -79, assigned_to_email: R }, settings: S(), minDate: '2026-11-01' });
    expect(res.options[0].date).toBe('2026-11-23');
  });
});

describe('consultantRoutesForRange', () => {
  const A = 'a@example.test', B = 'b@example.test';
  const addr5 = { address: '5 Test St', city: 'Testville' };
  const addr3 = { address: '3 Test St', city: 'Testville' };
  const data = () => ({
    Lead: [
      { id: 'R1', assigned_to_email: A, assigned_to_name: 'Rep A', customer_name: 'Cust 1', site_visit_date: '2026-11-24', site_visit_start_time: '09:00', latitude: 43, longitude: -79 },
      { id: 'R2', assigned_to_email: A, assigned_to_name: 'Rep A', customer_name: 'Cust 2', site_visit_date: '2026-11-24', site_visit_start_time: '13:00', latitude: 44, longitude: -79 },
      { id: 'R3', assigned_to_email: A, assigned_to_name: 'Rep A', customer_name: 'Cust 3', site_visit_date: '2026-11-24', ...addr3 },
      { id: 'R4', assigned_to_email: A, assigned_to_name: 'Rep A', site_visit_date: '2026-11-25', site_visit_time_window: 'morning', latitude: 43, longitude: -79 },
      { id: 'R5', assigned_to_email: B, assigned_to_name: 'Rep B', customer_name: 'Cust 5', site_visit_date: '2026-11-24', site_visit_start_time: '10:00', ...addr5 },
      { id: 'R6', assigned_to_email: B, site_visit_date: '2026-12-24', site_visit_start_time: '10:00', latitude: 43, longitude: -79 },
    ],
    Quote: [{ sales_rep_email: B, sales_rep_name: 'Rep B', lead_id: 'R5', customer_name: 'Cust 5', job_start_date: '2026-11-24', trade_start_dates: { Tile: { date: '2026-11-30' } } }],
    GeocodeCache: [
      { address_key: normalizeAddress(leadAddress(addr5)), lat: 43.2, lng: -79.2 },
      { address_key: normalizeAddress(leadAddress(addr3)), lat: 43.3, lng: -79.3 },
    ],
  });
  it('builds each consultant-day route, flags legs over the max drive, and alerts', async () => {
    const e = env({ data: data() });
    const { routes, alerts } = await consultantRoutesForRange({ base44: e.client, startDate: '2026-11-24', endDate: '2026-11-25', settings: { max_drive_minutes: 60 } });
    expect(routes.map((r) => [r.consultant_name, r.date, r.stops.length])).toEqual([['Rep A', '2026-11-24', 2], ['Rep B', '2026-11-24', 2]]);
    const a = routes[0];
    expect(a.stops).toEqual([
      { lat: 43, lng: -79, title: 'Site visit — Cust 1', start: '09:00', end: '10:00', kind: 'site_visit' },
      { lat: 44, lng: -79, title: 'Site visit — Cust 2', start: '13:00', end: '14:00', kind: 'site_visit' },
    ]);
    expect(a.legs).toEqual([{ drive_min: 133, km: 111.2, geometry: [[43, -79], [44, -79]] }]);
    expect(a).toMatchObject({ total_drive_min: 133, max_leg_drive_min: 133, inefficient: true });
    const b = routes[1];
    expect(b.stops.map((s) => [s.title, s.start, s.kind])).toEqual([['Job start — Cust 5', '08:00', 'job_start'], ['Site visit — Cust 5', '10:00', 'site_visit']]);
    expect(b).toMatchObject({ total_drive_min: 0, inefficient: false });
    expect(alerts).toEqual([{
      consultant_email: A, consultant_name: 'Rep A', date: '2026-11-24',
      message: 'Rep A has back-to-back appointments on 2026-11-24 with a 133-min drive (max 60 min) — consider reordering or reassigning.',
    }]);
  });
  it('single-consultant view includes untimed visits (placed from 09:00) and trade starts', async () => {
    const e = env({ data: data() });
    const one = await consultantRoutesForRange({ base44: e.client, startDate: '2026-11-24', endDate: '2026-11-24', settings: {}, consultantEmail: ' A@EXAMPLE.TEST ' });
    expect(one.routes).toHaveLength(1);
    expect(one.routes[0].stops.map((s) => s.title).sort()).toEqual(['Site visit — Cust 1', 'Site visit — Cust 2', 'Site visit — Cust 3']);
    expect(one.routes[0].stops.find((s) => s.title.endsWith('Cust 3')).start).toBe('09:00');
    const tile = await consultantRoutesForRange({ base44: e.client, startDate: '2026-11-30', endDate: '2026-11-30', settings: {}, consultantEmail: B });
    expect(tile.routes).toEqual([]); // one stop only → no route
  });
});
