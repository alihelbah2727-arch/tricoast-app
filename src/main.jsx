import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'

async function clearStaleCache() {
  try {
    // Unregister any service workers
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map(reg => reg.unregister()));
    }
    // Clear all caches
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map(key => caches.delete(key)));
    }
  } catch (_) {}
}

// Force reload if Vite dep cache is stale (React null issue)
const CACHE_VERSION = '9';
const storedVersion = sessionStorage.getItem('vite_cache_version');
if (storedVersion !== CACHE_VERSION) {
  sessionStorage.setItem('vite_cache_version', CACHE_VERSION);
  // Only hard-reload once to avoid infinite loops
  if (!sessionStorage.getItem('vite_cache_reloaded')) {
    sessionStorage.setItem('vite_cache_reloaded', '1');
    window.location.reload(true);
  } else {
    sessionStorage.removeItem('vite_cache_reloaded');
  }
}

clearStaleCache().then(() => {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <App />
  );
});