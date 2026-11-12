import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import { CACHE_VERSION } from '@/lib/cacheVersion.js'
import { isChunkError, reloadOnChunkError, resetChunkRecovery, isRecoveryReload } from '@/lib/chunkReload.js'
import '@/index.css'

function setupChunkErrorRecovery() {
  window.addEventListener('unhandledrejection', (e) => {
    const reason = e?.reason;
    const msg = reason?.message || reason?.stack || (typeof reason === 'string' ? reason : '');
    if (isChunkError(msg)) {
      e.preventDefault();
      reloadOnChunkError();
    }
  });
  window.addEventListener('error', (e) => {
    if (isChunkError(e?.message) || isChunkError(e?.error?.message)) {
      reloadOnChunkError();
    }
  }, true);
}

setupChunkErrorRecovery();

// Once the app has stayed up and usable, the recovery sequence is over: the
// reload budget is handed back and any left-over `t` / `ra` markers are stripped
// from the address, so the NEXT transient chunk failure (a preview rebuild) gets
// a full self-heal instead of hitting a cap spent earlier in the session.
// A load that was itself a recovery reload has to survive longer before it counts
// as healthy: the app shell can be up and idle while the page it opened (the
// quotes table, for example) still cannot fetch its code, and handing the budget
// back a few seconds into that load reset the cap on every attempt — which turned
// an unloadable page into an endless refresh loop.
const HEALTHY_AFTER_MS = isRecoveryReload() ? 15000 : 4000;
setTimeout(resetChunkRecovery, HEALTHY_AFTER_MS);

// Suppress the benign "ResizeObserver loop completed with undelivered
// notifications" warning. ResizeObserver fires multiple observations in a
// single frame (common with resizable panels / charts); the browser logs this
// as an error even though the layout settles fine on the next frame.
const RO_NOOP = function () {};
window.addEventListener('error', (e) => {
  const msg = e?.message || e?.error?.message || '';
  if (typeof msg === 'string' && msg.includes('ResizeObserver loop')) {
    e.stopImmediatePropagation();
    e.preventDefault();
    return RO_NOOP;
  }
}, true);
window.addEventListener('unhandledrejection', (e) => {
  const msg = e?.reason?.message || (typeof e?.reason === 'string' ? e.reason : '');
  if (typeof msg === 'string' && msg.includes('ResizeObserver loop')) {
    e.preventDefault();
  }
});

// Force a clean reload when the Vite dep-cache version changes to avoid
// stale-chunk "Cannot read properties of null (reading 'useEffect')" errors
// (browser holding mixed old/new optimized dependency chunks → duplicate React).
//
// The stored version is the ONLY thing that normally stops this reload from
// repeating, so a browser where the write does not stick (blocked or
// partitioned storage, which is common inside the preview frame) never stores it
// and re-renders the redirect on every single load: an endless refresh loop
// where no page ever appears. Two guards make that impossible:
//   1. `cv=<version>` travels in the URL, so a load that was already refreshed
//      for this version renders instead of reloading again, whatever storage
//      does.
//   2. Every storage access is best-effort; a failure means "no stored version",
//      never a broken app.
const CACHE_PARAM = 'cv';
const readStoredVersion = () => {
  try { return sessionStorage.getItem('vite_cache_version'); } catch { return null; }
};
const writeStoredVersion = (version) => {
  try {
    sessionStorage.setItem('vite_cache_version', version);
    // Read back: when a browser/iframe blocks storage the write silently does
    // nothing, and a reload could never be remembered — it would repeat forever
    // and the app would never appear.
    return sessionStorage.getItem('vite_cache_version') === version;
  } catch {
    return false;
  }
};
const storedVersion = readStoredVersion();
const alreadyRefreshedForVersion = new URLSearchParams(window.location.search).get(CACHE_PARAM) === CACHE_VERSION;

async function clearStaleBrowserCaches() {
  if ('serviceWorker' in navigator) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map(reg => reg.unregister()));
    } catch { /* best-effort */ }
  }
  if ('caches' in window) {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map(key => caches.delete(key)));
    } catch { /* best-effort */ }
  }
}

let mounted = false;
function renderApp() {
  if (mounted) return;
  mounted = true;
  ReactDOM.createRoot(document.getElementById('root')).render(
    <App />
  );
}

if (storedVersion !== CACHE_VERSION && !alreadyRefreshedForVersion && writeStoredVersion(CACHE_VERSION)) {
  // Start the app anyway if the cleanup + navigation below does not actually
  // take the page away (a hung service-worker / Cache API call, or a frame that
  // swallows the redirect): a blank page spinning forever is worse than a load
  // on the previous dep cache.
  setTimeout(renderApp, 1500);
  // Await cleanup so the next load starts from a clean slate.
  // Use a cache-busting URL (not reload()) to force the browser to
  // re-fetch the HTML document fresh, which references the current
  // Vite dep chunks with their up-to-date ?v= hashes. The params are SET, not
  // appended, so the address never grows a chain of stale values.
  clearStaleBrowserCaches().finally(() => {
    const url = new URL(window.location.href);
    url.searchParams.set(CACHE_PARAM, CACHE_VERSION);
    url.searchParams.set('t', String(Date.now()));
    window.location.href = url.pathname + url.search + url.hash;
  });
} else {
  // Either the version already matched, or this load IS the one refresh for
  // this version — record it (best-effort) and render instead of looping.
  writeStoredVersion(CACHE_VERSION);
  renderApp();
}