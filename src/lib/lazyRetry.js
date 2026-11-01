import { lazy } from 'react';
import { isChunkError, reloadOnChunkError } from '@/lib/chunkReload';

// A module the preview/dev server cannot serve yet (Vite is still rebuilding
// after an edit) fails for a second or two and then loads fine, so retry the
// import a couple of times before falling back to a reload.
const RETRY_DELAYS_MS = [400, 1200];

const importWithRetry = async (factory) => {
  let lastError;
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    try {
      return await factory();
    } catch (err) {
      lastError = err;
      if (!isChunkError(err?.message) || attempt === RETRY_DELAYS_MS.length) break;
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
    }
  }
  throw lastError;
};

// Drop-in replacement for React.lazy that self-heals "Failed to fetch
// dynamically imported module" — the stale/transient-chunk error that appears
// after a Vite rebuild invalidates a lazy module the browser still holds. On
// failure we retry, then reload with a cache-bust so the fresh module graph
// loads, instead of letting React render a broken screen. The cool-down in
// chunkReload keeps a permanently broken module from looping.
export function lazyRetry(factory) {
  return lazy(() =>
    importWithRetry(factory).catch((err) => {
      if (isChunkError(err?.message) && reloadOnChunkError()) {
        // Stay on the Suspense fallback while the cache-bust reload navigates,
        // instead of re-throwing and flashing a broken error boundary.
        return new Promise(() => {});
      }
      throw err;
    })
  );
}