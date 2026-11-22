// @vitest-environment jsdom
/**
 * Coverage (G6): src/lib/realtime/syncManager.js — the parts not covered by
 * tests/realtimeSyncCoalesce.test.js: start/stop, subscriptions, record-scoped
 * Quote invalidation, the throttled broad fallback for unmapped entities, the
 * visibility reconcile, the stale-only polling sweep, held ("owed") refreshes
 * and the singleton.
 *
 * Findings: none from the review.
 *
 * Plain English: when another user changes a quote, open screens are told to
 * reload just what changed — not everything, and not over and over.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { RealtimeSyncManager, getRealtimeSync } from '@/lib/realtime/syncManager';
import { SUBSCRIBED_ENTITIES } from '@/lib/realtime/entityKeyMap';

function makeQueryClient(stubs = []) {
  const invalidations = [];
  const refetches = [];
  const matches = (key, prefix) => prefix.every((p, i) => JSON.stringify(p) === JSON.stringify(key[i]));
  return {
    invalidations,
    refetches,
    stubs,
    invalidateQueries: (o = {}) => invalidations.push(o),
    refetchQueries: (o) => refetches.push(o),
    getQueryCache: () => ({ findAll: ({ queryKey }) => stubs.filter((s) => matches(s.key, queryKey)) }),
  };
}
const stub = (key, { observers = 1, fetchStatus = 'idle' } = {}) => ({ key, getObserversCount: () => observers, state: { fetchStatus } });

function makeBase44(names = SUBSCRIBED_ENTITIES) {
  const handlers = {};
  const unsubs = {};
  const entities = {};
  names.forEach((n) => {
    unsubs[n] = vi.fn();
    entities[n] = { subscribe: (fn) => { handlers[n] = fn; return unsubs[n]; } };
  });
  return { base44: { entities }, handlers, unsubs };
}

let visibility = 'visible';
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-21T12:00:00Z'));
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('start / stop', () => {
  it('subscribes to every curated entity once; stop unsubscribes all and clears timers', () => {
    const qc = makeQueryClient();
    const { base44, unsubs } = makeBase44();
    const m = new RealtimeSyncManager({ queryClient: qc, base44 });
    m.start();
    m.start(); // idempotent
    expect(m.unsubscribers).toHaveLength(SUBSCRIBED_ENTITIES.length);
    m.stop();
    expect(Object.values(unsubs).every((u) => u.mock.calls.length === 1)).toBe(true);
    expect(m.unsubscribers).toHaveLength(0);
    expect(m._pollTimer).toBeNull();
  });
  it('tolerates missing entities, a throwing subscribe, a non-function return and a throwing unsubscribe', () => {
    const qc = makeQueryClient();
    const entities = {
      Quote: { subscribe: () => { throw new Error('no socket'); } },
      Lead: { subscribe: () => 'not-a-fn' },
      Notification: { subscribe: () => () => { throw new Error('bye'); } },
    };
    const m = new RealtimeSyncManager({ queryClient: qc, base44: { entities } });
    m.start();
    expect(m.unsubscribers).toHaveLength(1);
    expect(() => m.stop()).not.toThrow();
  });
});

describe('event handling', () => {
  it('an event marks the socket healthy and, after 600ms, refetches mounted mapped prefixes', () => {
    const qc = makeQueryClient([stub(['receipts']), stub(['fin-ops-reports'], { observers: 0 })]);
    const { base44, handlers } = makeBase44();
    const m = new RealtimeSyncManager({ queryClient: qc, base44 });
    m.start();
    handlers.Receipt({ id: 'r1', data: {} });
    expect(m.healthy).toBe(true);
    expect(qc.invalidations).toHaveLength(0);
    vi.advanceTimersByTime(600);
    expect(qc.invalidations).toEqual([{ queryKey: ['receipts'], refetchType: 'active' }]);
    expect(m.getStats()).toMatchObject({ flushes: 1, invalidated: 1, skippedIdle: 2 }); // fin-ops-reports idle, payment-summary-reports unmounted
    m.stop();
  });
  it('Quote events are scoped to the quote id and its parent for detail prefixes only', () => {
    const qc = makeQueryClient([stub(['quote', 'q1']), stub(['quote', 'p1']), stub(['quote', 'other']), stub(['quotes'])]);
    const m = new RealtimeSyncManager({ queryClient: qc, base44: { entities: {} } });
    m._onEntityEvent('Quote', { id: 'q1', data: { parent_quote_id: 'p1' } });
    vi.advanceTimersByTime(600);
    const keys = qc.invalidations.map((i) => JSON.stringify(i.queryKey));
    expect(keys).toEqual(expect.arrayContaining(['["quotes"]', '["quote","q1"]', '["quote","p1"]']));
    expect(keys).not.toContain('["quote"]');
  });
  it('child-record events scope by quote_id; one event without a quote id widens the whole batch', () => {
    const qc = makeQueryClient([stub(['serviceLines', 'q1']), stub(['serviceLines', 'q2'])]);
    const m = new RealtimeSyncManager({ queryClient: qc, base44: { entities: {} } });
    m._onEntityEvent('ServiceLineItem', { data: { quote_id: 'q1' } });
    vi.advanceTimersByTime(600);
    expect(qc.invalidations.map((i) => i.queryKey)).toContainEqual(['serviceLines', 'q1']);
    expect(qc.invalidations.map((i) => i.queryKey)).not.toContainEqual(['serviceLines']);
    qc.invalidations.length = 0;
    vi.advanceTimersByTime(3000);
    m._onEntityEvent('ServiceLineItem', { data: { quote_id: 'q2' } });
    m._onEntityEvent('ServiceLineItem', { data: {} });
    m._onEntityEvent('ServiceLineItem', { data: { quote_id: 'q1' } }); // stays widened
    vi.advanceTimersByTime(600);
    expect(qc.invalidations.map((i) => i.queryKey)).toContainEqual(['serviceLines']);
  });
  it('unmapped entities trigger one broad active refetch, throttled to once per 1.5s', () => {
    const qc = makeQueryClient();
    const m = new RealtimeSyncManager({ queryClient: qc, base44: { entities: {} } });
    m._onEntityEvent('NoMap', {});
    vi.advanceTimersByTime(600);
    m._onEntityEvent('NoMap', {});
    vi.advanceTimersByTime(600);
    expect(qc.invalidations).toEqual([{ refetchType: 'active' }]);
    vi.advanceTimersByTime(1000);
    m._onEntityEvent('NoMap', {});
    vi.advanceTimersByTime(600);
    expect(qc.invalidations).toHaveLength(2);
  });
  it('a query client that throws never breaks the manager', () => {
    const qc = {
      invalidateQueries: () => { throw new Error('x'); },
      refetchQueries: () => { throw new Error('x'); },
      getQueryCache: () => { throw new Error('x'); },
    };
    const m = new RealtimeSyncManager({ queryClient: qc, base44: { entities: {} } });
    m._onEntityEvent('NoMap', {});
    m._onEntityEvent('Receipt', {});
    expect(() => vi.advanceTimersByTime(600)).not.toThrow();
    expect(() => m._refresh('k', ['x'], Date.now())).not.toThrow();
    expect(() => m._reconcile()).not.toThrow();
    m._startPolling();
    expect(() => vi.advanceTimersByTime(60_000)).not.toThrow();
    m.stop();
  });
  it('a query whose observer count throws counts as unmounted', () => {
    const qc = makeQueryClient([{ key: ['receipts'], getObserversCount: () => { throw new Error('gone'); }, state: {} }]);
    const m = new RealtimeSyncManager({ queryClient: qc, base44: { entities: {} } });
    expect(m._activeQueries(['receipts'])).toEqual([]);
  });
});

describe('held (owed) refreshes', () => {
  it('a prefix whose every query is fetching is held, then replayed once the fetch settles', () => {
    const s = stub(['receipts'], { fetchStatus: 'fetching' });
    const qc = makeQueryClient([s]);
    const m = new RealtimeSyncManager({ queryClient: qc, base44: { entities: {} } });
    m._onEntityEvent('Receipt', {});
    vi.advanceTimersByTime(600);
    expect(m.getStats().deferred).toBe(1);
    expect(qc.invalidations).toHaveLength(0);
    vi.advanceTimersByTime(400); // still fetching -> held again
    expect(qc.invalidations).toHaveLength(0);
    s.state.fetchStatus = 'idle';
    vi.advanceTimersByTime(400);
    expect(qc.invalidations).toEqual([{ queryKey: ['receipts'], refetchType: 'active' }]);
  });
  it('gives up after 40 drains and counts it as abandoned (polling takes over)', () => {
    const qc = makeQueryClient([stub(['receipts'], { fetchStatus: 'fetching' })]);
    const m = new RealtimeSyncManager({ queryClient: qc, base44: { entities: {} } });
    m._onEntityEvent('Receipt', {});
    vi.advanceTimersByTime(600 + 400 * 45);
    expect(m.getStats().owedAbandoned).toBe(1);
    expect(m._owedPrefixes.size).toBe(0);
    expect(qc.invalidations).toHaveLength(0);
  });
  it('a held prefix that loses its readers is dropped silently', () => {
    const s = stub(['receipts'], { fetchStatus: 'fetching' });
    const qc = makeQueryClient([s]);
    const m = new RealtimeSyncManager({ queryClient: qc, base44: { entities: {} } });
    m._onEntityEvent('Receipt', {});
    vi.advanceTimersByTime(600);
    qc.stubs.length = 0;
    vi.advanceTimersByTime(400);
    expect(m._owedPrefixes.size).toBe(0);
    expect(qc.invalidations).toHaveLength(0);
    m._drainOwed(); // empty drain is a no-op
  });
  it('a second event inside the 2.5s window is held and replayed when the window closes', () => {
    const qc = makeQueryClient([stub(['receipts'])]);
    const m = new RealtimeSyncManager({ queryClient: qc, base44: { entities: {} } });
    m._onEntityEvent('Receipt', {});
    vi.advanceTimersByTime(600);
    expect(qc.invalidations).toHaveLength(1);
    m.lastEventAt = Date.now() + 1; // event after our refresh
    m._lastEventAt = m.lastEventAt;
    vi.advanceTimersByTime(5);
    m._onEntityEvent('Receipt', {});
    vi.advanceTimersByTime(600);
    expect(m.getStats().coalesced).toBe(1);
    expect(qc.invalidations).toHaveLength(1);
    vi.advanceTimersByTime(2500);
    expect(qc.invalidations).toHaveLength(2);
  });
});

describe('event time used for the "already fresh" check', () => {
  // NEW-G6-3: subscriptions stamp `this.lastEventAt` (syncManager.js:96) but _flush
  // reads `this._lastEventAt` (syncManager.js:136), which nothing in the app sets
  // (only tests/realtimeSyncCoalesce.test.js sets it by hand). So in production the
  // event time is always the flush time and a refresh that was already sent after
  // the change is repeated: extra reads against the platform rate limit (no stale data).
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG NEW-G6-3: a change already covered by a later refresh is not refetched again', () => {
    const s = stub(['receipts'], { fetchStatus: 'fetching' });
    const qc = makeQueryClient([s]);
    const { base44, handlers } = makeBase44(['Receipt']);
    const m = new RealtimeSyncManager({ queryClient: qc, base44 });
    m.start();
    handlers.Receipt({ data: {} });          // t=0
    vi.advanceTimersByTime(600);             // flush: fetching -> held, drain at t=1000
    vi.advanceTimersByTime(200);
    handlers.Receipt({ data: {} });          // t=800, flush at t=1400
    vi.advanceTimersByTime(100);
    s.state.fetchStatus = 'idle';            // t=900
    vi.advanceTimersByTime(100);             // t=1000: held refresh sent (after the t=800 change)
    expect(qc.invalidations).toHaveLength(1);
    vi.advanceTimersByTime(4000);
    m.stop();
    expect(m.getStats().skippedFresh).toBe(1);
    expect(qc.invalidations).toHaveLength(1);
  });
});

describe('visibility reconcile and polling', () => {
  it('reconciles all active queries when the tab returns after 30s or more; not after a short blur', () => {
    const qc = makeQueryClient();
    const m = new RealtimeSyncManager({ queryClient: qc, base44: { entities: {} } });
    m.start();
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(10_000);
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(qc.invalidations).toHaveLength(0);
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(30_000);
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(qc.invalidations).toEqual([{ refetchType: 'active' }]);
    m.stop();
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(m._hiddenAt).toBeNull(); // listener removed on stop
  });
  it('polls every 60s for stale active queries, only while visible', () => {
    const qc = makeQueryClient();
    const m = new RealtimeSyncManager({ queryClient: qc, base44: { entities: {} } });
    m.start();
    m._startPolling(); // second call is a no-op
    vi.advanceTimersByTime(60_000);
    expect(qc.refetches).toEqual([{ type: 'active', stale: true }]);
    visibility = 'hidden';
    vi.advanceTimersByTime(60_000);
    expect(qc.refetches).toHaveLength(1);
    m.stop();
  });
});

describe('getRealtimeSync', () => {
  it('returns one shared instance for the session', () => {
    const a = getRealtimeSync({ queryClient: makeQueryClient(), base44: { entities: {} } });
    const b = getRealtimeSync({ queryClient: makeQueryClient(), base44: { entities: {} } });
    expect(a).toBe(b);
    expect(a).toBeInstanceOf(RealtimeSyncManager);
  });
});
