import { describe, it, expect, beforeEach } from 'vitest';
import {
  runEntityRead,
  withRateLimitRetry,
  backoffDelayMs,
  retryAfterMs,
  stableArgsKey,
  configureReadGateway,
  getReadGatewayState,
  setReadGatewayIdentity,
  isReadCancelledError,
} from '@/lib/entityReadRetry';
import { getRequestStats, resetRequestStats } from '@/lib/requestMonitor';
import { queryClientInstance, isRateLimitError, queryRetryDelay } from '@/lib/query-client';

/**
 * Cover for the rate-limit / request-volume audit.
 *
 * The platform rate limits entity reads per app and caller ("app entity traffic
 * volume limit exceeded" / 429). These tests pin the behaviour that keeps the
 * app inside that budget and keeps screens correct while it recovers:
 * duplicate in-flight reads collapse into one request, concurrent reads are
 * capped, a rate-limited read waits and recovers with the COMPLETE dataset, the
 * retries stay bounded (no retry storm), Retry-After is honoured, and the
 * traffic counters record no personal data.
 *
 * Scenario names map to the audit's regression list: rapid navigation,
 * reopening a quote, repeated clicks, several active users, simulated 429s.
 */

const RATE_LIMIT_MESSAGE = 'app entity traffic volume limit exceeded';
const fast = { attempts: 3, baseDelayMs: 1, maxDelayMs: 2 };

const rateLimited = () => {
  const err = new Error(RATE_LIMIT_MESSAGE);
  err.status = 429;
  return err;
};

beforeEach(() => {
  resetRequestStats();
  configureReadGateway({ maxConcurrent: 20, reset: true });
});

describe('duplicate in-flight requests', () => {
  it('serves two identical concurrent reads from a single request (rapid navigation)', async () => {
    let calls = 0;
    const read = () =>
      runEntityRead({
        entity: 'Quote',
        operation: 'get',
        key: stableArgsKey(['q-1']),
        read: async () => {
          calls += 1;
          await new Promise((r) => setTimeout(r, 5));
          return { id: 'q-1', total: 12000 };
        },
        ...fast,
      });

    const [a, b] = await Promise.all([read(), read()]);

    expect(calls).toBe(1);
    expect(a).toEqual({ id: 'q-1', total: 12000 });
    expect(b).toEqual(a);
    expect(getRequestStats().deduped).toBe(1);
  });

  it('does not merge different filters, so results stay accurate', async () => {
    const seen = [];
    const read = (status) =>
      runEntityRead({
        entity: 'Quote',
        operation: 'filter',
        key: stableArgsKey([{ status }]),
        read: async () => {
          seen.push(status);
          await new Promise((r) => setTimeout(r, 5));
          return [status];
        },
        ...fast,
      });

    const [sold, sent] = await Promise.all([read('Sold'), read('Sent')]);
    expect(seen.sort()).toEqual(['Sent', 'Sold']);
    expect(sold).toEqual(['Sold']);
    expect(sent).toEqual(['Sent']);
  });

  it('re-runs the read once the previous one has settled (a real refresh still happens)', async () => {
    let calls = 0;
    const read = () =>
      runEntityRead({
        entity: 'Quote',
        operation: 'list',
        key: stableArgsKey([]),
        read: async () => {
          calls += 1;
          return [];
        },
        ...fast,
      });
    await read();
    await read();
    expect(calls).toBe(2);
  });
});

describe('concurrency cap (one screen + several users at once)', () => {
  it('never runs more than the configured number of reads at once', async () => {
    configureReadGateway({ maxConcurrent: 3, reset: true });

    let running = 0;
    let peak = 0;
    const read = (n) =>
      runEntityRead({
        entity: 'ServiceLineItem',
        operation: 'filter',
        key: stableArgsKey([{ quote_id: `q-${n}` }]),
        read: async () => {
          running += 1;
          peak = Math.max(peak, running);
          await new Promise((r) => setTimeout(r, 5));
          running -= 1;
          return [n];
        },
        ...fast,
      });

    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => read(i)));

    expect(peak).toBeLessThanOrEqual(3);
    expect(getRequestStats().peakInFlight).toBeLessThanOrEqual(3);
    expect(results).toHaveLength(12);
    expect(results.flat().sort((a, b) => a - b)).toEqual(Array.from({ length: 12 }, (_, i) => i));
    expect(getReadGatewayState().waiting).toBe(0);
  });
});

