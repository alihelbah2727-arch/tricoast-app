/**
 * Findings covered: M2, M3 (region tax rates).
 *
 * Plain English: the Quote Builder region dropdown (CANADIAN_REGIONS) offers
 * sub-regions such as Victoria, Kelowna, Vancouver - Mainland, Red Deer, GTA,
 * Ottawa, Montreal and Quebec City. The default tax table (REGION_TAX_RATES) is
 * looked up by the exact region name (QuoteBuilder.jsx ~line 968), and has no
 * entry for any of those sub-regions, so they fall back to the quote's stored
 * rate or 13% — a Victoria (BC) or Montreal (QC) quote is taxed as Ontario HST
 * unless an admin has typed an override into the `tax_rates` setting. That
 * every selectable region resolves to SOME default rate is unambiguous
 * (KNOWN BUG). Which rate each sub-region should carry, and whether BC is 5%
 * (GST only, as REGION_TAX_RATES says) or 12% (GST+PST, as the BC contract and
 * the subcontractor scope tax say), is an owner/accountant decision, so the
 * current numbers are pinned as CURRENT BEHAVIOUR.
 */
import { describe, it, expect, test } from 'vitest';
import { REGION_TAX_RATES, calculateQuoteTotals } from '@/lib/quoteUtils';
import { CANADIAN_REGIONS } from '@/lib/quoteBuilderConstants';
import { getPricingRegion, getDisplayRegion, regionMatches, regionMatchesWithFallback, REGION_TO_PRICING_REGION } from '@/lib/regionUtils';
import { taxInfoForQuote } from '../../base44/shared/subcontractorTradeCost.ts';

const SUB_REGIONS = ['Red Deer', 'Vancouver - Mainland', 'Victoria', 'Kelowna', 'GTA', 'Ottawa', 'Montreal', 'Quebec City'];

// Title-case lookup of the parent region name used by REGION_TAX_RATES.
const parentName = (region) => getDisplayRegion(region);

describe('M2/M3 every selectable region has a default tax rate', () => {
  // When this is fixed, change it.fails to it
  it.fails('KNOWN BUG M2: every region in the dropdown resolves to a rate in REGION_TAX_RATES', () => {
    const missing = CANADIAN_REGIONS.filter((r) => REGION_TAX_RATES[r] === undefined);
    expect(missing).toEqual([]);
  });

  it('the regions with no default rate are exactly the sub-regions (pins the gap)', () => {
    const missing = CANADIAN_REGIONS.filter((r) => REGION_TAX_RATES[r] === undefined);
    expect(missing.sort()).toEqual([...SUB_REGIONS].sort());
  });

  it('every province / territory in the dropdown has a default rate', () => {
    const provinces = CANADIAN_REGIONS.filter((r) => !SUB_REGIONS.includes(r) && r !== 'Calgary' && r !== 'Edmonton');
    provinces.forEach((p) => expect(REGION_TAX_RATES[p], p).toBeTypeOf('number'));
  });

  it('every sub-region in the dropdown maps to a parent pricing region that has a rate', () => {
    SUB_REGIONS.forEach((r) => {
      expect(REGION_TO_PRICING_REGION[r.toLowerCase()], r).toBeDefined();
      expect(REGION_TAX_RATES[parentName(r)], r).toBeTypeOf('number');
    });
  });
});

describe('CURRENT BEHAVIOUR — pending owner decision: what tax rate should each sub-region use (parent province rate?)', () => {
  // QuoteBuilder resolves the rate as REGION_TAX_RATES[region] ?? (quote.tax_rate ?? 13).
  const resolveLikeQuoteBuilder = (region, storedRate) =>
    REGION_TAX_RATES[region] !== undefined ? REGION_TAX_RATES[region] : (storedRate ?? 13);

  it('a new quote in any sub-region falls back to 13% (no stored rate, no admin override)', () => {
    SUB_REGIONS.forEach((r) => expect(resolveLikeQuoteBuilder(r, undefined), r).toBe(13));
  });

  it('the parent-province rate each sub-region would get if it inherited from its parent', () => {
    const inherited = Object.fromEntries(SUB_REGIONS.map((r) => [r, REGION_TAX_RATES[parentName(r)]]));
    expect(inherited).toEqual({
      'Red Deer': 5,
      'Vancouver - Mainland': 5,
      Victoria: 5,
      Kelowna: 5,
      GTA: 13,
      Ottawa: 13,
      Montreal: 14.975,
      'Quebec City': 14.975,
    });
  });

  it('$10,000 Montreal job is taxed $1,300 by the fallback vs $1,497.50 at the Quebec rate', () => {
    const fallback = calculateQuoteTotals([{ total_price: 10000 }], [], false, 0, resolveLikeQuoteBuilder('Montreal'), false, []);
    expect(fallback.taxAmount).toBeCloseTo(1300, 6);
    const quebec = calculateQuoteTotals([{ total_price: 10000 }], [], false, 0, REGION_TAX_RATES.Quebec, false, []);
    expect(quebec.taxAmount).toBeCloseTo(1497.5, 6);
  });

  it('pins the full default table', () => {
    expect(REGION_TAX_RATES).toEqual({
      Calgary: 5, Edmonton: 5, Alberta: 5, 'British Columbia': 5, Manitoba: 12,
      'New Brunswick': 15, 'Newfoundland and Labrador': 15, 'Northwest Territories': 5,
      'Nova Scotia': 15, Nunavut: 5, Ontario: 13, 'Prince Edward Island': 15,
      Quebec: 14.975, Saskatchewan: 11, Yukon: 5,
    });
  });
});

