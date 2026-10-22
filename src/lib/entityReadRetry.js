// Entity READ gateway.
//
// The platform rate limits entity reads per app and caller ("app entity
// traffic volume limit exceeded" / 429). A read that gives up on that response
// leaves the screen rendering its empty state, which users see as "the data
// came up empty" the moment they open a screen — or worse, as zeroed totals.
//
// This module is the single place where every entity read in the app is
// shaped, so the whole app is protected at once:
//
//   1. CONCURRENCY CAP — at most `maxConcurrentReads` reads are in flight; the
//      rest wait their turn. Opening one screen that fires 12 reads, or several
//      people working at once, can no longer dump 20 requests into one
//      per-minute window.
//   2. IN-FLIGHT DEDUPE — two identical reads (same entity, operation and
//      arguments) issued before the first answers share one request. Rapid
//      navigation, reopening a screen, or two components asking for the same
//      record no longer double the traffic.
//   3. RETRY THAT RESPECTS THE LIMIT — a rate-limited read waits out the
//      window (honouring Retry-After when the platform sends it) and re-tries
//      with bounded exponential backoff and FULL JITTER, so parallel retries
//      cannot re-converge into a second storm. Writes are never retried:
//      repeating a write is not safe, so nothing is created, sent or charged
//      twice.
//   4. MONITORING — every read, 429, retry and dedupe is counted per
//      entity.operation in requestMonitor.js, with no personal data.
//
// Returns are passed through untouched, so record counts and totals stay
// exactly what the server returned: nothing is truncated or padded here.

import {
  recordReadStarted,
  recordReadSettled,
  recordRetryAttempt,
  recordDedupeHit,
  recordQueuedRead,
  recordInFlight,
} from '@/lib/requestMonitor';

const RATE_LIMIT_PATTERN = /rate limit|limit exceeded|traffic volume|too many requests|\b429\b/i;

export function isRateLimitReadError(err) {
  const status = err?.status ?? err?.statusCode ?? err?.response?.status;
  if (Number(status) === 429) return true;
  return RATE_LIMIT_PATTERN.test(String(err?.message ?? err ?? ''));
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function parseRetryAfter(value) {
  if (value === null || value === undefined || value === '') return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(String(value));
  return Number.isNaN(date) ? null : Math.max(0, date - Date.now());
}

/**
 * The provider's Retry-After, when it sends one (seconds or an HTTP date).
 * Returns null when absent or unparseable.
 */
export function retryAfterMs(err) {
  const direct = parseRetryAfter(err?.retryAfter ?? err?.retry_after);
  if (direct !== null) return direct;
  const headers = err?.response?.headers || err?.headers;
  if (!headers) return null;
  const header = typeof headers.get === 'function' ? headers.get('retry-after') : headers['retry-after'];
  return parseRetryAfter(header);
}

/**
 * Bounded exponential backoff with full jitter, never shorter than the wait the
 * platform asked for. Jitter matters: without it, every read that hit the same
 * limit retries at the same instant and the retry becomes the next storm.
 */
export function backoffDelayMs(attempt, { baseDelayMs = 2000, maxDelayMs = 8000 } = {}, err) {
  const ceiling = Math.min(baseDelayMs * 2 ** attempt, maxDelayMs);
  const jittered = Math.round(ceiling / 2 + Math.random() * (ceiling / 2));
  const requested = retryAfterMs(err) ?? 0;
  return Math.max(jittered, requested, 250);
}

/**
 * Runs `read()` and retries it while it fails with a rate-limit response.
 *
 * @param {() => Promise<any>} read - the entity read to run
 * @param {{attempts?: number, baseDelayMs?: number, maxDelayMs?: number, target?: string}} [options]
 *        attempts = total tries (first try + retries), default 3 (~2s, ~4s apart)
 * @returns the read's result, or throws the last error
 *
 * Any error that is NOT a rate-limit response is thrown straight away, so
 * genuine failures still surface instead of being retried silently.
 */
export async function withRateLimitRetry(read, { attempts = 3, baseDelayMs = 2000, maxDelayMs = 8000, target } = {}) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await read();
    } catch (err) {
      lastError = err;
      if (attempt === attempts - 1 || !isRateLimitReadError(err)) throw err;
      recordRetryAttempt(target);
      await sleep(backoffDelayMs(attempt, { baseDelayMs, maxDelayMs }, err));
    }
  }
  throw lastError;
}

