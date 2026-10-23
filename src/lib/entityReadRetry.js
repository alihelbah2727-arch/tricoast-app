// Entity READ gateway.
//
// The platform rate limits entity reads per endpoint, app and caller ("app
// entity traffic volume limit exceeded" / 429). A read that gives up on that
// response leaves the screen rendering its empty state, which users see as "the
// data came up empty" the moment they open a screen — or worse, as zeroed
// totals.
//
// This module is the single place where every entity read in the app is
// shaped, so the whole app is protected at once:
//
//   1. CONCURRENCY CAP — at most `maxConcurrentReads` reads are in flight; the
//      rest wait their turn (bounded, see 5). Opening one screen that fires 12
//      reads can no longer dump 12 requests into one per-minute window.
//   2. IN-FLIGHT DEDUPE — two identical reads (same identity, entity, operation
//      and arguments) issued before the first answers share one request, so
//      rapid navigation, reopening a screen, or two components asking for the
//      same record do not double the traffic.
//   3. RETRY THAT RESPECTS THE LIMIT — a rate-limited read waits out the
//      window (honouring Retry-After when the platform sends it) and re-tries
//      with bounded exponential backoff and FULL JITTER, so parallel retries
//      cannot re-converge into a second storm. Writes are never retried:
//      repeating a write is not safe, so nothing is created, sent or charged
//      twice.
//   4. MONITORING — every read, 429, retry, dedupe, cancellation and dropped
//      queue is counted per entity.operation in requestMonitor.js, with no
//      personal data.
//   5. BOUNDED WAITING AND CANCELLATION — a queued read never waits forever
//      (`maxQueueWaitMs`), and a read that has become obsolete can be dropped
//      before it is ever sent: by its own AbortSignal, or because the signed-in
//      identity changed (logout, a different user, a role/permission switch).
//      A dropped read is never dispatched, so it can neither spend the budget
//      nor deliver another identity's data.
//   6. IDENTITY ISOLATION — the dedupe key carries the current identity, so one
//      user's in-flight read can never be handed to another user, and changing
//      identity clears whatever was queued or in flight.
//
// Returns are passed through untouched, so record counts and totals stay
// exactly what the server returned: nothing is truncated or padded here.
//
// ---------------------------------------------------------------------------
// SCOPE — what this gateway does and does NOT cover. Quote nothing more.
//
// COVERED: entity reads made through the app's own browser SDK client
//   (`base44.entities.*` in src/api/base44Client.js) — list, filter, get,
//   filter/list with an options object, count, aggregate, distinct. Every
//   frontend screen reads entities through that client, so the coverage is the
//   app's whole interactive read surface.
//
// NOT COVERED:
//   * Writes — deliberately never queued, deduped or retried.
//   * `base44.auth.*` and `base44.functions.invoke` — a backend function reads
//     entities with its own service-role client, counted against the app's
//     budget but not against this queue.
//   * Integrations (LLM, email) and platform features.
//   * Workflows, scheduled jobs and the backup driver — they run server-side
//     with their own cadence.
//   * Requests made by a different browser, tab or device.
//
// The concurrency cap is PER LOADED BROWSER PAGE, not app-wide: six tabs of one
// user each get their own cap, and so does every other user. It is a burst
// smoother for one client's interactive traffic — it is NOT an app-wide rate
// limiter, and it cannot be described as one. Only the per-endpoint budget the
// platform enforces is app-wide, and it is shared with every one of the surfaces
// above.
// ---------------------------------------------------------------------------

import {
  recordReadStarted,
  recordReadSettled,
  recordRetryAttempt,
  recordDedupeHit,
  recordQueuedRead,
  recordInFlight,
  recordReadCancelled,
  recordIdentityChange,
} from '@/lib/requestMonitor';

const RATE_LIMIT_PATTERN = /rate limit|limit exceeded|traffic volume|too many requests|\b429\b/i;

/** The identity a read belongs to before the app has told the gateway who is signed in. */
export const DEFAULT_READ_IDENTITY = 'default';

const QUEUE_WAIT_MESSAGE = 'Read waited too long in the queue and was dropped before it was sent.';
const CANCELLED_MESSAGE = 'Read cancelled before it was sent — the request was never made.';

export function isRateLimitReadError(err) {
  const status = err?.status ?? err?.statusCode ?? err?.response?.status;
  if (Number(status) === 429) return true;
  return RATE_LIMIT_PATTERN.test(String(err?.message ?? err ?? ''));
}

