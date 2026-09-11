import { lazy } from 'react';

// Drop-in replacement for React.lazy that self-heals "Failed to fetch
// dynamically imported module" — the stale-chunk error that appears after a
// Vite rebuild invalidates a lazy chunk the browser still holds. On failure
// we reload once with a cache-bust so the fresh module graph loads, instead of
// letting React render a broken screen. Reuses the same one-shot guard as
// main.jsx / ChunkErrorBoundary so the three never loop.
const CHUNK_RELOAD_KEY = 'vite_chunk_reloaded';
const isChunkError = (msg) =>
  typeof msg === 'string' &&
  (msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module'));

export function lazyRetry(factory) {
  return lazy(() =>
    factory().catch((err) => {
      if (isChunkError(err?.message)) {
        if (!sessionStorage.getItem(CHUNK_RELOAD_KEY)) {
          sessionStorage.setItem(CHUNK_RELOAD_KEY, '1');
          const sep = window.location.search ? '&' : '?';
          window.location.href =
            window.location.pathname + window.location.search + sep + 't=' + Date.now();
          // Stay on the Suspense fallback while the cache-bust reload navigates,
          // instead of re-throwing and flashing a broken error boundary.
          return new Promise(() => {});
        }
      }
      throw err;
    })
  );
}