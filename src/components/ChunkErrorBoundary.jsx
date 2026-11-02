import React from 'react';
import { isChunkError, reloadOnChunkError, reloadFresh } from '@/lib/chunkReload';

// Catches "Failed to fetch dynamically imported module" errors thrown when a
// lazy() component's chunk could not be fetched (stale chunk, or the dev server
// briefly unable to serve it). Reloads with a cache-bust so the fresh module
// graph loads. When the reload budget in chunkReload is spent, a manual retry
// is offered instead — without it React would keep remounting the failing
// module and flashing the error.
export default class ChunkErrorBoundary extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError(error) {
    return { failed: isChunkError(error?.message) };
  }

  componentDidCatch(error) {
    if (!isChunkError(error?.message)) return;
    if (!reloadOnChunkError()) this.setState({ failed: true });
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-6 text-center">
          <p className="text-sm text-muted-foreground">
            This page could not finish loading. Reload to try again.
          </p>
          <button
            type="button"
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
            onClick={() => reloadFresh()}
          >
            Reload page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}