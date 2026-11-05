/**
 * Reads the build token of the app version that is currently LIVE.
 *
 * The published site serves an HTML shell whose module entry point is
 * `/assets/index-<hash>.js`. That hash changes on every publish, which makes it
 * an authoritative identifier for "the latest published version" — no manual
 * version bumping and no reliance on a value stored in the browser.
 *
 * Session rows recorded from anywhere else (the editor preview, a local dev
 * server) are excluded from the adoption figures, so preview builds never look
 * like a user is behind.
 */
export const PUBLISHED_HOSTS = [
  'tricoast-os.base44.app',
  'tricoast-os.com',
  'www.tricoast-os.com',
];

const PUBLISHED_ORIGINS = ['https://tricoast-os.base44.app', 'https://tricoast-os.com'];

const BUILD_PATTERN = /\/assets\/index-([A-Za-z0-9_-]+)\.js/;

export async function fetchPublishedBuild() {
  for (const origin of PUBLISHED_ORIGINS) {
    const res = await fetch(`${origin}/`, {
      signal: AbortSignal.timeout(10000),
      redirect: 'follow',
      headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
    }).catch(() => null);
    if (!res || !res.ok) continue;
    const html = await res.text().catch(() => '');
    const match = html.match(BUILD_PATTERN);
    if (match) return { version: `index-${match[1]}`, origin };
  }
  return null;
}

export function isPublishedHost(host) {
  return PUBLISHED_HOSTS.includes(String(host || '').toLowerCase());
}