/** A read that was dropped before it was ever sent (obsolete, cancelled or timed out in the queue). */
export function isReadCancelledError(err) {
  return !!err?.cancelled;
}

function cancelledError(message) {
  const err = new Error(message);
  err.name = 'ReadCancelledError';
  err.cancelled = true;
  return err;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function parseRetryAfter(value) {
  if (value === null || value === undefined || value === '') return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(String(value));
  return Number.isNaN(date) ? null : Math.max(0, date - Date.now());
}

/** The platform's words for how long the read window stays closed. */
const RETRY_ADVISORY_PATTERN = /retry[\s-]*after[^0-9]{0,12}(\d+(?:\.\d+)?)\s*(?:s\b|sec|second)/i;

/** Case-insensitive header read: plain objects and AxiosHeaders both work. */
function readHeader(headers, name) {
  if (!headers) return null;
  try {
    if (typeof headers.get === 'function') {
      const viaGet = headers.get(name);
      if (viaGet !== null && viaGet !== undefined && viaGet !== '') return viaGet;
    }
  } catch {
    // fall through to the plain-object lookup
  }
  const wanted = name.toLowerCase();
  const key = Object.keys(headers).find((k) => k.toLowerCase() === wanted);
  return key ? headers[key] : null;
}

/**
 * Every string carrier an error may hold the advisory text in.
 *
 * The SDK does not hand the gateway an axios error: it wraps it in a
 * `Base44Error` whose `message` is only "Request failed with status code 429".
 * The platform's own words live on `data.error` (verified against the running
 * app), so the wait has to be read from there — reading `message` alone silently
 * dropped it and the retry re-entered a window that was still closed.
 */
function advisoryTexts(err) {
  const texts = [];
  const add = (value) => { if (typeof value === 'string' && value) texts.push(value); };
  add(err?.message);
  add(err?.details);
  const carriers = [err?.data, err?.body, err?.error, err?.response?.data, err?.responseText];
  carriers.forEach((carrier) => {
    if (!carrier) return;
    if (typeof carrier === 'string') { add(carrier); return; }
    add(carrier.error);
    add(carrier.message);
    add(carrier.details);
    try { add(JSON.stringify(carrier)); } catch { /* not serializable — skip */ }
  });
  return texts;
}

/**
 * The provider's Retry-After, when it sends one (seconds, an HTTP date, or words
 * in the body). Returns null when nothing advertises a wait.
 */
export function retryAfterMs(err) {
  if (!err) return null;

  const direct = parseRetryAfter(err.retryAfter ?? err.retry_after);
  if (direct !== null) return direct;

  const fromHeader = parseRetryAfter(readHeader(err.response?.headers || err.headers, 'retry-after'));
  if (fromHeader !== null) return fromHeader;

  for (const text of advisoryTexts(err)) {
    const match = RETRY_ADVISORY_PATTERN.exec(text);
    if (match) return Math.max(0, Number(match[1]) * 1000);
  }

  // The SDK keeps the transport error it wrapped, and the response's real
  // Retry-After header lives on that one.
  const original = err.originalError;
  if (original) {
    const fromOriginal = parseRetryAfter(original.retryAfter ?? original.retry_after)
      ?? parseRetryAfter(readHeader(original.response?.headers || original.headers, 'retry-after'))
      ?? advisoryTexts(original).map((t) => RETRY_ADVISORY_PATTERN.exec(t)).filter(Boolean)
        .map((m) => Math.max(0, Number(m[1]) * 1000))[0];
    if (fromOriginal !== null && fromOriginal !== undefined) return fromOriginal;
  }

  return null;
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
 * @param {{attempts?: number, baseDelayMs?: number, maxDelayMs?: number, target?: string, signal?: AbortSignal}} [options]
 *        attempts = total tries (first try + retries), default 3 (~2s, ~4s apart)
 * @returns the read's result, or throws the last error
 *
 * Any error that is NOT a rate-limit response is thrown straight away, so
 * genuine failures still surface instead of being retried silently. A cancelled
 * signal stops the retries instead of waiting them out.
 */
export async function withRateLimitRetry(read, { attempts = 3, baseDelayMs = 2000, maxDelayMs = 8000, target, signal, maxElapsedMs = 120000 } = {}) {
  let lastError;
  const retryDeadline = Date.now() + maxElapsedMs;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await read();
    } catch (err) {
      lastError = err;
      if (attempt === attempts - 1 || !isRateLimitReadError(err)) throw err;
      const delay = backoffDelayMs(attempt, { baseDelayMs, maxDelayMs }, err);
      if (Date.now() + delay > retryDeadline) throw err;
      recordRetryAttempt(target);
      await sleep(delay);
      if (signal?.aborted) throw cancelledError(CANCELLED_MESSAGE);
    }
  }
  throw lastError;
}

