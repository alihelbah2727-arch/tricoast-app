import React from 'react'
import ReactDOM from 'react-dom/client'
import App from '@/App.jsx'
import '@/index.css'

// Force reload if Vite dep cache is stale (React null issue)
const CACHE_VERSION = '11';
const storedVersion = sessionStorage.getItem('vite_cache_version');
if (storedVersion !== CACHE_VERSION) {
  sessionStorage.setItem('vite_cache_version', CACHE_VERSION);
  // Unregister service workers and clear caches immediately
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then(registrations => {
      registrations.forEach(reg => reg.unregister());
    });
  }
  if ('caches' in window) {
    caches.keys().then(keys => {
      keys.forEach(key => caches.delete(key));
    });
  }
  // Force hard reload with cache bust
  window.location.href = window.location.origin + window.location.pathname + '?v=' + Date.now();
} else {
  // Normal render
  ReactDOM.createRoot(document.getElementById('root')).render(
    <App />
  );
}