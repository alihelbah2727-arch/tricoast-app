import { lazy } from 'react';
import { isChunkError, reloadOnChunkError } from '@/lib/chunkReload';

// Drop-in replacement for React.lazy that self-heals "Failed to fetch
// dynamically imported module" — the stale/transient-chunk error that appears
// after a Vite rebuild invalidates a lazy module the browser still holds. On
// failure we reload with a cache-bust so the fresh module graph loads, instead
// of letting React render a broken screen. The cool-down in chunkReload keeps
// a permanently broken module from looping.
export function lazyRetry(factory) {
  return lazy(() =>
    factory().catch((err) => {
      if (isChunkError(err?.message) && reloadOnChunkError()) {
        // Stay on the Suspense fallback while the cache-bust reload navigates,
        // instead of re-throwing and flashing a broken error boundary.
        return new Promise(() => {});
      }
      throw err;
    })
  );
}