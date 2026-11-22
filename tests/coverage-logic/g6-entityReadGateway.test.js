/**
 * Coverage (G6): gaps in src/lib/entityReadRetry.js and src/lib/requestMonitor.js
 * left by tests/requestThrottle.test.js, tests/entityReadRetry.test.js and
 * tests/retryAfter.test.js.
 *
 * Findings: none from the review.
 *
 * Plain English: every screen's database read goes through one queue that
 * waits out the platform's rate limit. These tests cover the edges: a wait the
 * platform asks for that is longer than two minutes gives up cleanly instead of
 * hanging, a read that finishes after the user signed out is thrown away rather
 * than shown to the next user, and the traffic counters never crash a read.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  retryAfterMs, withRateLimitRetry, stableArgsKey, configureReadGateway, getReadGatewayState,
  setReadGatewayIdentity, runEntityRead, isReadCancelledError, DEFAULT_READ_IDENTITY,
} from '@/lib/entityReadRetry';
import {
  subscribeToRequestStats, getRequestStats, resetRequestStats, recordReadStarted, recordReadSettled,
  recordRetryAttempt, recordDedupeHit, recordReadCancelled, installRequestMonitor,
} from '@/lib/requestMonitor';

const rl = (extra = {}) => Object.assign(new Error('Request failed with status code 429'), { status: 429 }, extra);

beforeEach(() => {
  resetRequestStats();
  configureReadGateway({ maxConcurrent: 6, maxQueueWaitMs: 120_000, reset: true });
});

describe('retryAfterMs: where the platform hides the wait', () => {
  it('reads a plain-string body carrier', () => {
    expect(retryAfterMs({ message: 'x', data: 'Rate limited. Retry after 7 seconds' })).toBe(7000);
  });
  it('reads the wrapped transport error: direct value, header, then advisory text', () => {
    expect(retryAfterMs({ message: 'wrapped', originalError: { retry_after: '3' } })).toBe(3000);
    expect(retryAfterMs({ message: 'wrapped', originalError: { response: { headers: { 'Retry-After': '4' } } } })).toBe(4000);
    expect(retryAfterMs({ message: 'wrapped', originalError: { data: { error: 'retry-after: 2.5s' } } })).toBe(2500);
    expect(retryAfterMs({ message: 'wrapped', originalError: { message: 'nothing here' } })).toBeNull();
  });
  it('a circular carrier is skipped without throwing', () => {
    const data = { error: 'limit exceeded' };
    data.self = data;
    expect(retryAfterMs({ message: 'm', data })).toBeNull();
  });
  it('a headers object whose get() throws falls back to plain keys', () => {
    const headers = { get: () => { throw new Error('bad'); }, 'retry-after': '6' };
    expect(retryAfterMs({ headers })).toBe(6000);
  });
});

describe('withRateLimitRetry: cancellation between retries', () => {
  it('an AbortSignal fired during the wait stops the retry with a cancelled error', async () => {
    const ctrl = new AbortController();
    let calls = 0;
    const p = withRateLimitRetry(async () => { calls += 1; if (calls === 1) setTimeout(() => ctrl.abort(), 1); throw rl(); },
      { attempts: 3, baseDelayMs: 5, maxDelayMs: 5, signal: ctrl.signal });
    const err = await p.catch((e) => e);
    expect(isReadCancelledError(err)).toBe(true);
    expect(calls).toBe(1);
  });
});

describe('stableArgsKey edge values', () => {
  it('serialises null, undefined, booleans, bigint and nested objects with sorted keys', () => {
    expect(stableArgsKey([null, undefined, true, 10n, { b: [1, 'x'], a: { d: null, c: 2 } }]))
      .toBe('null|undefined|true|10|{"a":{"c":2,"d":null},"b":[1,"x"]}');
    expect(stableArgsKey(undefined)).toBe('');
  });
  it('functions, symbols and >6-deep nesting make the read non-dedupable (null key)', () => {
    expect(stableArgsKey([() => 1])).toBeNull();
    expect(stableArgsKey([Symbol('s')])).toBeNull();
    expect(stableArgsKey([{ a: { b: { c: { d: { e: { f: { g: { h: 1 } } } } } } } }])).toBeNull();
  });
});

describe('gateway configuration and identity', () => {
  it('configure ignores invalid values and reports state', () => {
    configureReadGateway({ maxConcurrent: 0, maxQueueWaitMs: -1 });
    configureReadGateway({ maxConcurrent: 3, maxQueueWaitMs: 500 });
    expect(getReadGatewayState()).toMatchObject({ identity: DEFAULT_READ_IDENTITY, maxConcurrentReads: 3, maxQueueWaitMs: 500, active: 0, waiting: 0 });
  });
  it('setting the same identity again is not a change', () => {
    expect(setReadGatewayIdentity('user-1:admin')).toBe(true);
    expect(setReadGatewayIdentity('user-1:admin')).toBe(false);
    expect(setReadGatewayIdentity(null)).toBe(true);
    expect(getReadGatewayState().identity).toBe(DEFAULT_READ_IDENTITY);
  });
  it('reset drops queued reads un-sent', async () => {
    configureReadGateway({ maxConcurrent: 1 });
    let release;
    const first = runEntityRead({ entity: 'Quote', operation: 'list', read: () => new Promise((r) => { release = r; }) });
    const queuedRead = vi.fn(async () => 'never');
    const second = runEntityRead({ entity: 'Lead', operation: 'list', read: queuedRead });
    await Promise.resolve();
    expect(getReadGatewayState().waiting).toBe(1);
    configureReadGateway({ reset: true });
    const err = await second.catch((e) => e);
    expect(isReadCancelledError(err)).toBe(true);
    expect(queuedRead).not.toHaveBeenCalled();
    release([]);
    await first;
  });
  it('a read that answers after the identity changed is discarded, not handed to the new user', async () => {
    let resolveRead;
    const p = runEntityRead({ entity: 'Quote', operation: 'get', key: 'q1', read: () => new Promise((r) => { resolveRead = r; }) });
    await new Promise((r) => setTimeout(r, 0));
    setReadGatewayIdentity('user-2:user');
    resolveRead({ id: 'q1', total: 5000 });
    const err = await p.catch((e) => e);
    expect(isReadCancelledError(err)).toBe(true);
  });
  it('an already-aborted signal is refused before queueing and counted as cancelled', async () => {
    const ctrl = new AbortController();
    ctrl.abort();
    const read = vi.fn();
    const err = await runEntityRead({ entity: 'Quote', operation: 'list', read, signal: ctrl.signal }).catch((e) => e);
    expect(isReadCancelledError(err)).toBe(true);
    expect(read).not.toHaveBeenCalled();
    expect(getRequestStats().byTarget['Quote.list'].cancelled).toBe(1);
  });
});

describe('cooldown longer than the 2-minute recovery window', () => {
  it('a 429 asking for 200s fails at once, and the next read gives up instead of hanging', async () => {
    const first = await runEntityRead({ entity: 'Quote', operation: 'list', read: async () => { throw rl({ retryAfter: 200 }); } }).catch((e) => e);
    expect(first.status).toBe(429);
    const next = vi.fn(async () => []);
    const err = await runEntityRead({ entity: 'Lead', operation: 'list', read: next }).catch((e) => e);
    expect(err.message).toBe('Read recovery window exceeded; please retry shortly.');
    expect(next).not.toHaveBeenCalled();
    const stats = getRequestStats();
    expect(stats.rateLimited).toBe(1);
    expect(stats.failed).toBe(2);
  });
});

describe('requestMonitor', () => {
  it('listeners get every update; a throwing listener never breaks a request; unsubscribe stops updates', () => {
    const seen = [];
    const off = subscribeToRequestStats((s) => seen.push(s.requests));
    const offBad = subscribeToRequestStats(() => { throw new Error('listener bug'); });
    expect(() => recordReadStarted('Quote.get')).not.toThrow();
    off();
    offBad();
    recordReadStarted('Quote.get');
    expect(seen).toEqual([1]);
  });
  it('tracks at most 40 targets; extra targets still count in the totals', () => {
    for (let i = 0; i < 45; i++) {
      recordReadStarted(`E${i}.list`);
      recordReadSettled(`E${i}.list`, { ok: false, rateLimited: true });
      recordRetryAttempt(`E${i}.list`);
      recordDedupeHit(`E${i}.list`);
      recordReadCancelled(`E${i}.list`);
    }
    const s = getRequestStats();
    expect(Object.keys(s.byTarget)).toHaveLength(40);
    expect(s.byTarget['E44.list']).toBeUndefined();
    expect(s).toMatchObject({ requests: 45, failed: 45, rateLimited: 45, retries: 45, deduped: 45, cancelled: 45 });
    expect(s.recent429.length).toBeLessThanOrEqual(45);
    expect(s.lastMinute).toEqual({ requests: 45, rateLimited: 45 });
  });
  it('a missing target is bucketed as "unknown"', () => {
    recordReadSettled(undefined, { ok: false, rateLimited: true });
    const s = getRequestStats();
    expect(s.byTarget.unknown).toMatchObject({ failed: 1, rateLimited: 1 });
    expect(s.recent429[0].target).toBe('unknown');
  });
  it('installs console helpers on the global scope', () => {
    installRequestMonitor();
    expect(globalThis.__tricoastRequests).toBe(getRequestStats);
    expect(globalThis.__tricoastRequestsReset).toBe(resetRequestStats);
  });
});
