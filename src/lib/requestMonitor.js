// Lightweight entity-traffic monitor.
//
// The platform rate limits entity reads per app and caller ("app entity
// traffic volume limit exceeded" / 429). When that happens a screen can look
// empty and there was no way to tell a throttle apart from a genuinely missing
// record. These counters make the traffic visible in the browser.
//
// No personal data is recorded: only the entity name and the operation, for
// example "Quote.filter", plus counts and timestamps. Read the live snapshot in
// the browser console with `__tricoastRequests()`; reset it with
// `__tricoastRequestsReset()`. Nothing here is sent anywhere.

const WINDOW_MS = 60_000;
const MAX_TARGETS = 40;
const MAX_RECENT_429 = 20;
const MAX_TIMESTAMPS = 600;

const state = {
  startedAt: Date.now(),
  requests: 0,
  completed: 0,
  failed: 0,
  rateLimited: 0,
  retries: 0,
  deduped: 0,
  queued: 0,
  cancelled: 0,
  identityChanges: 0,
  dropped: 0,
  inFlight: 0,
  peakInFlight: 0,
  recent429: [],
  byTarget: {},
};

let requestTimes = [];
let rateLimitTimes = [];
const listeners = new Set();

function bucket(target) {
  const key = target || 'unknown';
  if (!state.byTarget[key]) {
    if (Object.keys(state.byTarget).length >= MAX_TARGETS) return null;
    state.byTarget[key] = { requests: 0, failed: 0, rateLimited: 0, retries: 0, deduped: 0 };
  }
  return state.byTarget[key];
}

function trim(values) {
  const cutoff = Date.now() - WINDOW_MS;
  const kept = values.filter((t) => t >= cutoff);
  return kept.length > MAX_TIMESTAMPS ? kept.slice(kept.length - MAX_TIMESTAMPS) : kept;
}

function notify() {
  listeners.forEach((fn) => {
    try {
      fn(state);
    } catch {
      /* a listener must never break a request */
    }
  });
}

export function recordReadStarted(target) {
  state.requests += 1;
  requestTimes = trim([...requestTimes, Date.now()]);
  const b = bucket(target);
  if (b) b.requests += 1;
  notify();
}

export function recordReadSettled(target, { ok, rateLimited = false } = {}) {
  if (ok) {
    state.completed += 1;
  } else {
    state.failed += 1;
    const b = bucket(target);
    if (b) b.failed += 1;
  }
  if (rateLimited) {
    state.rateLimited += 1;
    rateLimitTimes = trim([...rateLimitTimes, Date.now()]);
    state.recent429 = [...state.recent429, { at: new Date().toISOString(), target: target || 'unknown' }]
      .slice(-MAX_RECENT_429);
    const b = bucket(target);
    if (b) b.rateLimited += 1;
  }
  notify();
}

export function recordRetryAttempt(target) {
  state.retries += 1;
  const b = bucket(target);
  if (b) b.retries += 1;
  notify();
}

export function recordDedupeHit(target) {
  state.deduped += 1;
  const b = bucket(target);
  if (b) b.deduped += 1;
  notify();
}

export function recordQueuedRead() {
  state.queued += 1;
  notify();
}

/** A read that was dropped before it was ever sent (obsolete, cancelled, queue timeout). */
export function recordReadCancelled(target) {
  state.cancelled += 1;
  const b = bucket(target);
  if (b) b.cancelled = (b.cancelled || 0) + 1;
  notify();
}

/** The signed-in identity changed: `dropped` queued reads were discarded un-sent. */
export function recordIdentityChange(dropped = 0) {
  state.identityChanges += 1;
  state.dropped += dropped;
  notify();
}

export function recordInFlight(value) {
  state.inFlight = value;
  if (value > state.peakInFlight) state.peakInFlight = value;
  notify();
}

export function subscribeToRequestStats(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getRequestStats() {
  const now = Date.now();
  const within = (t) => now - t <= WINDOW_MS;
  return {
    ...state,
    byTarget: Object.fromEntries(Object.entries(state.byTarget).map(([k, v]) => [k, { ...v }])),
    recent429: [...state.recent429],
    lastMinute: {
      requests: requestTimes.filter(within).length,
      rateLimited: rateLimitTimes.filter(within).length,
    },
  };
}

export function resetRequestStats() {
  state.startedAt = Date.now();
  state.requests = 0;
  state.completed = 0;
  state.failed = 0;
  state.rateLimited = 0;
  state.retries = 0;
  state.deduped = 0;
  state.queued = 0;
  state.cancelled = 0;
  state.identityChanges = 0;
  state.dropped = 0;
  state.inFlight = 0;
  state.peakInFlight = 0;
  state.recent429 = [];
  state.byTarget = {};
  requestTimes = [];
  rateLimitTimes = [];
  notify();
}

/** Exposes the snapshot on the browser console for on-site checks. */
export function installRequestMonitor() {
  const scope = typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : null;
  if (!scope) return;
  scope.__tricoastRequests = getRequestStats;
  scope.__tricoastRequestsReset = resetRequestStats;
}

// Installed on import so a screen can be checked in the browser console at any
// time, including on a page that has not issued an entity read yet.
installRequestMonitor();