describe('CURRENT BEHAVIOUR — pending owner decision: is BC tax 5% (GST) or 12% (GST+PST) on renovation contracts?', () => {
  it('quote tax table says BC = 5%', () => {
    expect(REGION_TAX_RATES['British Columbia']).toBe(5);
  });

  it('subcontractor scope tax (taxInfoForQuote) says BC = 12% PST+GST, ignoring the quote rate', () => {
    expect(taxInfoForQuote({ region: 'British Columbia', tax_rate: 5 })).toEqual({ rate: 12, label: 'PST+GST' });
  });

  it('taxInfoForQuote treats BC sub-regions and Red Deer as HST at the quote rate / 13%', () => {
    expect(taxInfoForQuote({ region: 'Victoria' })).toEqual({ rate: 13, label: 'HST' });
    expect(taxInfoForQuote({ region: 'Kelowna', tax_rate: 5 })).toEqual({ rate: 5, label: 'HST' });
    expect(taxInfoForQuote({ region: 'Red Deer' })).toEqual({ rate: 13, label: 'HST' });
  });

  it('taxInfoForQuote: Alberta / Calgary / Edmonton are GST 5%; others use the quote rate, defaulting to 13% HST', () => {
    ['Alberta', 'Calgary', 'Edmonton'].forEach((r) => expect(taxInfoForQuote({ region: r, tax_rate: 13 })).toEqual({ rate: 5, label: 'GST' }));
    expect(taxInfoForQuote({ region: 'Quebec', tax_rate: 14.975 })).toEqual({ rate: 14.975, label: 'HST' });
    expect(taxInfoForQuote({ region: 'Ontario', tax_rate: 0 })).toEqual({ rate: 13, label: 'HST' });
    expect(taxInfoForQuote(null)).toEqual({ rate: 13, label: 'HST' });
  });
});

describe('regionUtils (passing checks)', () => {
  it('getPricingRegion maps sub-regions to parents and passes others through lower-cased', () => {
    expect(getPricingRegion(' Victoria ')).toBe('british columbia');
    expect(getPricingRegion('Red Deer')).toBe('alberta');
    expect(getPricingRegion('Manitoba')).toBe('manitoba');
    expect(getPricingRegion('')).toBe('');
    expect(getPricingRegion(null)).toBe('');
  });

  it('getDisplayRegion title-cases the parent', () => {
    expect(getDisplayRegion('GTA')).toBe('Ontario');
    expect(getDisplayRegion('quebec city')).toBe('Quebec');
    expect(getDisplayRegion('')).toBe('');
  });

  it('regionMatches: wildcard, exact sub-region, parent fallback; missing values match', () => {
    expect(regionMatches('All', 'Victoria')).toBe(true);
    expect(regionMatches('Victoria', 'victoria')).toBe(true);
    expect(regionMatches('British Columbia', 'Victoria')).toBe(true);
    expect(regionMatches('Ontario', 'Victoria')).toBe(false);
    expect(regionMatches('', 'Victoria')).toBe(true);
    expect(regionMatches('Ontario', null)).toBe(true);
  });

  it('regionMatchesWithFallback lets Quebec quotes use Ontario catalog rows only', () => {
    expect(regionMatchesWithFallback('Ontario', 'Montréal')).toBe(true);
    expect(regionMatchesWithFallback('Ontario', 'QC')).toBe(true);
    expect(regionMatchesWithFallback('Ontario', 'Alberta')).toBe(false);
    expect(regionMatchesWithFallback('Alberta', 'Quebec')).toBe(false);
    expect(regionMatchesWithFallback('Ontario', '')).toBe(true);
  });
});

test.todo('M2 needs harness: QuoteBuilder.jsx ~968 merges admin `tax_rates` AppSettings over REGION_TAX_RATES; a sub-region rate may exist only in production settings');
