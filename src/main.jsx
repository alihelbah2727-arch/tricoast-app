import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import { CACHE_VERSION } from '@/lib/cacheVersion.js'
import { isChunkError, reloadOnChunkError, clearChunkReloadHistory, isRecoveryReload } from '@/lib/chunkReload.js'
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

// The reload budget is handed back only on a load the user started themselves.
// A load that was itself a recovery reload proves nothing: the app shell can be
// up and idle while the page it opened (the quotes table, for example) still
// cannot fetch its code, so handing the budget back a few seconds into that load
// reset the cap on every attempt and turned an unloadable page into an endless
// refresh loop. Keeping the budget across the whole recovery sequence bounds it:
// the page either loads on a fresh document, or the cap is spent and it says so.
if (!isRecoveryReload()) setTimeout(clearChunkReloadHistory, 4000);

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
  try { sessionStorage.setItem('vite_cache_version', version); } catch { /* storage unavailable */ }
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

if (storedVersion !== CACHE_VERSION && !alreadyRefreshedForVersion) {
  writeStoredVersion(CACHE_VERSION);
  // Await cleanup so the next load starts from a clean slate.
  // Use a cache-busting URL (not reload()) to force the browser to
  // re-fetch the HTML document fresh, which references the current
  // Vite dep chunks with their up-to-date ?v= hashes. The params are SET, not
  // appended, so the address never grows a chain of stale values.
  clearStaleBrowserCaches().then(() => {
    const url = new URL(window.location.href);
    url.searchParams.set(CACHE_PARAM, CACHE_VERSION);
    url.searchParams.set('t', String(Date.now()));
    window.location.href = url.pathname + url.search + url.hash;
  });
} else {
  // Either the version already matched, or this load IS the one refresh for
  // this version — record it (best-effort) and render instead of looping.
  writeStoredVersion(CACHE_VERSION);
  ReactDOM.createRoot(document.getElementById('root')).render(
    <App />
  );
}