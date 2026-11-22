/**
 * Hosts that serve the published app. A session running anywhere else (the
 * editor preview, a local dev server) is not a published build, so it never
 * counts as out of date.
 */
export const PUBLISHED_HOSTS = [
  'tricoast-os.base44.app',
  'tricoast-os.com',
  'www.tricoast-os.com',
];

export function isPublishedHost(host) {
  return PUBLISHED_HOSTS.includes(String(host || '').toLowerCase());
}