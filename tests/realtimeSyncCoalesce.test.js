import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { RealtimeSyncManager } from '@/lib/realtime/syncManager';

/**
 * Cover for the read-amplification defect.
 *
 * Live entity events used to invalidate every mapped query prefix on every
 * flush, so a busy workspace refetched every loaded page over and over. These
 * tests pin the behaviour that fixes it: a burst becomes ONE refetch per
 * affected prefix, a query that is already fresher than the event is left
 * alone, nothing is refetched for a prefix with no mounted readers, and live
 * updates are never disabled — after the coalescing window the next event still
 * refreshes what it touches.
 */

const FLUSH_MS = 600; // the manager's own event debounce

// Fake React Query client. Answers findAll() with the declared query stubs
// using prefix matching, like the real cache does.
function makeQueryClient(stubs = []) {
  const invalidations = [];
  const matches = (key, prefix) =>
    Array.isArray(key) &&
    Array.isArray(prefix) &&
    prefix.length <= key.length &&
    prefix.every((part, i) => JSON.stringify(part) === JSON.stringify(key[i]));

  return {
    invalidations,
    invalidateQueries: (opts = {}) => { invalidations.push(opts); },
    getQueryCache: () => ({
      findAll: ({ queryKey }) => stubs.filter((s) => matches(s.key, queryKey)),
    }),
  };
}

function queryStub({ key, updatedAt = 0, observers = 1, fetchStatus = 'idle' }) {
  return {
    key,
    getObserversCount: () => observers,
    state: { dataUpdatedAt: updatedAt, fetchStatus },
  };
}

function makeSync(queryClient) {
  return new RealtimeSyncManager({ queryClient, base44: { entities: {} } });
}

const flush = () => vi.advanceTimersByTime(FLUSH_MS);

