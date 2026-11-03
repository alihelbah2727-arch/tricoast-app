import { lazy } from 'react';
import { isChunkError, reloadOnChunkError } from '@/lib/chunkReload';

// A module the preview/dev server cannot serve yet (Vite is still rebuilding
// after an edit) fails while the rebuild runs and then loads fine, so retry the
// import for a few seconds before falling back to a reload. A short retry window
// used to give up while a large page was still being rebuilt and turn a routine
// rebuild into a visible "Failed to fetch dynamically imported module" error.
// The preview server rebuilds the whole module graph after an edit, and the
// large pages here (QuotesDashboard, QuoteBuilder) can take far longer than ten
// seconds to be servable again — editing a 2,000+ line page rebuilds enough of
// the graph that QuotesDashboard stayed unfetchable well past the earlier
// window. Giving up inside that window surfaced a routine rebuild as a
// "Failed to fetch dynamically imported module" error, so the window is wide
// enough to outlast a slow rebuild: ~66 seconds of retries before a reload.
const RETRY_DELAYS_MS = [400, 1000, 2000, 4000, 6000, 9000, 12000, 15000, 18000];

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