// --- Concurrency cap, queue bounds and identity ----------------------------

let gatewayIdentity = DEFAULT_READ_IDENTITY;
let maxConcurrentReads = 6;
let maxQueueWaitMs = 120_000;
let readCooldownUntil = 0;
let nextRecoveryDispatchAt = 0;
let activeReads = 0;
/** Entries are SlotWaiter objects (see acquireReadSlot) so a waiting read can be dropped. */
const waitingReads = [];
const inFlightReads = new Map();

/**
 * Test/dev hook for the concurrency cap and queue bound.
 * `reset: true` returns the gateway to its starting state (including identity),
 * which is what a test needs between cases.
 */
export function configureReadGateway({ maxConcurrent, maxQueueWaitMs: wait, reset = false } = {}) {
  if (Number.isFinite(maxConcurrent) && maxConcurrent > 0) maxConcurrentReads = maxConcurrent;
  if (Number.isFinite(wait) && wait >= 0) maxQueueWaitMs = wait;
  if (reset) {
    readCooldownUntil = 0;
    nextRecoveryDispatchAt = 0;
    gatewayIdentity = DEFAULT_READ_IDENTITY;
    activeReads = 0;
    waitingReads.splice(0, waitingReads.length).forEach((w) => w.drop(CANCELLED_MESSAGE));
    inFlightReads.clear();
    recordInFlight(0);
  }
}

export function getReadGatewayState() {
  return {
    identity: gatewayIdentity,
    maxConcurrentReads,
    maxQueueWaitMs,
    active: activeReads,
    waiting: waitingReads.length,
    inFlightKeys: inFlightReads.size,
  };
}

/**
 * Tells the gateway who is signed in. Called on sign-in, on a role/permission
 * switch and on logout (`null`).
 *
 * When the identity actually changes, everything still waiting is dropped
 * un-sent and the in-flight dedupe map is cleared: a queued read belongs to the
 * identity that asked for it, so it must never be reused — or its data handed
 * over — after the user, their role or their session changed. Reads already in
 * flight cannot be recalled (the request is out), which is why the app also
 * clears its own query cache on identity change.
 *
 * @returns true when the identity changed
 */
export function setReadGatewayIdentity(identity) {
  const next = identity || DEFAULT_READ_IDENTITY;
  if (next === gatewayIdentity) return false;
  gatewayIdentity = next;
  readCooldownUntil = 0;
  nextRecoveryDispatchAt = 0;
  const dropped = waitingReads.splice(0, waitingReads.length);
  dropped.forEach((w) => w.drop(CANCELLED_MESSAGE));
  inFlightReads.clear();
  recordIdentityChange(dropped.length);
  return true;
}

/** A queued read: waits for a slot, and can be dropped before it is ever sent. */
class SlotWaiter {
  constructor(signal, onDrop) {
    this.dropped = false;
    this.granted = false;
    this.onDrop = onDrop;
    this.signal = signal || null;
    this.timer = null;
    this.abortHandler = null;
    this.promise = new Promise((resolve, reject) => {
      this.resolve = resolve;
      this.reject = reject;
    });
  }

  arm(maxWaitMs) {
    if (maxWaitMs > 0) this.timer = setTimeout(() => this.drop(QUEUE_WAIT_MESSAGE), maxWaitMs);
    if (this.signal) {
      if (this.signal.aborted) {
        this.drop(CANCELLED_MESSAGE);
        return;
      }
      this.abortHandler = () => this.drop(CANCELLED_MESSAGE);
      this.signal.addEventListener('abort', this.abortHandler);
    }
  }

  /** Grants the slot (the caller now counts as an active read). */
  grant() {
    if (this.dropped) return false;
    this.granted = true;
    this.clear();
    this.resolve();
    return true;
  }

  /**
   * Takes this read out of the queue. A read that was already granted a slot
   * hands the slot back through `onDrop`, so the cap still counts running reads.
   */
  drop(message) {
    if (this.dropped) return;
    this.dropped = true;
    this.clear();
    const index = waitingReads.indexOf(this);
    if (index >= 0) waitingReads.splice(index, 1);
    if (this.granted && this.onDrop) this.onDrop();
    this.reject(cancelledError(message));
  }

