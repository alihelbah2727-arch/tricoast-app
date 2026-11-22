import { describe, it, expect } from 'vitest';
import {
  APPT_BUFFER_MIN,
  OFFER_MIN_GAP_MIN,
  normalizeAddress,
  leadAddress,
  quoteAddress,
  haversineKm,
} from '../base44/shared/routeScheduling.ts';

/**
 * Pure helpers of the route-aware scheduling engine. Drive-time / availability
 * math depends on these, so the constants, address normalisation, and the
 * haversine distance against a known pair are pinned.
 */

describe('routeScheduling — constants', () => {
  it('exposes the configured buffer + offer gap', () => {
    expect(APPT_BUFFER_MIN).toBe(60);
    expect(OFFER_MIN_GAP_MIN).toBe(90);
  });
});

describe('normalizeAddress', () => {
  it('trims, lowercases, and collapses internal whitespace', () => {
    expect(normalizeAddress('  10   MAIN   St  ')).toBe('10 main st');
  });
  it('returns empty string for null / undefined', () => {
    expect(normalizeAddress(null)).toBe('');
    expect(normalizeAddress(undefined)).toBe('');
  });
});

describe('leadAddress', () => {
  it('joins the present address parts with commas', () => {
    expect(leadAddress({ address: '10 Main St', city: 'Toronto', postal_code: 'M5V 1A1', region: 'Ontario' }))
      .toBe('10 Main St, Toronto, M5V 1A1, Ontario');
  });
  it('omits missing parts', () => {
    expect(leadAddress({ address: '10 Main St' })).toBe('10 Main St');
  });
});

describe('quoteAddress', () => {
  it('uses the lead address when the quote has none', () => {
    const q = { lead_id: 'l1' };
    const leadMap = { l1: { address: '5 King St', city: 'Toronto', region: 'Ontario', postal_code: 'M5V 2B2' } };
    expect(quoteAddress(q, leadMap)).toBe('5 King St, Toronto, M5V 2B2, Ontario');
  });
  it('appends city/region/postal when not already in the customer_address', () => {
    const q = { customer_address: '10 Main St', region: 'Ontario' };
    const leadMap = { l1: { city: 'Toronto', postal_code: 'M5V 1A1' } };
    expect(quoteAddress({ ...q, lead_id: 'l1' }, leadMap)).toBe('10 Main St, Toronto, Ontario, M5V 1A1');
  });
  it('does not duplicate parts already present in the address', () => {
    const q = { customer_address: '10 Main St, Toronto, Ontario', region: 'Ontario' };
    const leadMap = { l1: { city: 'Toronto', postal_code: 'M5V 1A1' } };
    expect(quoteAddress({ ...q, lead_id: 'l1' }, leadMap)).toBe('10 Main St, Toronto, Ontario, M5V 1A1');
  });
});

describe('haversineKm', () => {
  it('returns 0 for identical coordinates', () => {
    expect(haversineKm({ lat: 43.65, lng: -79.38 }, { lat: 43.65, lng: -79.38 })).toBe(0);
  });

  it('matches the known Toronto → Montreal distance within tolerance', () => {
    const toronto = { lat: 43.6532, lng: -79.3832 };
    const montreal = { lat: 45.5017, lng: -73.5673 };
    const d = haversineKm(toronto, montreal);
    // The great-circle distance is ~500–512 km; allow a generous band.
    expect(d).toBeGreaterThan(490);
    expect(d).toBeLessThan(520);
  });

  it('is symmetric in both directions', () => {
    const a = { lat: 43.7, lng: -79.4 };
    const b = { lat: 45.5, lng: -73.6 };
    expect(haversineKm(a, b)).toBeCloseTo(haversineKm(b, a), 5);
  });
});