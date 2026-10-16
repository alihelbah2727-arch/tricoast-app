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
    this._flushTimer = null;
    this._flushDelayMs = 600;

    // Broad-invalidation throttle (for unmapped entities / safety net).
    this._broadThrottleMs = 1500;
    this._lastBroadAt = 0;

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
  _onEntityEvent(entityName /*, event */) {
    this._pendingEntities.add(entityName);
    if (this._flushTimer) return;
    this._flushTimer = setTimeout(() => this._flush(), this._flushDelayMs);
  }

  _flush() {
    this._flushTimer = null;
    const entities = Array.from(this._pendingEntities);
    this._pendingEntities.clear();

    const targeted = new Set();
    let hasUnmapped = false;

    entities.forEach((entityName) => {
      const keys = getKeysForEntity(entityName);
      if (keys && keys.length) {
        keys.forEach((prefix) => targeted.add(prefix));
      } else {
        hasUnmapped = true;
      }
    });

    // Targeted invalidation: refetch only active (mounted) queries whose key
    // starts with a mapped prefix.
    targeted.forEach((prefix) => {
      try {
        this.queryClient.invalidateQueries({
          queryKey: prefix,
          refetchType: 'active',
        });
      } catch { /* noop */ }
    });

    // Broad safety net for unmapped entities — throttled so a churny multi-user
    // session doesn't refetch every active query more than once per window.
    if (hasUnmapped) this._throttledBroadInvalidate();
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