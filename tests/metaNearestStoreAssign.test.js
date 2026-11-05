import { describe, it, expect } from 'vitest';
import { pickNearestStore, postalDistrict, storeFsa } from '../base44/shared/metaNearestStoreAssign.ts';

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