// --- Concurrency cap -------------------------------------------------------

let maxConcurrentReads = 6;
let activeReads = 0;
const waitingReads = [];
const inFlightReads = new Map();

/** Test/dev hook for the concurrency cap. */
export function configureReadGateway({ maxConcurrent, reset = false } = {}) {
  if (Number.isFinite(maxConcurrent) && maxConcurrent > 0) maxConcurrentReads = maxConcurrent;
  if (reset) {
    activeReads = 0;
    waitingReads.length = 0;
    inFlightReads.clear();
    recordInFlight(0);
  }
}

export function getReadGatewayState() {
  return { maxConcurrentReads, active: activeReads, waiting: waitingReads.length, inFlightKeys: inFlightReads.size };
}

function acquireReadSlot() {
  if (activeReads < maxConcurrentReads) {
    activeReads += 1;
    recordInFlight(activeReads);
    return Promise.resolve();
  }
  return new Promise((resolve) => waitingReads.push(resolve));
}

function releaseReadSlot() {
  const next = waitingReads.shift();
  if (next) {
    // Hand the slot straight over — the cap counts running reads, not passes.
    next();
    return;
  }
  activeReads = Math.max(0, activeReads - 1);
  recordInFlight(activeReads);
}

// --- Stable key for dedupe -------------------------------------------------

function serialize(value, depth = 0) {
  if (value === null) return 'null';
  const type = typeof value;
  if (type === 'undefined') return 'undefined';
  if (type === 'string') return JSON.stringify(value);
  if (type === 'number' || type === 'boolean' || type === 'bigint') return String(value);
  if (type === 'function' || type === 'symbol') throw new Error('not-serializable');
  if (type !== 'object') return String(value);
  if (depth > 6) throw new Error('too-deep');
  if (Array.isArray(value)) return `[${value.map((v) => serialize(v, depth + 1)).join(',')}]`;
  return `{${Object.keys(value)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${serialize(value[k], depth + 1)}`)
    .join(',')}}`;
}

/**
 * A stable string for a read's arguments (keys sorted, so the same filter in a
 * different order produces the same key). Returns null when the arguments
 * cannot be compared safely — the read then simply is not deduped.
 */
export function stableArgsKey(args) {
  try {
    return (args || []).map((a) => serialize(a)).join('|');
  } catch {
    return null;
  }
}

// --- Gateway ---------------------------------------------------------------

/**
 * Runs one entity read through the queue, dedupe and retry logic.
 *
 * @param {{entity: string, operation: string, key?: string|null, read: () => Promise<any>,
 *          attempts?: number, baseDelayMs?: number, maxDelayMs?: number}} params
 */
export async function runEntityRead({
  entity,
  operation,
  key = null,
  read,
  attempts = 3,
  baseDelayMs = 2000,
  maxDelayMs = 8000,
}) {
  const target = `${entity}.${operation}`;
  const dedupeKey = key ? `${target}::${key}` : null;

  if (dedupeKey && inFlightReads.has(dedupeKey)) {
    recordDedupeHit(target);
    return inFlightReads.get(dedupeKey);
  }
  if (waitingReads.length > 0 || activeReads >= maxConcurrentReads) recordQueuedRead(target);

  const task = (async () => {
    await acquireReadSlot();
    recordReadStarted(target);
    try {
      const result = await withRateLimitRetry(read, { attempts, baseDelayMs, maxDelayMs, target });
      recordReadSettled(target, { ok: true });
      return result;
    } catch (err) {
      recordReadSettled(target, { ok: false, rateLimited: isRateLimitReadError(err) });
      throw err;
    } finally {
      releaseReadSlot();
    }
  })();

  if (dedupeKey) {
    inFlightReads.set(dedupeKey, task);
    const clear = () => {
      if (inFlightReads.get(dedupeKey) === task) inFlightReads.delete(dedupeKey);
    };
    task.then(clear, clear);
  }

  return task;
}