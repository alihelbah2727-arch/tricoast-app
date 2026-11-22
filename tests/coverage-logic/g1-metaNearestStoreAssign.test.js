/**
 * Modules covered: base44/shared/metaNearestStoreAssign.ts
 * (assignMetaLeadByNearestStore end to end: geocode lead, narrow stores by
 * postal district, geocode/cached stores, nearest store, standard store
 * routing). The pure helpers are pinned in tests/metaNearestStoreAssign.test.js.
 * Findings: none in the review; postal-district narrowing characterised.
 *
 * Plain English: a Facebook/Instagram lead has no store number, so it is
 * sent to the nearest Home Depot store's reps. Distance is measured from the
 * geocoded lead to each store. Stores in the lead's postal district (first
 * letter) are considered first, so a lead just across a district line goes
 * to a farther store in its own district. If the lead can't be located, a
 * store in the same FSA (or the only store naming the city) is used. Anything
 * short of a real store rep leaves the lead unassigned.
 *
 * Synthetic data only.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { createFakeBase44, activate, deactivate } from '../harness/index.js';
import { assignMetaLeadByNearestStore } from '../../base44/shared/metaNearestStoreAssign.ts';
import { normalizeAddress, leadAddress } from '../../base44/shared/routeScheduling.ts';

afterEach(() => deactivate());

const A = 'a@example.test';
const B = 'b@example.test';
const users = [{ email: A, full_name: 'Rep A', role: 'user' }, { email: B, full_name: 'Rep B', role: 'user' }];
const cache = (address, lat, lng) => ({ address_key: normalizeAddress(address), lat, lng });

// Lead in district "M"; store M1 is 10 km away, store L1 (district L) only 2 km away.
const LEAD = { address: '1 Test St', city: 'Testville', postal_code: 'M1A 1A1', region: 'Ontario' };
const STORES = [
  { store_number: '7001', store_name: 'Store M1', status: 'Active', address: '10 Store Rd, Testville, ON M1B 2B2', representative_emails: [A] },
  { store_number: '7002', store_name: 'Store L1', status: 'Active', address: '20 Store Rd, Borderton, ON L1C 3C3', representative_emails: [B] },
  { store_number: '7003', store_name: 'Closed', status: 'Inactive', address: '30 Store Rd, Testville, ON M1A 9Z9', representative_emails: [B] },
  { store_number: '7004', store_name: 'No address', status: 'Active', address: '', representative_emails: [B] },
];
const CACHE = [
  cache(leadAddress(LEAD), 43.0, -79.0),
  cache(STORES[0].address, 43.09, -79.0), // ~10.0 km
  cache(STORES[1].address, 43.018, -79.0), // ~2.0 km
];

function env(data = {}, fetch = []) {
  const e = createFakeBase44({ users, data, fetch });
  activate(e);
  return e;
}

describe('assignMetaLeadByNearestStore', () => {
  it('returns unassigned when the lead has no location at all', async () => {
    const e = env({ StoreCatalog: STORES });
    expect(await assignMetaLeadByNearestStore(e.client, {})).toEqual({ rep_email: null, rep_name: null, matched_rule: 'none' });
  });
  describe('CURRENT BEHAVIOUR — pending owner decision: same-postal-district stores are preferred over closer ones', () => {
    it('the M-district lead goes to Store M1 (10 km), not Store L1 (2 km)', async () => {
      const e = env({ StoreCatalog: STORES, GeocodeCache: CACHE });
      expect(await assignMetaLeadByNearestStore(e.client, LEAD)).toEqual({
        rep_email: A, rep_name: 'Rep A', matched_rule: 'store', store_number: '7001', store_name: 'Store M1', store_distance_km: 10,
      });
    });
  });
  it('without a usable postal code every store is a candidate and the closest wins (2 km)', async () => {
    const lead = { ...LEAD, postal_code: '' };
    const e = env({ StoreCatalog: STORES, GeocodeCache: [cache(leadAddress(lead), 43.0, -79.0), ...CACHE.slice(1)] });
    expect(await assignMetaLeadByNearestStore(e.client, lead)).toMatchObject({ rep_email: B, store_number: '7002', store_distance_km: 2 });
  });
  it('a district with no stores falls back to every store', async () => {
    const lead = { ...LEAD, postal_code: 'K1A 0A1' };
    const e = env({ StoreCatalog: STORES, GeocodeCache: [cache(leadAddress(lead), 43.0, -79.0), ...CACHE.slice(1)] });
    expect((await assignMetaLeadByNearestStore(e.client, lead)).store_number).toBe('7002');
  });
  it('geocodes uncached stores through Nominatim and caches them', async () => {
    const e = env(
      { StoreCatalog: STORES.slice(0, 1), GeocodeCache: CACHE.slice(0, 1) },
      [{ match: /nominatim/, respond: () => ({ json: [{ lat: '43.009', lon: '-79.0' }] }) }],
    );
    const r = await assignMetaLeadByNearestStore(e.client, LEAD);
    expect(r).toMatchObject({ rep_email: A, store_number: '7001', store_distance_km: 1 });
    expect(e.records('GeocodeCache').map((c) => c.address_key)).toContain(normalizeAddress(STORES[0].address));
  });
  it('nearest store with no reps → unassigned (no fallback to another store)', async () => {
    const stores = [{ ...STORES[0], representative_emails: [] }, STORES[1]];
    const e = env({ StoreCatalog: stores, GeocodeCache: CACHE });
    expect(await assignMetaLeadByNearestStore(e.client, LEAD)).toEqual({ rep_email: null, rep_name: null, matched_rule: 'none' });
  });
  it('nearest store whose reps are all unavailable → unassigned (no region fallback)', async () => {
    const e = env({ StoreCatalog: STORES, GeocodeCache: CACHE, RepCapacityConfig: [{ rep_email: A, is_active: false }, { rep_email: B }] });
    expect((await assignMetaLeadByNearestStore(e.client, { ...LEAD, region: 'Ontario' })).matched_rule).toBe('none');
  });
  it('no active store with an address → unassigned', async () => {
    const e = env({ StoreCatalog: STORES.slice(2), GeocodeCache: CACHE });
    expect((await assignMetaLeadByNearestStore(e.client, LEAD)).matched_rule).toBe('none');
  });
  it('a store catalogue read failure → unassigned', async () => {
    const e = env({ GeocodeCache: CACHE });
    const client = { asServiceRole: { entities: {
      GeocodeCache: e.client.asServiceRole.entities.GeocodeCache,
      StoreCatalog: { list: async () => { throw new Error('down'); } },
    } } };
    expect((await assignMetaLeadByNearestStore(client, LEAD)).matched_rule).toBe('none');
  });
  it('lead that cannot be geocoded: same-FSA store is used, without a distance', async () => {
    const lead = { city: 'Testville', postal_code: 'm1b 7x7', region: 'Ontario' };
    const e = env({ StoreCatalog: STORES }, [{ match: /nominatim/, respond: () => ({ json: [] }) }]);
    const r = await assignMetaLeadByNearestStore(e.client, lead);
    expect(r).toEqual({ rep_email: A, rep_name: 'Rep A', matched_rule: 'store', store_number: '7001', store_name: 'Store M1' });
    // City-only lead: tried as written, with postal + city, then city alone.
    const qs = e.fetchCalls(/nominatim/).map((c) => decodeURIComponent(c.url.split('q=')[1]));
    expect(qs).toContain('m1b 7x7, Testville, Ontario, Canada');
  }, 20000);
});
