/**
 * Self-healing reload for "Failed to fetch dynamically imported module".
 *
 * That error appears when the preview/dev server cannot serve a module the
 * browser asked for — usually a transient 500 while Vite is rebuilding, or a
 * stale module URL the browser kept from an older build. Reloading the current
 * page with a cache-busting query fetches a fresh module graph.
 *
 * Guard: a short cool-down between reloads (instead of a permanent one-shot
 * flag), so a failure that repeats on the reloaded page can still recover,
 * while a permanently broken module can never cause a reload loop.
 */
const KEY = 'vite_chunk_reloaded_at';
const COOLDOWN_MS = 8000;

export const isChunkError = (msg) =>
  typeof msg === 'string' &&
  (msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module'));

const readLastReload = () => {
  try {
    return Number(sessionStorage.getItem(KEY) || 0);
  } catch {
    return 0;
  }
};

const writeLastReload = (at) => {
  try {
    sessionStorage.setItem(KEY, String(at));
  } catch {
    /* storage blocked — the cool-down below still limits reloads per page load */
  }
};

let reloadedThisPage = false;

/**
 * Reloads the page with a cache-busting query when a chunk failed to load.
 * Returns true when a reload was started, false when it was suppressed by the
 * cool-down so the caller can surface the error instead.
 */
export function reloadOnChunkError() {
  if (reloadedThisPage) return false;
  const now = Date.now();
  if (now - readLastReload() < COOLDOWN_MS) return false;
  reloadedThisPage = true;
  writeLastReload(now);
  const sep = window.location.search ? '&' : '?';
  window.location.href =
    window.location.pathname + window.location.search + sep + 't=' + now;
  return true;
}