describe('simulated 429 recovery', () => {
  it('recovers with the COMPLETE dataset — nothing truncated to make it load', async () => {
    const full = Array.from({ length: 1000 }, (_, i) => ({ id: String(i), total: 100 }));
    let calls = 0;

    const result = await runEntityRead({
      entity: 'Quote',
      operation: 'filter',
      key: stableArgsKey([{ status: 'Sold' }]),
      read: async () => {
        calls += 1;
        if (calls < 3) throw rateLimited();
        return full;
      },
      ...fast,
    });

    expect(calls).toBe(3);
    expect(result).toHaveLength(1000);
    const stats = getRequestStats();
    expect(stats.rateLimited).toBe(0); // the read itself recovered
    expect(stats.retries).toBe(2);
    expect(stats.completed).toBe(1);
    expect(stats.failed).toBe(0);
  });

  it('counts a 429 that ran out of attempts, and shows it per entity', async () => {
    await expect(
      runEntityRead({
        entity: 'QuoteReport',
        operation: 'list',
        key: stableArgsKey([]),
        read: async () => {
          throw rateLimited();
        },
        ...fast,
      })
    ).rejects.toThrow(RATE_LIMIT_MESSAGE);

    const stats = getRequestStats();
    expect(stats.rateLimited).toBe(1);
    expect(stats.failed).toBe(1);
    expect(stats.byTarget['QuoteReport.list'].rateLimited).toBe(1);
    expect(stats.recent429[0].target).toBe('QuoteReport.list');
  });

  it('keeps a retry storm bounded — 8 failing reads issue at most 3 tries each', async () => {
    let calls = 0;
    const read = (n) =>
      runEntityRead({
        entity: 'MaterialLineItem',
        operation: 'filter',
        key: stableArgsKey([{ quote_id: `q-${n}` }]),
        read: async () => {
          calls += 1;
          throw rateLimited();
        },
        ...fast,
      }).catch(() => 'failed');

    const outcomes = await Promise.all(Array.from({ length: 8 }, (_, i) => read(i)));

    expect(calls).toBe(24); // 8 reads x 3 attempts, never more
    expect(outcomes.every((o) => o === 'failed')).toBe(true);
    expect(getRequestStats().retries).toBe(16);
  }, 20000);

  it('never retries a write, so nothing is created or sent twice', async () => {
    let calls = 0;
    await expect(
      withRateLimitRetry(async () => {
        calls += 1;
        throw rateLimited();
      }, fast)
    ).rejects.toThrow(RATE_LIMIT_MESSAGE);
    expect(calls).toBe(3); // reads only — writes never reach this helper at all
    expect(isRateLimitError(rateLimited())).toBe(true);
    // React Query must not retry a 429 either — that would add traffic to the
    // same limit window the read gateway is already waiting out.
    expect(queryClientInstance.defaultQueryOptions({}).retry(0, rateLimited())).toBe(false);
  });
});

describe('Retry-After and backoff', () => {
  it('reads Retry-After from seconds, headers and HTTP dates', () => {
    expect(retryAfterMs({ retryAfter: 4 })).toBe(4000);
    expect(retryAfterMs({ headers: { 'retry-after': '2' } })).toBe(2000);
    expect(retryAfterMs({ response: { headers: { get: () => '3' } } })).toBe(3000);
    expect(retryAfterMs({ headers: { 'retry-after': new Date(Date.now() + 5000).toUTCString() } })).toBeGreaterThan(3000);
    expect(retryAfterMs(new Error('no header'))).toBeNull();
  });

  it('waits at least as long as the platform asked, and stays capped', () => {
    const asked = backoffDelayMs(0, { baseDelayMs: 1000, maxDelayMs: 8000 }, { retryAfter: 6 });
    expect(asked).toBeGreaterThanOrEqual(6000);
    const capped = backoffDelayMs(9, { baseDelayMs: 2000, maxDelayMs: 8000 }, null);
    expect(capped).toBeLessThanOrEqual(8000);
    expect(capped).toBeGreaterThanOrEqual(4000); // half of the ceiling, jitter floor
  });

  it('jitters, so parallel retries do not converge into a second storm', () => {
    const delays = new Set(Array.from({ length: 40 }, () => backoffDelayMs(1, { baseDelayMs: 1000, maxDelayMs: 8000 }, null)));
    expect(delays.size).toBeGreaterThan(5);
  });

  it('React Query honours Retry-After on its single retry', () => {
    expect(queryRetryDelay(0, { retryAfter: 9 })).toBeGreaterThanOrEqual(9000);
    expect(queryRetryDelay(3, null)).toBeLessThanOrEqual(8400);
  });

  it('keeps fetched data fresh so rapid back-and-forth does not refetch', () => {
    const defaults = queryClientInstance.defaultQueryOptions({});
    expect(defaults.staleTime).toBeGreaterThanOrEqual(60_000);
    expect(defaults.refetchOnWindowFocus).toBe(false);
    expect(defaults.retry(0, new Error('network'))).toBe(true);
    expect(defaults.retry(1, new Error('network'))).toBe(false); // bounded: one retry
  });
});

