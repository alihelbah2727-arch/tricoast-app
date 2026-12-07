import { describe, it, expect } from 'vitest';
import {
  chunkQuoteIds,
  collectQuoteReports,
  REPORT_ID_BATCH,
} from '../src/lib/schedulingReportBatches.js';
import { filterP1Verified, computeP1VerifiedMap } from '../src/lib/p1Verified.js';

const report = (quoteId, verified, createdAt) => ({
  id: `rep-${quoteId}-${createdAt}`,
  quote_id: quoteId,
  payment_1_verified: verified,
  created_date: createdAt,
});

// A fake QuoteReport collection that pages like the real API.
function fakeCollection(rows) {
  return (query, options) => {
    const ids = query.quote_id.$in;
    const matching = rows.filter((r) => ids.includes(r.quote_id));
    const start = options.cursor ? Number(options.cursor) : 0;
    const end = start + options.limit;
    return {
      items: matching.slice(start, end),
      has_more: end < matching.length,
      next_cursor: end < matching.length ? String(end) : null,
    };
  };
}

// The real API rejects a request whose URL is too long (HTTP 414) — which is
// what a single query with every sold job's id became on its second page.
function urlLimitedCollection(rows, maxIdsPerRequest = REPORT_ID_BATCH) {
  const fetch = fakeCollection(rows);
  return (query, options) => {
    if (query.quote_id.$in.length > maxIdsPerRequest) {
      throw new Error('414 URI Too Long');
    }
    return fetch(query, options);
  };
}

const soldJobs = (n) => Array.from({ length: n }, (_, i) => `q${String(i).padStart(3, '0')}`);

describe('Scheduling Hub report read — P1 Verified regression', () => {
  it('never asks for more ids than the URL can carry', () => {
    const batches = chunkQuoteIds(soldJobs(506));
    expect(batches.length).toBe(Math.ceil(506 / REPORT_ID_BATCH));
    expect(Math.max(...batches.map((b) => b.length))).toBeLessThanOrEqual(REPORT_ID_BATCH);
    expect(batches.flat()).toHaveLength(506);
  });

  it('de-duplicates ids and drops empty values', () => {
    const batches = chunkQuoteIds(['a', 'a', '', null, 'b']);
    expect(batches.flat()).toEqual(['a', 'b']);
  });

  it('loads reports even when the API refuses an over-long id list', async () => {
    const jobs = soldJobs(506);
    const rows = jobs.map((id, i) => report(id, true, `2026-01-${String((i % 28) + 1).padStart(2, '0')}T10:00:00.000Z`));
    const fetchPage = urlLimitedCollection(rows);

    // The old single-query read is what failed.
    expect(() => fetchPage({ quote_id: { $in: jobs } }, { sort: '-created_date', limit: 500 }))
      .toThrow(/414/);

    const loaded = await collectQuoteReports(jobs, fetchPage);
    expect(loaded).toHaveLength(506);
    expect(new Set(loaded.map((r) => r.quote_id)).size).toBe(506);
  });

  it('keeps reading past the page cap so no verified job is lost', async () => {
    const jobs = soldJobs(80);
    // Eight revisions per job; the verified Payment 1 row is the oldest one,
    // so it lands past the first 500-row page of the batch.
    const rows = jobs.flatMap((id) => [
      ...[0, 1, 2, 3, 4, 5, 6].map((n) => report(id, false, `2026-02-0${n + 1}T10:00:00.000Z`)),
      report(id, true, '2026-01-01T10:00:00.000Z'),
    ]);
    expect(rows.length).toBeGreaterThan(500);

    const loaded = await collectQuoteReports(jobs, fakeCollection(rows));
    const verifiedQuotes = new Set(loaded.filter((r) => r.payment_1_verified).map((r) => r.quote_id));
    expect(loaded.length).toBe(rows.length);
    expect(verifiedQuotes.size).toBe(80);
  });

  it('returns the rows newest first, as the single sorted read did', async () => {
    const rows = [
      report('q1', true, '2026-01-01T10:00:00.000Z'),
      report('q1', false, '2026-05-01T10:00:00.000Z'),
      report('q2', true, '2026-03-01T10:00:00.000Z'),
    ];
    const loaded = await collectQuoteReports(['q1', 'q2'], fakeCollection(rows));
    expect(loaded.map((r) => r.created_date)).toEqual([
      '2026-05-01T10:00:00.000Z',
      '2026-03-01T10:00:00.000Z',
      '2026-01-01T10:00:00.000Z',
    ]);
  });

  it('reads nothing when the hub has no jobs to scope to', async () => {
    let calls = 0;
    const loaded = await collectQuoteReports([], () => { calls++; return { items: [] }; });
    expect(loaded).toEqual([]);
    expect(calls).toBe(0);
  });
});

describe('P1 Verified tab — a report beyond the first page still verifies its job', () => {
  const quotes = soldJobs(120).map((id) => ({ id, status: 'Sold', is_active: true }));
  const rows = quotes.flatMap((q) => [
    ...[0, 1, 2, 3, 4].map((n) => report(q.id, false, `2026-02-0${n + 1}T10:00:00.000Z`)),
    report(q.id, true, '2026-01-01T10:00:00.000Z'),
  ]);

  it('shows every verified job in P1 Verified', async () => {
    const loaded = await collectQuoteReports(quotes.map((q) => q.id), fakeCollection(rows));
    expect(filterP1Verified(quotes, loaded)).toHaveLength(120);
  });

  it('would have lost verified jobs from a single capped page', () => {
    const onePage = fakeCollection(rows)({ quote_id: { $in: quotes.map((q) => q.id) } }, {
      sort: '-created_date',
      limit: 500,
    });
    expect(filterP1Verified(quotes, onePage.items).length).toBeLessThan(120);
  });

  it('still lets an add-on job inherit its parent’s verification', async () => {
    const loaded = await collectQuoteReports(quotes.map((q) => q.id), fakeCollection(rows));
    const withAddon = [...quotes, { id: 'addon-1', parent_quote_id: 'q000', status: 'Sold' }];
    expect(computeP1VerifiedMap(withAddon, loaded)['addon-1']).toBe(true);
  });
});