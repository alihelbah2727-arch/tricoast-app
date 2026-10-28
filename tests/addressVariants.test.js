import { describe, it, expect } from 'vitest';
import { addressVariants } from '../base44/shared/addressVariants.ts';

/**
 * Messy Canadian addresses from Home Depot imports must still geocode. The
 * variant builder strips unit prefixes, postal codes, and province-name
 * suffixes and appends ", Canada", so the Nominatim fallback has a real chance
 * at a hit. These pin each transformation step.
 */

describe('addressVariants', () => {
  it('returns [] for empty / blank input', () => {
    expect(addressVariants('')).toEqual([]);
    expect(addressVariants('   ')).toEqual([]);
  });

  it('always includes the original address verbatim as the first variant', () => {
    const v = addressVariants('10 Main St, Toronto, ON M5V 1A1');
    expect(v[0]).toBe('10 Main St, Toronto, ON M5V 1A1');
  });

  it('strips a leading "UNIT n" prefix', () => {
    const v = addressVariants('UNIT 32 2688 150 ST SURREY, BC V4P 1P1, British Columbia');
    expect(v.some(s => /2688 150 ST/i.test(s) && !/^UNIT 32/i.test(s))).toBe(true);
  });

  it('strips a leading numeric unit before a street number ("1002 1455 GEORGE ST")', () => {
    const v = addressVariants('1002 1455 GEORGE ST WHITE ROCK, BC V4B 0A9, British Columbia');
    expect(v.some(s => /^1455 GEORGE ST/i.test(s))).toBe(true);
  });

  it('removes Canadian postal codes in at least one variant', () => {
    const v = addressVariants('10 Main St, Toronto, ON M5V 1A1');
    expect(v.some(s => !/M5V 1A1/i.test(s) && /10 Main St/i.test(s))).toBe(true);
  });

  it('strips a trailing province name in at least one variant', () => {
    const v = addressVariants('10 Main St, Toronto, ON, British Columbia');
    expect(v.some(s => !/British Columbia/i.test(s))).toBe(true);
  });

  it('completes a truncated well-known city prefix ("VANCOU" → "Vancouver")', () => {
    const v = addressVariants('1803-1710 BAYSHORE VANCOU, British Columbia');
    expect(v.some(s => /Vancouver/i.test(s))).toBe(true);
  });

  it('appends ", Canada" to a leading variant for disambiguation', () => {
    const v = addressVariants('10 Main St, Toronto, ON M5V 1A1');
    expect(v.some(s => /Canada/i.test(s))).toBe(true);
  });

  it('never produces duplicate variants', () => {
    const v = addressVariants('10 Main St, Toronto, ON M5V 1A1, Ontario');
    expect(new Set(v).size).toBe(v.length);
  });
});