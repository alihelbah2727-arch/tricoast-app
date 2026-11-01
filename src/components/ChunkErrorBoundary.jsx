import React from 'react';
import { isChunkError, reloadOnChunkError } from '@/lib/chunkReload';

// Catches "Failed to fetch dynamically imported module" errors thrown when a
// lazy() component's chunk could not be fetched (stale chunk, or the dev server
// briefly unable to serve it). Reloads with a cache-bust so the fresh module
// graph loads. The cool-down in chunkReload keeps this from looping.
export default class ChunkErrorBoundary extends React.Component {
  componentDidCatch(error) {
    if (isChunkError(error?.message)) reloadOnChunkError();
  }

  render() {
    return this.props.children;
  }
}