import { getKeysForEntity, SUBSCRIBED_ENTITIES } from './entityKeyMap';

/**
 * RealtimeSyncManager
 * --------------------
 * Single instance that lives for the authenticated session. It:
 *   1. Subscribes to a curated set of high-churn Base44 entities.
 *   2. Coalesces change events into a short debounce window, then invalidates
 *      the React Query cache — targeted by entity when we have a key map,
 *      broad-but-throttled otherwise (always bounded to ACTIVE/mounted queries).
 *   3. Runs a visibility sweep: when the tab regains focus after being hidden
 *      for a while, it reconciles active queries so stale data from a dropped
 *      socket refreshes immediately.
 *   4. Runs a gentle polling fallback: while visible, periodically refetches
 *      only queries whose data is already stale (older than staleTime), so
 *      unmapped entities / dropped events still converge without storms.
 *
 * It never touches mutation logic, RLS, or business logic — it only tells
 * React Query which cached queries are no longer fresh.
 */
export class RealtimeSyncManager {
  constructor({ queryClient, base44 }) {
    this.queryClient = queryClient;
    this.base44 = base44;
    this.unsubscribers = [];
    this.lastEventAt = 0;
    this.healthy = false;
    this.started = false;

    // Per-flush coalescing state.
    this._pendingEntities = new Set();
    this._pendingQuoteScopes = new Map();
    this._flushTimer = null;
    this._flushDelayMs = 600;

    // Broad-invalidation throttle (for unmapped entities / safety net).
    this._broadThrottleMs = 1500;
    this._lastBroadAt = 0;

    // Per-prefix coalescing. A change event must not refetch every loaded page
    // over and over: a prefix is skipped when our own refresh already started
    // after the change arrived (so that refresh includes it), skipped when
    // nothing is mounted under it, and skipped again until this long after its
    // own last refresh — so a burst of events becomes a leading refetch plus at
    // most one trailing one, never one per event.
    // Nothing is ever dropped. A refresh that cannot run yet — because a fetch
    // that started BEFORE the change is still in flight, or because the window
    // is still open — is HELD in _owedPrefixes and replayed by _drainOwed as
    // soon as it can run, so a change that lands mid-fetch still reaches screen.
    this._coalesceMs = 8000;
    this._lastPrefixAt = new Map();

    // Per-minute refresh budget. A burst of edits (a quote's line items, an AFS
    // change order, a purchase order) streams change after change, and refetching
    // a screen for each of them is what pushes one person over the platform's
    // per-caller read ceiling — and a refused read leaves the screen empty. Past
    // this many refetches in a rolling minute a refresh is skipped instead; the
    // polling sweep still converges every stale screen within a minute.
    this._refreshBudgetPerMinute = 120;
    this._refreshTimes = [];
    this._owedPrefixes = new Map();
    this._owedTimer = null;
    this._owedDrainMs = 400;
    this._owedMaxDrains = 40; // ≈16s of holding, then the polling sweep takes over
    this.stats = { flushes: 0, invalidated: 0, coalesced: 0, deferred: 0, skippedFresh: 0, skippedIdle: 0, owedAbandoned: 0, budgetSkipped: 0 };

    // Visibility + polling.
    this._lastVisibleAt = Date.now();
    this._hiddenAt = null;
    this._pollTimer = null;
    this._pollIntervalMs = 60_000;
    this._reconcileThresholdMs = 30_000; // hidden longer than this → reconcile on return
  }

  start() {
    if (this.started) return;
    this.started = true;
    this._subscribeAll();
    this._setupVisibility();
    this._startPolling();
  }

  stop() {
    this.started = false;
    this._unsubscribeAll();
    if (this._flushTimer) { clearTimeout(this._flushTimer); this._flushTimer = null; }
    if (this._owedTimer) { clearTimeout(this._owedTimer); this._owedTimer = null; }
    if (this._pollTimer) { clearInterval(this._pollTimer); this._pollTimer = null; }
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
  }

  // ---------------------------------------------------------------- subscriptions
  _subscribeAll() {
    SUBSCRIBED_ENTITIES.forEach((entityName) => {
      this._subscribe(entityName);
    });
  }

  _subscribe(entityName) {
    const entity = this.base44.entities[entityName];
    if (!entity || typeof entity.subscribe !== 'function') return;
    try {
      const unsub = entity.subscribe((event) => {
        this.healthy = true;
        this.lastEventAt = Date.now();
        this._onEntityEvent(entityName, event);
      });
      if (typeof unsub === 'function') this.unsubscribers.push(unsub);
    } catch {
      // subscription not available for this entity — polling fallback covers it
    }
  }

  _unsubscribeAll() {
    this.unsubscribers.forEach((fn) => {
      try { fn(); } catch { /* noop */ }
    });
    this.unsubscribers = [];
  }

