import { describe, it, expect } from 'vitest';
import { parsePrice, coercePrice } from '../base44/shared/homeDepotPriceLookup.ts';

/**
 * Home Depot unit-price parsing underpins both the rough-materials price
 * backfill and the cache-hit path. Prices arrive as currency strings with
 * commas, symbols, and occasionally ranges; the parser must extract a single
 * finite number or report null — never NaN, never the wrong end of a range.
 */

describe('parsePrice', () => {
  it('parses a plain dollar price', () => {
    expect(parsePrice('$49.99')).toBe(49.99);
  });

  it('parses a price with thousands separators', () => {
    expect(parsePrice('$1,234.56')).toBe(1234.56);
    expect(parsePrice('1,299')).toBe(1299);
  });

  it('extracts the number from surrounding text ("each", "CAD")', () => {
    expect(parsePrice('CAD 12.34 each')).toBe(12.34);
    expect(parsePrice('Price: 89.00 / box')).toBe(89.00);
  });

  it('takes the first number from a price range', () => {
    expect(parsePrice('$10.00 - $20.00')).toBe(10.00);
  });

  it('parses an integer price', () => {
    expect(parsePrice('250')).toBe(250);
  });

  it('returns null for input with no digits', () => {
    expect(parsePrice('N/A')).toBeNull();
    expect(parsePrice('—')).toBeNull();
  });

  it('returns null for null / undefined', () => {
    expect(parsePrice(null)).toBeNull();
    expect(parsePrice(undefined)).toBeNull();
  });
});

describe('coercePrice', () => {
  it('passes through a finite number unchanged', () => {
    expect(coercePrice(45.5)).toBe(45.5);
    expect(coercePrice(0)).toBe(0);
  });

  it('returns null for null / undefined / empty string', () => {
    expect(coercePrice(null)).toBeNull();
    expect(coercePrice(undefined)).toBeNull();
    expect(coercePrice('')).toBeNull();
  });

  it('parses a numeric string via parsePrice', () => {
    expect(coercePrice('$1,234.56')).toBe(1234.56);
    expect(coercePrice('89.00 / box')).toBe(89.00);
  });

  it('returns null when the string has no parseable number', () => {
    expect(coercePrice('not found')).toBeNull();
  });
});