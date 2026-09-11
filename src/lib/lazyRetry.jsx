import { lazy } from 'react';

// Vite lazy chunks can fail to fetch after an HMR rebuild / stale dep cache with
// "Failed to fetch dynamically imported module". The page is unreachable until a
// full reload fetches a fresh chunk. This wrapper detects that specific failure
// and triggers one automatic reload (guarded by a session flag so it can't loop).
const RELOAD_KEY = 'tc:chunk-reloaded';

export function lazyRetry(importFn) {
  return lazy(() =>
    importFn()
      .then((mod) => {
        sessionStorage.removeItem(RELOAD_KEY);
        return mod;
      })
      .catch((err) => {
        const isChunkError =
          err?.message?.includes('Failed to fetch dynamically imported module') ||
          err?.message?.includes('Importing a module script failed');
        if (isChunkError && !sessionStorage.getItem(RELOAD_KEY)) {
          sessionStorage.setItem(RELOAD_KEY, '1');
          window.location.reload();
          // Suspend while the reload happens.
          return new Promise(() => {});
        }
        throw err;
      })
  );
}