import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'

// Force a clean reload when the Vite dep-cache version changes to avoid
// stale-chunk "Cannot read properties of null (reading 'useEffect')" errors
// (browser holding mixed old/new optimized dependency chunks → duplicate React).
const CACHE_VERSION = '13';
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
  clearStaleBrowserCaches().finally(() => {
    window.location.reload();
  });
} else {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <App />
  );
}