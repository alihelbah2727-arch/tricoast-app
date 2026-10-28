import { describe, it, expect } from 'vitest';
import { normalizeEmail, normalizeEmailList } from '../base44/shared/normalizeEmail.ts';

/**
 * Email normalization is the backbone of lead dedup and recipient routing.
 * Case or whitespace variations must never create duplicate records or send to
 * a mismatched address. These pin the canonical behaviour.
 */

describe('normalizeEmail', () => {
  it('lowercases and trims a valid address', () => {
    expect(normalizeEmail('  Jane.Doe@Example.COM  ')).toBe('jane.doe@example.com');
  });

  it('returns empty string for null / undefined / empty', () => {
    expect(normalizeEmail(null)).toBe('');
    expect(normalizeEmail(undefined)).toBe('');
    expect(normalizeEmail('')).toBe('');
    expect(normalizeEmail('   ')).toBe('');
  });

  it('coerces non-string input to a string before normalizing', () => {
    expect(normalizeEmail(12345)).toBe('12345');
  });
});

describe('normalizeEmailList', () => {
  it('accepts a single comma-separated string and drops empties', () => {
    expect(normalizeEmailList('A@X.com, , b@x.com , ')).toEqual(['a@x.com', 'b@x.com']);
  });

  it('accepts an array and lowercases + trims each entry', () => {
    expect(normalizeEmailList(['  ONE@X.com ', '', 'TWO@Y.com'])).toEqual(['one@x.com', 'two@y.com']);
  });

  it('returns an empty array for null / undefined', () => {
    expect(normalizeEmailList(null)).toEqual([]);
    expect(normalizeEmailList(undefined)).toEqual([]);
  });

  it('returns an empty array for a blank string', () => {
    expect(normalizeEmailList('   ')).toEqual([]);
    expect(normalizeEmailList('')).toEqual([]);
  });
});