describe('realtime sync: coalesced, freshness-aware invalidation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('refetches a mapped prefix once for a burst of events, not once per event', () => {
    const stale = queryStub({ key: ['quotes'], updatedAt: 0 });
    const qc = makeQueryClient([stale]);
    const sync = makeSync(qc);

    sync._onEntityEvent('Quote', { id: 'q1', type: 'update' });
    flush();

    expect(qc.invalidations).toHaveLength(1);
    expect(qc.invalidations[0].queryKey).toEqual(['quotes']);
    expect(qc.invalidations[0].refetchType).toBe('active');

    // Burst #2 arrives inside the coalescing window, and the first refetch has
    // already landed: nothing may be refetched again.
    sync._lastEventAt = Date.now();
    stale.state.dataUpdatedAt = Date.now();
    sync._onEntityEvent('Quote', { id: 'q2', type: 'update' });
    flush();

    expect(qc.invalidations).toHaveLength(1);
    const stats = sync.getStats();
    expect(stats.coalesced + stats.skippedFresh).toBeGreaterThan(0);
    expect(stats.invalidated).toBe(1);
  });

  it('still refreshes after the window — live updates are not disabled', () => {
    const s = queryStub({ key: ['quotes'], updatedAt: 0 });
    const qc = makeQueryClient([s]);
    const sync = makeSync(qc);

    sync._onEntityEvent('Quote', {});
    flush();
    expect(qc.invalidations).toHaveLength(1);

    // Past the window, with data that is now older than the new event.
    vi.setSystemTime(Date.now() + 5000);
    s.state.dataUpdatedAt = Date.now() - 3000;
    sync._lastEventAt = Date.now();
    sync._onEntityEvent('Quote', {});
    flush();

    expect(qc.invalidations).toHaveLength(2);
  });

  it('does not refetch again for a change our own refresh already covers', () => {
    const s = queryStub({ key: ['quotes'], updatedAt: 0 });
    const qc = makeQueryClient([s]);
    const sync = makeSync(qc);

    sync._onEntityEvent('Quote', {});
    flush();
    expect(qc.invalidations).toHaveLength(1);

    // A second change arrives: our refresh for this prefix was sent after it,
    // so it is already covered and must not trigger another read.
    sync._lastEventAt = Date.now();
    sync._onEntityEvent('Quote', {});
    flush();

    expect(qc.invalidations).toHaveLength(1);
    expect(sync.getStats().skippedFresh).toBeGreaterThan(0);
  });

  it('refetches nothing when no query under the prefix is mounted', () => {
    const idle = queryStub({ key: ['quotes'], updatedAt: 0, observers: 0 });
    const qc = makeQueryClient([idle]);
    const sync = makeSync(qc);

    sync._onEntityEvent('Quote', {});
    flush();

    expect(qc.invalidations).toHaveLength(0);
  });

  it('holds a change that lands mid-fetch and replays it once that fetch settles', () => {
    // The running fetch started before the change, so its answer may not include
    // it: the refresh must be held, never dropped.
    const fetching = queryStub({ key: ['quotes'], updatedAt: 0, fetchStatus: 'fetching' });
    const qc = makeQueryClient([fetching]);
    const sync = makeSync(qc);

    sync._onEntityEvent('Quote', {});
    flush();

    // Nothing is piled onto the in-flight fetch...
    expect(qc.invalidations).toHaveLength(0);
    expect(sync.getStats().deferred).toBeGreaterThan(0);

    // ...and when that fetch settles, the held change is replayed.
    fetching.state.fetchStatus = 'idle';
    vi.advanceTimersByTime(400);
    expect(qc.invalidations).toHaveLength(1);
    expect(qc.invalidations[0].queryKey).toEqual(['quotes']);
  });

  it('replays a change held inside the coalescing window — never one per event, never lost', () => {
    const s = queryStub({ key: ['quotes'], updatedAt: 0 });
    const qc = makeQueryClient([s]);
    const sync = makeSync(qc);

    sync._onEntityEvent('Quote', { id: 'a' });
    flush();
    expect(qc.invalidations).toHaveLength(1); // leading refresh

    // A burst inside the window: held, so exactly one trailing refresh.
    sync._lastEventAt = Date.now() + 100;
    vi.setSystemTime(Date.now() + 200);
    sync._onEntityEvent('Quote', { id: 'b' });
    flush();
    expect(qc.invalidations).toHaveLength(1);

    vi.advanceTimersByTime(3000); // window closes, trailing drain runs
    expect(qc.invalidations).toHaveLength(2);
    expect(sync.getStats().coalesced).toBeGreaterThan(0);
  });

  it('only touches the prefixes mapped to the changed entity', () => {
    // ['quotes'] is mapped to Quote; ['payroll'] is not (nor to any entity in
    // this event), so it must be left alone. Note the map deliberately includes
    // cross-module prefixes such as ['leads'] for a Quote change, so the
    // assertion uses a prefix that is genuinely unrelated.
    const quotes = queryStub({ key: ['quotes'], updatedAt: 0 });
    const payroll = queryStub({ key: ['payroll'], updatedAt: 0 });
    const qc = makeQueryClient([quotes, payroll]);
    const sync = makeSync(qc);

    sync._onEntityEvent('Quote', {});
    flush();

    const prefixes = qc.invalidations.map((i) => JSON.stringify(i.queryKey));
    expect(prefixes).toContain(JSON.stringify(['quotes']));
    expect(prefixes).not.toContain(JSON.stringify(['payroll']));
  });

  it('keeps the throttled broad sweep for an entity with no key map', () => {
    const qc = makeQueryClient([]);
    const sync = makeSync(qc);

    sync._onEntityEvent('SomeUnmappedEntity', {});
    flush();
    expect(qc.invalidations).toHaveLength(1);
    expect(qc.invalidations[0].queryKey).toBeUndefined();

    // The broad sweep stays throttled: an immediate second event adds nothing.
    sync._onEntityEvent('SomeUnmappedEntity', {});
    flush();
    expect(qc.invalidations).toHaveLength(1);
  });
});
it('a change to another quote does not invalidate this quote detail', () => {
  vi.useFakeTimers();
  const client = makeQueryClient([
    queryStub({ key: ['quote', 'a'], updatedAt: 0 }),
    queryStub({ key: ['quote', 'b'], updatedAt: 0 }),
    queryStub({ key: ['serviceLines', 'a'], updatedAt: 0 }),
    queryStub({ key: ['serviceLines', 'b'], updatedAt: 0 }),
  ]);
  const sync = new RealtimeSyncManager({ queryClient: client, base44: { entities: {} } });
  sync._onEntityEvent('Quote', { id: 'b', data: { id: 'b' } });
  vi.advanceTimersByTime(FLUSH_MS + 1);
  const detailKeys = client.invalidations.map(i => i.queryKey).filter(k => ['quote', 'serviceLines'].includes(k?.[0]));
  expect(detailKeys).toContainEqual(['quote', 'b']);
  expect(detailKeys).toContainEqual(['serviceLines', 'b']);
  expect(detailKeys).not.toContainEqual(['quote', 'a']);
  expect(detailKeys).not.toContainEqual(['serviceLines', 'a']);
  sync.stop(); vi.useRealTimers();
});
