import { describe, it, expect } from 'vitest';
import { usableQuoteRecord, shouldRetryEmptyQuote } from '@/lib/quoteLoad';

/**
 * Regression cover for the "Quote Details / Customer Information disappear when
 * opening or revisiting a quote" report.
 *
 * The quote is cached under the shared key ['quote', id], and the screens that
 * read it with Quote.filter({ id }) cache an EMPTY array as a successful result
 * whenever the filter finds no rows. That empty entry counts as fresh for the
 * app's default 3-minute freshness, so React Query never refetches it: the
 * Quote Builder must treat it as "not loaded yet" and re-read once instead of
 * rendering its blank initial form.
 */

const quote = { id: 'q1', customer_name: 'Real Customer', quote_number: 'TC-1' };

describe('usableQuoteRecord', () => {
  it('treats an empty cached read as no record (the disappearing-sections cause)', () => {
    expect(usableQuoteRecord([])).toBe(null);
  });

  it('treats an absent read as no record', () => {
    expect(usableQuoteRecord(undefined)).toBe(null);
    expect(usableQuoteRecord(null)).toBe(null);
  });

  it('returns the real quote when the read resolved', () => {
    expect(usableQuoteRecord([quote])).toEqual(quote);
  });
});

describe('shouldRetryEmptyQuote', () => {
  const base = { data: [], isNew: false, isError: false, hasLoaded: false, alreadyRetried: false };

  it('re-reads an empty result on first load so the saved data appears without a refresh', () => {
    expect(shouldRetryEmptyQuote(base)).toBe(true);
  });

  it('never disturbs a screen that already has the quote loaded (transient read failures keep the data)', () => {
    expect(shouldRetryEmptyQuote({ ...base, hasLoaded: true })).toBe(false);
  });

  it('retries at most once per quote (no refetch loop, no extra API calls)', () => {
    expect(shouldRetryEmptyQuote({ ...base, alreadyRetried: true })).toBe(false);
  });

  it('leaves error handling to the query retry policy and the connection screen', () => {
    expect(shouldRetryEmptyQuote({ ...base, isError: true })).toBe(false);
  });

  it('does not retry for a brand-new quote', () => {
    expect(shouldRetryEmptyQuote({ ...base, isNew: true })).toBe(false);
  });

  it('does not retry when the read resolved a real quote', () => {
    expect(shouldRetryEmptyQuote({ ...base, data: [quote] })).toBe(false);
    expect(shouldRetryEmptyQuote({ ...base, data: undefined })).toBe(false);
  });
});