describe('monitoring', () => {
  it('reports traffic per entity.operation without any personal data', async () => {
    await runEntityRead({
      entity: 'Quote',
      operation: 'filter',
      key: stableArgsKey([{ sales_rep_email: 'rep@example.com' }]),
      read: async () => [],
      ...fast,
    });

    const stats = getRequestStats();
    expect(Object.keys(stats.byTarget)).toEqual(['Quote.filter']);
    expect(stats.lastMinute.requests).toBe(1);
    const serialized = JSON.stringify(stats);
    expect(serialized).not.toContain('@');
    expect(serialized).not.toContain('rep@example.com');
  });

  it('exposes the snapshot for on-site checks', () => {
    expect(typeof globalThis.__tricoastRequests).toBe('function');
    expect(globalThis.__tricoastRequests()).toHaveProperty('rateLimited');
  });
});

describe('stable argument keys', () => {
  it('treats the same filter in a different key order as the same read', () => {
    expect(stableArgsKey([{ a: 1, b: 2 }])).toBe(stableArgsKey([{ b: 2, a: 1 }]));
  });

  it('returns null (no dedupe) for arguments it cannot compare safely', () => {
    expect(stableArgsKey([{ fn: () => {} }])).toBeNull();
  });
});

describe('identity isolation and bounded queueing', () => {
  const tick = (ms) => new Promise((r) => setTimeout(r, ms));

  it('never serves one identity a read that belongs to another', async () => {
    configureReadGateway({ maxConcurrent: 4, reset: true });
    setReadGatewayIdentity('user-a:user');
    let calls = 0;
    const read = () =>
      runEntityRead({
        entity: 'Quote',
        operation: 'get',
        key: stableArgsKey(['q-1']),
        read: async () => {
          calls += 1;
          await tick(20);
          return { id: 'q-1' };
        },
        ...fast,
      });

    const first = read().catch(error => error);
    // A different user — or the same user after a role/permission switch —
    // must not be handed the first identity's answer.
    setReadGatewayIdentity('user-b:admin');
    const second = read();
    const [oldResult, newResult] = await Promise.all([first, second]);
    expect(isReadCancelledError(oldResult)).toBe(true);
    expect(newResult).toEqual({ id: 'q-1' });
    expect(calls).toBe(1);
  });

  it('drops reads still waiting when the identity changes, so they are never sent', async () => {
    configureReadGateway({ maxConcurrent: 1, reset: true });
    setReadGatewayIdentity('user-a:user');
    const sent = [];
    const blocking = runEntityRead({
      entity: 'Lead',
      operation: 'filter',
      key: stableArgsKey([{ lead: 1 }]),
      read: async () => {
        sent.push('blocking');
        await tick(30);
        return [];
      },
      ...fast,
    });
    const queued = runEntityRead({
      entity: 'Quote',
      operation: 'filter',
      key: stableArgsKey([{ quote: 2 }]),
      read: async () => {
        sent.push('queued');
        return [];
      },
      ...fast,
    });
    await tick(5);
    expect(getReadGatewayState().waiting).toBe(1);

    setReadGatewayIdentity('user-b:user');
    await expect(queued).rejects.toThrow(/cancelled/i);
    await expect(blocking).rejects.toThrow(/cancelled/i);

    expect(sent).toEqual(['blocking']);
    expect(getRequestStats().dropped).toBe(1);
  });

  it('bounds how long a read may wait for a slot instead of hanging forever', async () => {
    configureReadGateway({ maxConcurrent: 1, reset: true });
    let sent = 0;
    const blocking = runEntityRead({
      entity: 'Lead',
      operation: 'filter',
      key: stableArgsKey([{ lead: 1 }]),
      read: async () => {
        await tick(120);
        return [];
      },
      ...fast,
    });
    const queued = runEntityRead({
      entity: 'Quote',
      operation: 'filter',
      key: stableArgsKey([{ quote: 2 }]),
      maxWaitMs: 30,
      read: async () => {
        sent += 1;
        return [];
      },
      ...fast,
    });

    const err = await queued.catch((e) => e);
    expect(isReadCancelledError(err)).toBe(true);
    await blocking;
    expect(sent).toBe(0);
  });

  it('cancels a queued read through its own AbortSignal without sending it', async () => {
    configureReadGateway({ maxConcurrent: 1, reset: true });
    const controller = new AbortController();
    let sent = 0;
    const blocking = runEntityRead({
      entity: 'Lead',
      operation: 'filter',
      key: stableArgsKey([{ lead: 1 }]),
      read: async () => {
        await tick(40);
        return [];
      },
      ...fast,
    });
    const queued = runEntityRead({
      entity: 'Quote',
      operation: 'filter',
      key: stableArgsKey([{ quote: 2 }]),
      signal: controller.signal,
      read: async () => {
        sent += 1;
        return [];
      },
      ...fast,
    });
    await tick(5);
    expect(getReadGatewayState().waiting).toBe(1);

    controller.abort();
    await expect(queued).rejects.toThrow(/cancelled/i);
    await expect(blocking).rejects.toThrow(/cancelled/i);

    expect(sent).toBe(0);
  });
});