  // ---------------------------------------------------------------- event handling
  _onEntityEvent(entityName, event) {
    this._pendingEntities.add(entityName);
    const data = event?.data;
    const ids = entityName === 'Quote'
      ? [event?.id || data?.id, data?.parent_quote_id].filter(Boolean)
      : [data?.quote_id].filter(Boolean);
    const previous = this._pendingQuoteScopes.get(entityName);
    // Unknown record scope keeps the conservative fallback for this batch.
    if (!ids.length || previous === null) this._pendingQuoteScopes.set(entityName, null);
    else this._pendingQuoteScopes.set(entityName, new Set([...(previous || []), ...ids]));

    if (this._flushTimer) return;
    this._flushTimer = setTimeout(() => this._flush(), this._flushDelayMs);
  }

  _flush() {
    this._flushTimer = null;
    const entities = Array.from(this._pendingEntities);
    this._pendingEntities.clear();
    const quoteScopes = new Map(this._pendingQuoteScopes);
    this._pendingQuoteScopes.clear();
    // Every event in this batch happened at or before _lastEventAt; a query whose
    // data was fetched after that already includes the change.
    const eventAt = this._lastEventAt || Date.now();
    const now = Date.now();
    this.stats.flushes += 1;

    const targeted = new Set();
    let hasUnmapped = false;

    entities.forEach((entityName) => {
      const keys = getKeysForEntity(entityName);
      if (keys && keys.length) {
        const ids = quoteScopes.get(entityName);
        const detailPrefixes = new Set(['quote', 'serviceLines', 'materialLines', 'scopeLineItems',
          'attachments', 'quoteReport', 'quoteVersions', 'contractValueLock', 'childAddOnQuotes',
          'quoteComments', 'quote-activity', 'quoteEmailChain', 'inboundReplies']);
        keys.forEach((prefix) => {
          if (ids?.size && detailPrefixes.has(prefix[0]) && prefix.length === 1) {
            ids.forEach(id => targeted.add([...prefix, id]));
          } else targeted.add(prefix);
        });
      } else {
        hasUnmapped = true;
      }
    });

    // Targeted invalidation: refetch only active (mounted) queries whose key
    // starts with a mapped prefix, and only when that refresh is actually owed.
    targeted.forEach((prefix) => this._invalidatePrefix(prefix, eventAt, now));

    // Broad safety net for unmapped entities — throttled so a churny multi-user
    // session doesn't refetch every active query more than once per window.
    if (hasUnmapped) this._throttledBroadInvalidate();
  }

  /** Mounted queries under a prefix — the only ones with a screen to update. */
  _activeQueries(prefix) {
    let queries = [];
    try {
      queries = this.queryClient.getQueryCache().findAll({ queryKey: prefix });
    } catch {
      queries = [];
    }
    return queries.filter((q) => {
      try { return q.getObserversCount() > 0; } catch { return false; }
    });
  }

  /** Marks the prefix refreshed and asks React Query to refetch it. */
  _refresh(key, prefix, now, eventAt = now) {
    // Only a mounted query whose data predates the change needs the read.
    const owed = this._activeQueries(prefix)
      .filter((q) => (q.state?.dataUpdatedAt || 0) < eventAt);
    if (owed.length === 0) {
      this.stats.skippedFresh += 1;
      this._lastPrefixAt.set(key, now);
      return;
    }
    const cutoff = now - 60_000;
    while (this._refreshTimes.length && this._refreshTimes[0] < cutoff) this._refreshTimes.shift();
    if (this._refreshTimes.length >= this._refreshBudgetPerMinute) {
      this.stats.budgetSkipped += 1;
      return;
    }
    this._refreshTimes.push(now);
    this._lastPrefixAt.set(key, now);
    this.stats.invalidated += 1;
    try {
      this.queryClient.invalidateQueries({ queryKey: prefix, refetchType: 'active' });
    } catch { /* noop */ }
  }

