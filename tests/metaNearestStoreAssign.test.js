import { describe, it, expect } from 'vitest';
import { leadLocationQueries, matchStoreWithoutCoordinates, pickNearestStore, postalDistrict, storeFsa } from '../base44/shared/metaNearestStoreAssign.ts';

describe('leadLocationQueries', () => {
  it('geocodes a street address as written and nothing else', () => {
    const ctx = { address: '12 King St W', city: 'Toronto', postal_code: 'M5H 1A1', region: 'Ontario' };
    expect(leadLocationQueries(ctx, '12 King St W, Toronto, M5H 1A1, Ontario'))
      .toEqual(['12 King St W, Toronto, M5H 1A1, Ontario']);
  });

  it('falls back to the postal code and city when the lead has no street address', () => {
    const ctx = { city: 'Toronto', postal_code: 'M5H', region: '' };
    expect(leadLocationQueries(ctx, 'Toronto, M5H')).toEqual([
      'Toronto, M5H',
      'M5H, Toronto, Canada',
      'Toronto, Canada',
    ]);
  });

  it('includes the region when the lead carries one', () => {
    const ctx = { city: 'Mississauga', postal_code: 'L4W 1V2', region: 'Ontario' };
    expect(leadLocationQueries(ctx, 'Mississauga, L4W 1V2, Ontario')).toContain('L4W 1V2, Mississauga, Ontario, Canada');
  });

  it('has no fallback queries when there is no city and no postal code', () => {
    expect(leadLocationQueries({}, '')).toEqual(['']);
  });
});

describe('postalDistrict', () => {
  it('reads the district letter of a Canadian postal code', () => {
    expect(postalDistrict('M5V 2T6')).toBe('M');
    expect(postalDistrict('v6v2w8')).toBe('V');
    expect(postalDistrict('')).toBe('');
    expect(postalDistrict(null)).toBe('');
  });
});

describe('storeFsa', () => {
  it('extracts the FSA from a store address', () => {
    expect(storeFsa('2700 Sweden Way, Richmond, BC, V6V 2W8')).toBe('V6V');
    expect(storeFsa('2056 Bank St., Ottawa, ON, K1V 7Z8')).toBe('K1V');
    expect(storeFsa('No postal here')).toBe('');
  });
});

describe('pickNearestStore', () => {
  const lead = { lat: 43.64, lng: -79.38 }; // downtown Toronto
  const stores = [
    { store: { store_number: '7001', address: 'Mississauga' }, coords: { lat: 43.59, lng: -79.64 } },
    { store: { store_number: '7002', address: 'Toronto' }, coords: { lat: 43.65, lng: -79.4 } },
    { store: { store_number: '7003', address: 'Ottawa' }, coords: { lat: 45.42, lng: -75.7 } },
  ];

  it('returns the closest store by distance', () => {
    const nearest = pickNearestStore(lead, stores);
    expect(nearest.store.store_number).toBe('7002');
    expect(nearest.distance_km).toBeLessThan(5);
  });

  it('returns null when no store has coordinates', () => {
    expect(pickNearestStore(lead, [])).toBeNull();
  });
});

describe('matchStoreWithoutCoordinates', () => {
  const stores = [
    { store_number: '7001', store_name: 'MISSISSAUGA', address: '1000 Aimco Blvd, Mississauga, ON, L4W 1V2' },
    { store_number: '7106', store_name: 'RICHMOND HILL', address: '50 Red Maple Road Richmond Hill, ON L4B 4K1' },
    { store_number: '7158', store_name: 'SOUTH KEYS', address: '2056 Bank St., Ottawa, ON, K1V 7Z8' },
  ];

  it('matches a store by exact postal FSA', () => {
    expect(matchStoreWithoutCoordinates({ postal_code: 'L4W 2A1' }, stores).store_number).toBe('7001');
  });

  it('matches the single store whose address names the lead city when the FSA is unknown', () => {
    expect(matchStoreWithoutCoordinates({ postal_code: 'M5V2T6', city: 'Richmond Hill' }, stores).store_number).toBe('7106');
  });

  it('returns null when the city matches several stores or none', () => {
    expect(matchStoreWithoutCoordinates({ postal_code: 'M5V2T6', city: 'Toronto' }, stores)).toBeNull();
    expect(matchStoreWithoutCoordinates({ postal_code: '', city: 'Sudbury' }, stores)).toBeNull();
  });
});