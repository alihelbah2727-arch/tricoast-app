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

// How many document reloads ONE recovery sequence may use, counted in the URL
// itself. The stored budget above is the second net, but it lives in
// sessionStorage and that is the weak point: the Sales page sat in an endless
// refresh loop because the budget read back empty on every load (a browser
// blocking or partitioning sessionStorage throws on access, which the readers
// above swallow as "no reloads yet"), so the cap never engaged and the same
// page reloaded forever. A counter carried in the URL cannot be lost that way:
// after MAX_RECOVERY_ATTEMPTS the page stops reloading and offers a manual
// retry instead. One reload is all a stale chunk after a deploy ever needs.
const ATTEMPT_PARAM = 'ra';
const MAX_RECOVERY_ATTEMPTS = 2;

/** Attempt number of the current recovery sequence, read from the URL. */
export function recoveryAttempts() {
  try {
    const raw = new URLSearchParams(window.location.search).get(ATTEMPT_PARAM);
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

// Beyond the dynamic-import phrasings, a STATIC import can fail the same way
// when the dev/preview server answers 500 for one module while it rebuilds
// (surfaced as "Module failed to load (500): /src/lib/whatever.js"). Those are
// just as transient, so they belong in the same self-healing path.
export const isChunkError = (msg) =>
  typeof msg === 'string' &&
  (msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module') ||
    msg.includes('Failed to load module script') ||
    msg.includes('Module failed to load'));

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
 * Ends the current recovery sequence after the app has been up and usable for a
 * while. The attempt counter and reload budget only exist to cap CONSECUTIVE
 * failures; leaving them in place meant a transient chunk failure earlier in the
 * session could leave `ra=2` in the address, so the next unrelated rebuild hit
 * the cap immediately and surfaced a raw "Failed to fetch dynamically imported
 * module" error with no self-healing left. A document that has survived this
 * long proves the app loads, so the sequence starts fresh for whatever is next.
 */
export function resetChunkRecovery() {
  clearChunkReloadHistory();
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(ATTEMPT_PARAM) && !url.searchParams.has('t')) return;
    url.searchParams.delete(ATTEMPT_PARAM);
    url.searchParams.delete('t');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  } catch {
    /* no URL access — the budget above was still cleared */
  }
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
 * A reload the user asked for. It starts a clean recovery sequence — budget
 * handed back, attempt counter removed — so the manual "Reload page" button
 * always gets a fresh try instead of landing straight back on the cap.
 */
export function reloadFresh() {
  clearChunkReloadHistory();
  const url = new URL(window.location.href);
  url.searchParams.delete('t');
  url.searchParams.delete(ATTEMPT_PARAM);
  window.location.href = url.pathname + url.search + url.hash;
}

/**
 * Reloads the page with a cache-busting query when a chunk failed to load.
 * Returns true when a reload was started, false when the reload budget is
 * exhausted so the caller can surface the error instead.
 */
export function reloadOnChunkError() {
  const attempts = recoveryAttempts();
  if (attempts >= MAX_RECOVERY_ATTEMPTS) return false;
  const recent = readRecentReloads();
  if (recent.length >= MAX_RELOADS) return false;
  const now = Date.now();
  writeRecentReloads([...recent, now]);
  // set() — never append — so the URL keeps exactly one attempt counter: a
  // second `ra` parameter would be ignored by the read above and the counter
  // would stop moving, which is the loop this guard exists to prevent.
  const url = new URL(window.location.href);
  url.searchParams.set('t', String(now));
  url.searchParams.set(ATTEMPT_PARAM, String(attempts + 1));
  window.location.href = url.pathname + url.search;
  return true;
}