  clear() {
    if (this.timer) clearTimeout(this.timer);
    if (this.abortHandler && this.signal) this.signal.removeEventListener('abort', this.abortHandler);
  }
}

function acquireReadSlot({ signal, maxWaitMs, priority = 0 }) {
  if (activeReads < maxConcurrentReads) {
    activeReads += 1;
    recordInFlight(activeReads);
    return Promise.resolve(null);
  }
  const waiter = new SlotWaiter(signal, releaseReadSlot);
  waiter.arm(maxWaitMs);
  if (waiter.dropped) return waiter.promise; // already cancelled / timed out on arrival
  waiter.priority = priority;
  waitingReads.push(waiter);
  waitingReads.sort((a, b) => (b.priority || 0) - (a.priority || 0));
  return waiter.promise;
}

function releaseReadSlot() {
  while (waitingReads.length > 0) {
    const next = waitingReads.shift();
    // Hand the slot straight over — the cap counts running reads, not passes.
    if (next && next.grant()) return;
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
 *          attempts?: number, baseDelayMs?: number, maxDelayMs?: number,
 *          signal?: AbortSignal, maxWaitMs?: number}} params
 * @returns the read's result, or throws — including a cancelled/timed-out read
 *          that was never sent.
 */
export async function runEntityRead({
  entity,
  operation,
  key = null,
  read,
  attempts = 4,
  baseDelayMs = 2000,
  maxDelayMs = 8000,
  signal = null,
  maxWaitMs,
}) {
  const target = `${entity}.${operation}`;
  const identityAtStart = gatewayIdentity;
  const deadline = Date.now() + 120_000;
  // Identity is part of the key: one user's in-flight read is never handed to
  // another user or to the same user in a different role.
  const dedupeKey = key ? `${gatewayIdentity}::${target}::${key}` : null;

  if (signal?.aborted) {
    recordReadCancelled(target);
    throw cancelledError(CANCELLED_MESSAGE);
  }

  if (dedupeKey && inFlightReads.has(dedupeKey)) {
    recordDedupeHit(target);
    return inFlightReads.get(dedupeKey);
  }
  if (waitingReads.length > 0 || activeReads >= maxConcurrentReads) recordQueuedRead(target);

  const task = (async () => {
    try {
      await acquireReadSlot({ signal, maxWaitMs: maxWaitMs ?? maxQueueWaitMs, priority: entity === 'Quote' && operation === 'get' ? 1 : 0 });
    } catch (err) {
      recordReadCancelled(target);
      throw err;
    }
    if (signal?.aborted) {
      recordReadCancelled(target);
      releaseReadSlot();
      throw cancelledError(CANCELLED_MESSAGE);
    }
    recordReadStarted(target);
    try {
      const coordinatedRead = async () => {
        // One 429 closes dispatch for every entity in this browser, including
        // reads which were queued before the first refusal. Stagger recovery.
        while (readCooldownUntil > Date.now()) {
          if (readCooldownUntil > deadline) throw new Error('Read recovery window exceeded; please retry shortly.');
          await sleep(readCooldownUntil - Date.now());
        }
        if (readCooldownUntil) {
          const dispatchAt = Math.max(Date.now(), nextRecoveryDispatchAt);
          nextRecoveryDispatchAt = dispatchAt + 150 + Math.round(Math.random() * 150);
          await sleep(Math.max(0, dispatchAt - Date.now()));
          // A different request may have extended the cooldown while we waited.
          if (readCooldownUntil > Date.now()) return coordinatedRead();
        }
        if (signal?.aborted || gatewayIdentity !== identityAtStart) throw cancelledError(CANCELLED_MESSAGE);
        if (Date.now() > deadline) throw new Error('Read recovery window exceeded; please retry shortly.');
        try {
          const result = await read();
          if (gatewayIdentity !== identityAtStart) throw cancelledError(CANCELLED_MESSAGE);
          return result;
        } catch (err) {
          if (isRateLimitReadError(err)) {
            const wait = backoffDelayMs(0, { baseDelayMs, maxDelayMs }, err);
            readCooldownUntil = Math.max(readCooldownUntil, Date.now() + wait);
            if (readCooldownUntil > deadline) throw err;
          }
          throw err;
        }
      };
      const result = await withRateLimitRetry(coordinatedRead, { attempts, baseDelayMs, maxDelayMs, target, signal, maxElapsedMs: Math.max(0, deadline - Date.now()) });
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