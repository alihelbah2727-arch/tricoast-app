import React from 'react';

// Catches "Failed to fetch dynamically imported module" errors thrown when a
// lazy() component's chunk is stale (Vite rebuilt and invalidated the chunk the
// browser cached). Reloads once with a cache-bust so the fresh module graph
// loads. Reuses the same one-shot guard as main.jsx so the two never loop.
const CHUNK_RELOAD_KEY = 'vite_chunk_reloaded';
const isChunkError = (msg) =>
  typeof msg === 'string' &&
  (msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes('error loading dynamically imported module'));

export default class ChunkErrorBoundary extends React.Component {
  componentDidCatch(error) {
    if (isChunkError(error?.message)) {
      if (!sessionStorage.getItem(CHUNK_RELOAD_KEY)) {
        sessionStorage.setItem(CHUNK_RELOAD_KEY, '1');
        const sep = window.location.search ? '&' : '?';
        window.location.href =
          window.location.pathname + window.location.search + sep + 't=' + Date.now();
      }
    }
  }

  render() {
    return this.props.children;
  }
}