  /**
   * Invalidates one mapped prefix only when a refetch is owed, and NEVER loses
   * the change:
   *   - skipped when our own refresh for it already started at or after the
   *     change arrived — that refresh was sent after the change, so it includes
   *     it,
   *   - skipped when nothing is mounted under it (no readers, nothing to show),
   *   - held (not dropped) when a fetch is already in flight: that fetch started
   *     before the change, so its answer cannot be trusted to include it,
   *   - held (not dropped) while inside `_coalesceMs` of its own last refresh,
   *   - replayed by _drainOwed as soon as the running fetch settles or the
   *     window closes.
   */
  _invalidatePrefix(prefix, eventAt, now) {
    const key = JSON.stringify(prefix);
    const last = this._lastPrefixAt.get(key) || 0;

    // A refresh we already sent after this change arrived covers it.
    if (last >= eventAt) {
      this.stats.skippedFresh += 1;
      return;
    }
    if (now - last < this._coalesceMs) {
      this.stats.coalesced += 1;
      this._oweRefresh(key, prefix, eventAt, last + this._coalesceMs - now);
      return;
    }

    const active = this._activeQueries(prefix);
    if (active.length === 0) {
      this.stats.skippedIdle += 1;
      return;
    }
    if (active.every((q) => q.state?.fetchStatus === 'fetching')) {
      this.stats.deferred += 1;
      this._oweRefresh(key, prefix, eventAt, this._owedDrainMs);
      return;
    }
    this._refresh(key, prefix, now, eventAt);
  }

  /** Holds one prefix's refresh until it can actually run. */
  _oweRefresh(key, prefix, eventAt, delayMs) {
    const existing = this._owedPrefixes.get(key);
    this._owedPrefixes.set(key, {
      prefix,
      eventAt: Math.max(Number(eventAt) || 0, existing?.eventAt || 0),
      drains: existing?.drains || 0,
    });
    if (this._owedTimer) return;
    const delay = Math.max(120, Math.min(Number(delayMs) || 0, this._coalesceMs));
    this._owedTimer = setTimeout(() => this._drainOwed(), delay);
  }

  /**
   * Replays every held refresh. Held entries are replayed unconditionally once
   * their prefix has a mounted reader and no fetch running: the fetch that was
   * in flight when the change arrived may predate it, so a timestamp is not
   * proof that the screen already shows it. A prefix still fetching is held
   * again, bounded by `_owedMaxDrains` — past that the polling sweep and the
   * visibility reconcile are the backstop rather than an unbounded timer.
   */
  _drainOwed() {
    this._owedTimer = null;
    if (this._owedPrefixes.size === 0) return;
    const owed = Array.from(this._owedPrefixes.entries());
    this._owedPrefixes.clear();
    const now = Date.now();

    owed.forEach(([key, entry]) => {
      const active = this._activeQueries(entry.prefix);
      if (active.length === 0) return; // nothing mounted — nothing to show
      if (active.every((q) => q.state?.fetchStatus === 'fetching')) {
        if (entry.drains + 1 <= this._owedMaxDrains) {
          this._owedPrefixes.set(key, { ...entry, drains: entry.drains + 1 });
        } else {
          this.stats.owedAbandoned += 1;
        }
        return;
      }
      this._refresh(key, entry.prefix, now, entry.eventAt);
    });

    if (this._owedPrefixes.size > 0 && !this._owedTimer) {
      this._owedTimer = setTimeout(() => this._drainOwed(), this._owedDrainMs);
    }
  }

  /** Coalescing counters — used by the tests and available for on-site checks. */
  getStats() {
    return { ...this.stats, trackedPrefixes: this._lastPrefixAt.size };
  }

  _throttledBroadInvalidate() {
    const now = Date.now();
    if (now - this._lastBroadAt < this._broadThrottleMs) return;
    this._lastBroadAt = now;
    try {
      this.queryClient.invalidateQueries({ refetchType: 'active' });
    } catch { /* noop */ }
  }

  // ---------------------------------------------------------------- visibility sweep
  _setupVisibility() {
    document.addEventListener('visibilitychange', this._onVisibilityChange);
  }

  _onVisibilityChange = () => {
    if (document.visibilityState === 'visible') {
      const hiddenFor = this._hiddenAt ? Date.now() - this._hiddenAt : 0;
      this._hiddenAt = null;
      if (hiddenFor >= this._reconcileThresholdMs) {
        // Tab was away long enough that live events may have been missed —
        // reconcile everything active immediately, then re-establish freshness.
        this._reconcile();
      }
    } else {
      this._hiddenAt = Date.now();
    }
  };

  _reconcile() {
    try {
      this.queryClient.invalidateQueries({ refetchType: 'active' });
    } catch { /* noop */ }
  }

  // ---------------------------------------------------------------- polling fallback
  _startPolling() {
    if (this._pollTimer) return;
    this._pollTimer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      // Only refetch active queries whose data is already stale. Because the
      // global staleTime is minutes, this is a gentle sweep that converges
      // unmapped entities and any events missed by a dropped socket, without
      // storming fresh data.
      try {
        this.queryClient.refetchQueries({ type: 'active', stale: true });
      } catch { /* noop */ }
    }, this._pollIntervalMs);
  }
}

let _instance = null;
export function getRealtimeSync({ queryClient, base44 }) {
  if (!_instance) {
    _instance = new RealtimeSyncManager({ queryClient, base44 });
  }
  return _instance;
}