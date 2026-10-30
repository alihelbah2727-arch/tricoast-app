import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import { CACHE_VERSION } from '@/lib/cacheVersion.js'
import '@/index.css'

// Self-heal "Failed to fetch dynamically imported module" — happens when the
// Vite preview rebuilds and invalidates a lazy chunk the browser still holds a
// reference to. Reload once with a cache-bust so the fresh module graph loads.
const CHUNK_RELOAD_KEY = 'vite_chunk_reloaded';
(function setupChunkErrorRecovery() {
  const isChunkError = (msg) => typeof msg === 'string' && (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module')
  );
  const reloadOnce = () => {
    if (sessionStorage.getItem(CHUNK_RELOAD_KEY)) return; // already tried — don't loop
    sessionStorage.setItem(CHUNK_RELOAD_KEY, '1');
    const sep = window.location.search ? '&' : '?';
    window.location.href = window.location.pathname + window.location.search + sep + 't=' + Date.now();
  };
  window.addEventListener('unhandledrejection', (e) => {
    const reason = e?.reason;
    const msg = reason?.message || reason?.stack || (typeof reason === 'string' ? reason : '');
    if (isChunkError(msg)) {
      e.preventDefault();
      reloadOnce();
    }
  });
  window.addEventListener('error', (e) => {
    if (isChunkError(e?.message) || isChunkError(e?.error?.message)) {
      reloadOnce();
    }
  }, true);
})();

// Clear the one-shot reload guard once the app bootstrapped successfully.
setTimeout(() => { sessionStorage.removeItem(CHUNK_RELOAD_KEY); }, 4000);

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
const storedVersion = sessionStorage.getItem('vite_cache_version');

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

if (storedVersion !== CACHE_VERSION) {
  sessionStorage.setItem('vite_cache_version', CACHE_VERSION);
  // Await cleanup so the next load starts from a clean slate.
  // Use a cache-busting URL (not reload()) to force the browser to
  // re-fetch the HTML document fresh, which references the current
  // Vite dep chunks with their up-to-date ?v= hashes.
  clearStaleBrowserCaches().then(() => {
    const sep = window.location.search ? '&' : '?';
    window.location.href = window.location.pathname + window.location.search + sep + 't=' + Date.now();
  });
} else {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <App />
  );
}