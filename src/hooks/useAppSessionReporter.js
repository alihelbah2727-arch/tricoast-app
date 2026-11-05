import { useEffect } from 'react';
import { base44 } from '@/api/base44Client';

/**
 * Build token of the bundle this page actually loaded, e.g. "index-x5D9ynCR".
 * The published HTML points at /assets/index-<hash>.js, so the token the
 * browser is running is directly comparable to the live one.
 */
export function detectBuildVersion() {
  if (typeof document === 'undefined') return null;
  const script = document.querySelector('script[src*="/assets/index-"]');
  const src = script?.getAttribute('src') || '';
  const match = src.match(/\/assets\/index-([A-Za-z0-9_-]+)\.js/);
  return match ? `index-${match[1]}` : null;
}

/** Records the running build once per app load so admins can see who is behind. */
export default function useAppSessionReporter() {
  useEffect(() => {
    const appVersion = detectBuildVersion();
    if (!appVersion) return;
    base44.functions
      .invoke('recordAppSession', { appVersion, appHost: window.location.host })
      .catch(() => {});
  }, []);
}