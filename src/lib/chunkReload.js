/**
 * Self-healing reload for "Failed to fetch dynamically imported module".
 *
 * That error appears when the preview/dev server cannot serve a module the
 * browser asked for — usually a transient 500 while Vite is rebuilding, or a
 * stale module URL the browser kept from an older build. A browser also caches
 * the failure inside the current document, so re-calling the same dynamic
 * import rejects immediately without refetching: only a fresh page load (with
 * a cache-busting query) can recover.
 *
 * Guard: a small budget of reloads inside a rolling window, instead of an
 * 8-second cool-down. A cool-down blocked exactly the case that matters — the
 * reloaded page failing again straight away because the server was still
 * rebuilding — while the budget still stops a permanently broken module from
 * looping forever.
 */
const KEY = 'vite_chunk_reloads';
// A deploy that replaces the built assets (rsync, CDN swap) can leave a browser
// asking for chunk files that no longer exist for as long as the swap takes, so
// the budget is generous — wide enough to survive a slow deploy, still finite so
// a permanently broken module cannot reload in a loop forever.
const WINDOW_MS = 5 * 60 * 1000;
const MAX_RELOADS = 10;

export const isChunkError = (msg) =>
  typeof msg === 'string' &&
  (msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module'));

const readRecentReloads = () => {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed.filter((t) => typeof t === 'number' && now - t < WINDOW_MS);
  } catch {
    return [];
  }
};

const writeRecentReloads = (list) => {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage blocked — the budget below still limits reloads per page load */
  }
};

/**
 * Forgets the reload history once the app has loaded and stayed up. The budget
 * only needs to cap CONSECUTIVE failures: a long rebuild can legitimately need
 * several reloads in a row, and without this a browser that recovered kept the
 * spent budget and surfaced the next transient failure as a hard error.
 */
export function clearChunkReloadHistory() {
  writeRecentReloads([]);
}

/**
 * True when THIS document was opened by a recovery reload (reloadOnChunkError
 * appends `t=`). Such a load proves nothing about the page being healthy, so the
 * reload budget must not be handed back on it — see src/main.jsx.
 */
export const isRecoveryReload = () => {
  try {
    return new URLSearchParams(window.location.search).has('t');
  } catch {
    return false;
  }
};

/**
 * Reloads the page with a cache-busting query when a chunk failed to load.
 * Returns true when a reload was started, false when the reload budget is
 * exhausted so the caller can surface the error instead.
 */
export function reloadOnChunkError() {
  const recent = readRecentReloads();
  if (recent.length >= MAX_RELOADS) return false;
  const now = Date.now();
  writeRecentReloads([...recent, now]);
  const sep = window.location.search ? '&' : '?';
  window.location.href =
    window.location.pathname + window.location.search + sep + 't=' + now;
  return true;
}