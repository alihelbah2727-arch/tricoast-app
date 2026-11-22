/**
 * Modules covered: src/lib/routePlannerPrefs.js, src/lib/buildDrivingLegs.js,
 * src/lib/subcontractorJobBuckets.js, src/lib/subcontractorTree.js,
 * src/lib/subcontractorTerritories.js, src/lib/subcontractorContact.js
 * Findings: NEW-G5-5 (subcontractor hub ignores {date,type} trade dates).
 *
 * Plain English: the route planner orders a consultant's stops nearest-first
 * or furthest-first from the start, checks the finish time against store
 * hours (default 6 am-10 pm) and builds one driving leg per pair of stops
 * from OSRM (straight line if OSRM fails). The Subcontractor Hub buckets jobs
 * into upcoming / pending / active / completed / scope-changed and groups them
 * by territory. Trade start dates are stored as { date, type } objects, but
 * the hub's start-date helper only understands plain strings, so a job booked
 * only through trade dates has no start date there: it is not "upcoming" and
 * sorts to the bottom of its territory.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const invokeMock = vi.fn();
const listMock = vi.fn();
vi.mock('@/api/base44Client', () => ({
  base44: {
    functions: { invoke: (...a) => invokeMock(...a) },
    entities: { StoreCatalog: { list: (...a) => listMock(...a) } },
  },
}));

import {
  OFFICE_ADDRESS, DEFAULT_PREFS, DEFAULT_STORE_WINDOW, ROUTING_SUPPORTS_AVOID, mergePrefs, haversineKm, orderStops,
  validateFinishTime, computeStoreWindow,
} from '@/lib/routePlannerPrefs';
import { buildDrivingLegs } from '@/lib/buildDrivingLegs';
import { getJobStartDate, isJobCompleted, hasScopeChanged, bucketJobs } from '@/lib/subcontractorJobBuckets';
import { buildSubcontractorTree, treeNodeKeys } from '@/lib/subcontractorTree';
import { UNKNOWN_TERRITORY, getJobTerritoryFromAddress, groupJobsByTerritory } from '@/lib/subcontractorTerritories';
import { getSubcontractorEmail } from '@/lib/subcontractorContact';

describe('route planner prefs', () => {
  it('defaults and merge', () => {
    expect(OFFICE_ADDRESS).toBe('4 Abacus Road, Ontario, Canada');
    expect(ROUTING_SUPPORTS_AVOID).toBe(false);
    expect(mergePrefs({ start_time: '07:30' })).toEqual({ ...DEFAULT_PREFS, start_time: '07:30' });
    expect(mergePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(mergePrefs()).toEqual(DEFAULT_PREFS);
  });
  it('haversineKm: Toronto -> Ottawa is about 352 km; same point 0', () => {
    const tor = { lat: 43.6532, lng: -79.3832 };
    const ott = { lat: 45.4215, lng: -75.6972 };
    expect(haversineKm(tor, ott)).toBeGreaterThan(350);
    expect(haversineKm(tor, ott)).toBeLessThan(354);
    expect(haversineKm(tor, tor)).toBe(0);
  });
  const start = { id: 's', lat: 43, lng: -79 };
  const A = { id: 'A', lat: 43, lng: -79.5 };
  const B = { id: 'B', lat: 43, lng: -79.1 };
  const C = { id: 'C', lat: 43, lng: -80 };
  it('nearest_first: greedy from the start anchor', () => {
    expect(orderStops([start, A, B, C], 'nearest_first').map(s => s.id)).toEqual(['s', 'B', 'A', 'C']);
  });
  it('furthest_first: greedy furthest from the start anchor', () => {
    expect(orderStops([start, A, B, C], 'furthest_first').map(s => s.id)).toEqual(['s', 'C', 'B', 'A']);
  });
  it('two or fewer stops, unknown order or empty input are returned as-is', () => {
    const two = [start, A];
    expect(orderStops(two, 'nearest_first')).toBe(two);
    const many = [start, C, A];
    expect(orderStops(many, 'as_entered')).toBe(many);
    expect(orderStops([], 'nearest_first')).toEqual([]);
    expect(orderStops(null, 'nearest_first')).toBeNull();
  });
  it('validateFinishTime against a store window or the 6:00-22:00 default', () => {
    expect(validateFinishTime('17:00', { open: '09:00', close: '21:00' })).toEqual({ ok: true, window: { open: '09:00', close: '21:00' }, usedDefault: false });
    expect(validateFinishTime('08:30', { open: '09:00', close: '21:00' })).toMatchObject({ ok: false, message: 'Finish time 08:30 is before store hours (09:00).' });
    expect(validateFinishTime('21:01', { open: '09:00', close: '21:00' }).message).toBe('Finish time 21:01 is after store hours (21:00).');
    expect(validateFinishTime('22:00', null)).toEqual({ ok: true, window: DEFAULT_STORE_WINDOW, usedDefault: true });
    expect(validateFinishTime('23:00', { open: '09:00' })).toMatchObject({ ok: false, usedDefault: true });
    expect(validateFinishTime('', null)).toMatchObject({ ok: false }); // '' -> 00:00, before 06:00
  });
  it('computeStoreWindow: widest window over the consultant\'s stores with hours', () => {
    const stores = [
      { representative_emails: ['Rep@Example.test'], store_hours_open: '07:00', store_hours_close: '21:00' },
      { representative_emails: ['rep@example.test'], store_hours_open: '06:30', store_hours_close: '20:00' },
      { representative_emails: ['rep@example.test'] },
      { representative_emails: ['other@example.test'], store_hours_open: '05:00', store_hours_close: '23:00' },
    ];
    expect(computeStoreWindow(stores, 'REP@example.test')).toEqual({ open: '06:30', close: '21:00' });
    expect(computeStoreWindow([{ representative_emails: ['rep@example.test'] }], 'rep@example.test')).toBeNull();
    expect(computeStoreWindow(stores, 'nobody@example.test')).toBeNull();
    expect(computeStoreWindow(null, null)).toBeNull();
  });
});

describe('routePlannerPrefs — session caches', () => {
  beforeEach(() => { vi.resetModules(); invokeMock.mockReset(); listMock.mockReset(); });

  it('getOfficeCoord geocodes once and caches', async () => {
    invokeMock.mockResolvedValue({ data: { results: [{ lat: 'x' }, { lat: 43.8, lng: -79.5 }] } });
    const mod = await import('@/lib/routePlannerPrefs');
    const [a, b] = await Promise.all([mod.getOfficeCoord(), mod.getOfficeCoord()]);
    expect(a).toEqual({ lat: 43.8, lng: -79.5, title: 'Office — 4 Abacus Road' });
    expect(b).toBe(a);
    expect(await mod.getOfficeCoord()).toBe(a);
    expect(invokeMock).toHaveBeenCalledTimes(1);
    expect(invokeMock).toHaveBeenCalledWith('geocodeAddresses', { addresses: [OFFICE_ADDRESS] });
  });
  it('pins today: a failed geocode returns null and is never retried in the session', async () => {
    invokeMock.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ data: { results: [{ lat: 1, lng: 2 }] } });
    const mod = await import('@/lib/routePlannerPrefs');
    expect(await mod.getOfficeCoord()).toBeNull();
    expect(await mod.getOfficeCoord()).toBeNull();
    expect(invokeMock).toHaveBeenCalledTimes(1);
  });
  it('getStoresForWindow reads a page once (items or array) and falls back to []', async () => {
    listMock.mockResolvedValue({ items: [{ store_number: 1 }] });
    let mod = await import('@/lib/routePlannerPrefs');
    expect(await mod.getStoresForWindow()).toEqual([{ store_number: 1 }]);
    expect(await mod.getStoresForWindow()).toEqual([{ store_number: 1 }]);
    expect(listMock).toHaveBeenCalledTimes(1);
    expect(listMock).toHaveBeenCalledWith('store_number', 1000);

    vi.resetModules();
    listMock.mockResolvedValue([{ store_number: 2 }]);
    mod = await import('@/lib/routePlannerPrefs');
    expect(await mod.getStoresForWindow()).toEqual([{ store_number: 2 }]);

    vi.resetModules();
    listMock.mockRejectedValue(new Error('boom'));
    mod = await import('@/lib/routePlannerPrefs');
    expect(await mod.getStoresForWindow()).toEqual([]);
  });
});

describe('buildDrivingLegs', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = realFetch; });

  it('one leg per pair: OSRM route converted to [lat,lng], minutes and km', async () => {
    globalThis.fetch = vi.fn(async () => ({
      json: async () => ({ routes: [{ duration: 1530, distance: 23456, geometry: { coordinates: [[-79.4, 43.6], [-79.5, 43.7]] } }] }),
    }));
    const legs = await buildDrivingLegs([{ lat: 43.6, lng: -79.4 }, { lat: 43.7, lng: -79.5 }, { lat: 43.7, lng: -79.5 }]);
    expect(legs).toHaveLength(2);
    expect(legs[0]).toEqual({ geometry: [[43.6, -79.4], [43.7, -79.5]], drive_min: 26, km: 23.46 });
    expect(legs[1]).toEqual({ geometry: [[43.7, -79.5], [43.7, -79.5]], drive_min: 0, km: 0 }); // same point: no call
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(globalThis.fetch.mock.calls[0][0]).toBe('https://router.project-osrm.org/route/v1/driving/-79.4,43.6;-79.5,43.7?overview=full&geometries=geojson');
  });
  it('a very short route still counts 1 minute; missing geometry gives an empty line', async () => {
    globalThis.fetch = vi.fn(async () => ({ json: async () => ({ routes: [{ duration: 10 }] }) }));
    const [leg] = await buildDrivingLegs([{ lat: 1, lng: 1 }, { lat: 1, lng: 1.001 }]);
    expect(leg).toEqual({ geometry: [], drive_min: 1, km: 0 });
  });
  it('no route or network error falls back to a straight line', async () => {
    globalThis.fetch = vi.fn(async () => ({ json: async () => ({ code: 'NoRoute', routes: [] }) }));
    expect((await buildDrivingLegs([{ lat: 1, lng: 1 }, { lat: 2, lng: 2 }]))[0]).toEqual({ geometry: [[1, 1], [2, 2]], drive_min: 0, km: 0 });
    globalThis.fetch = vi.fn(async () => { throw new Error('offline'); });
    expect((await buildDrivingLegs([{ lat: 1, lng: 1 }, { lat: 2, lng: 2 }]))[0].km).toBe(0);
    expect(await buildDrivingLegs([{ lat: 1, lng: 1 }])).toEqual([]);
  });
});

describe('subcontractorJobBuckets', () => {
  it('getJobStartDate: earliest of job date and string trade dates', () => {
    const d = getJobStartDate({ job_start_date: '2026-12-10', trade_start_dates: { Tile: '2026-12-03', HVAC: null, X: 'junk' } });
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 11, 3]);
    expect(getJobStartDate({})).toBeNull();
    expect(getJobStartDate(null)).toBeNull();
  });
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G5-5: a { date, type } trade start date counts as the job start', () => {
    // subcontractorJobBuckets.js:8 does new Date({date,type}) -> Invalid Date and drops it.
    const d = getJobStartDate({ trade_start_dates: { Tile: { date: '2026-12-03', type: 'confirmed' } } });
    expect(d).not.toBeNull();
  });
  it('pins today: a job booked only with { date, type } trade dates has no start date', () => {
    expect(getJobStartDate({ trade_start_dates: { Tile: { date: '2026-12-03', type: 'confirmed' } } })).toBeNull();
  });
  it('isJobCompleted: archived, or every assigned task completed', () => {
    const tasks = [{ quote_id: 'a', status: 'Completed' }, { quote_id: 'a', status: 'Completed' }, { quote_id: 'b', status: 'In Progress' }, { quote_id: 'b', status: 'Completed' }];
    expect(isJobCompleted({ id: 'a' }, tasks)).toBe(true);
    expect(isJobCompleted({ id: 'b' }, tasks)).toBe(false);
    expect(isJobCompleted({ id: 'c' }, tasks)).toBe(false);
    expect(isJobCompleted({ id: 'c' }, [], new Set(['c']))).toBe(true);
  });
  it('hasScopeChanged: after-sold flag or an AFS change order', () => {
    expect(hasScopeChanged({ id: 'a', scope_change_for_scheduling: true })).toBe(true);
    expect(hasScopeChanged({ id: 'a' }, new Set(['a']))).toBe(true);
    expect(hasScopeChanged({ id: 'a' })).toBe(false);
    expect(hasScopeChanged(null)).toBe(false);
  });
  it('bucketJobs worked example', () => {
    const now = new Date(2026, 10, 18, 15);
    const quotes = [
      { id: 'up', job_accepted_by_contractor: true, job_start_date: '2026-11-18' },  // today counts as upcoming
      { id: 'past', job_start_date: '2026-11-17' },
      { id: 'done', job_start_date: '2026-12-01', scope_change_for_scheduling: true },
      { id: 'afs' },
    ];
    const b = bucketJobs(quotes, [{ quote_id: 'done', status: 'Completed' }], now, new Set(['afs']));
    const ids = (k) => b[k].map(q => q.id);
    expect(ids('upcoming')).toEqual(['up']);
    expect(ids('active')).toEqual(['up']);
    expect(ids('pending')).toEqual(['past', 'afs']);
    expect(ids('completed')).toEqual(['done']);
    expect(ids('scopeChanged')).toEqual(['done', 'afs']);
    expect(bucketJobs()).toEqual({ upcoming: [], pending: [], active: [], completed: [], scopeChanged: [] });
  });
});

describe('subcontractor territory tree', () => {
  const jobs = [
    { id: 1, customer_address: '1 Main St, Calgary, AB', job_start_date: '2026-12-05' },
    { id: 2, customer_address: '2 Main St, Airdrie, AB', job_start_date: '2026-12-01' },
    { id: 3, customer_address: '', store_name: 'Toronto store' },
    { id: 4, customer_address: '9 Rd, Brampton ON' },
    { id: 5, customer_address: '3 Main St, Calgary', trade_start_dates: { Tile: '2026-11-20' } },
  ];
  it('address-only territory, store name ignored, unknown fallback', () => {
    expect(getJobTerritoryFromAddress(jobs[2])).toBe(UNKNOWN_TERRITORY);
    expect(getJobTerritoryFromAddress({ customer_address: '1 Rd, Sudbury', region: 'Ontario' })).toBe('Other Ontario');
    expect(getJobTerritoryFromAddress(null)).toBe(UNKNOWN_TERRITORY);
  });
  it('groupJobsByTerritory keeps the given order; Unknown last', () => {
    expect(groupJobsByTerritory(jobs).map(g => [g.territory, g.jobs.map(j => j.id)])).toEqual([
      ['Calgary', [1, 2, 5]], ['GTA', [4]], [UNKNOWN_TERRITORY, [3]],
    ]);
    expect(groupJobsByTerritory([jobs[2], jobs[3]]).map(g => g.territory)).toEqual(['GTA', UNKNOWN_TERRITORY]);
    expect(groupJobsByTerritory()).toEqual([]);
  });
  it('buildSubcontractorTree sorts jobs by earliest start, undated last', () => {
    const tree = buildSubcontractorTree([jobs[3], ...jobs]);
    expect(tree.map(t => [t.territory, t.jobs.map(j => j.id)])).toEqual([
      ['Calgary', [5, 2, 1]], ['GTA', [4, 4]], [UNKNOWN_TERRITORY, [3]],
    ]);
    expect(treeNodeKeys(tree)).toEqual(['t:Calgary', 't:GTA', `t:${UNKNOWN_TERRITORY}`]);
    expect(buildSubcontractorTree([jobs[2], jobs[0]]).map(t => t.territory)).toEqual(['Calgary', UNKNOWN_TERRITORY]);
    expect(treeNodeKeys()).toEqual([]);
  });
});

describe('getSubcontractorEmail', () => {
  it('legacy email, first contact with an email, installer email, else ""', () => {
    expect(getSubcontractorEmail({ email: 'a@example.test', contacts: [{ email: 'b@example.test' }] })).toBe('a@example.test');
    expect(getSubcontractorEmail({ email: 'n/a', contacts: [null, { email: 'none' }, { email: 'b@example.test' }] })).toBe('b@example.test');
    expect(getSubcontractorEmail({ contacts: 'x', installer_email: 'i@example.test' })).toBe('i@example.test');
    expect(getSubcontractorEmail({ installer_email: 'nope' })).toBe('');
    expect(getSubcontractorEmail(null)).toBe('');
  });
});
