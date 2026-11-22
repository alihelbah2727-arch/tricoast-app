/**
 * Browser dep-cache version.
 *
 * The app forces one clean reload when the stored value differs from this one
 * (see src/main.jsx) so a browser never mixes stale Vite dependency chunks with
 * fresh ones. The Playwright harness seeds this same value into sessionStorage
 * before each page load, so the two can never drift apart — a stale seeded value
 * makes the app reload itself forever and no page ever renders.
 *
 * Bump this whenever the guard needs to invalidate existing browsers.
 */
export const CACHE_VERSION = '23';