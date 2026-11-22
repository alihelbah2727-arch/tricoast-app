/**
 * Security finding — open redirect via ?redirect= on the PIN gate.
 *
 * src/lib/authReturnTo.js exports safeReturnTo(), which only lets a same-origin
 * single-slash path through (rejects //evil.com, /\evil.com, absolute URLs,
 * and strips app-bootstrap params). It is used by the auth pages.
 *
 * src/pages/PasscodeGate.jsx instead does
 *   const redirectTo = params.get('redirect') ? decodeURIComponent(params.get('redirect')) : '/';
 *   navigate(redirectTo);
 * in three places, with no validation. react-router's navigate() limits the
 * damage for absolute URLs, but the value is still attacker-controlled and
 * the app already has the right validator — it should be used.
 *
 * safeReturnTo is tested here without jsdom by stubbing globalThis.window.
 *
 * Convention: it.fails = confirmed defect, assertion states the CORRECT
 * behaviour. When fixed, change it.fails to it.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { safeReturnTo } from '@/lib/authReturnTo.js';
import { readRepoFile, stripComments } from './lib/securitySource.js';

const ORIGIN = 'https://app.example';
const hadWindow = 'window' in globalThis;
const prevWindow = globalThis.window;

function withReturnTo(value) {
  const search = value === null ? '' : `?returnTo=${encodeURIComponent(value)}`;
  globalThis.window = { location: { search, origin: ORIGIN } };
  return safeReturnTo();
}

afterEach(() => {
  if (hadWindow) globalThis.window = prevWindow; else delete globalThis.window;
});

describe('safeReturnTo (src/lib/authReturnTo.js)', () => {
  it.each([
    ['//evil.com'],
    ['/\\evil.com'],
    ['https://evil.com'],
    ['https://evil.com/quotes'],
    ['/.//evil.com'],
    ['javascript:alert(1)'],
  ])('rejects %s -> "/"', (value) => {
    expect(withReturnTo(value)).toBe('/');
  });

  it('allows a normal in-app path', () => {
    expect(withReturnTo('/quotes')).toBe('/quotes');
    expect(withReturnTo('/quotes?id=q-1')).toBe('/quotes?id=q-1');
  });

  it('missing returnTo -> "/"', () => {
    expect(withReturnTo(null)).toBe('/');
  });

  it('strips app-bootstrap params from an otherwise valid path', () => {
    expect(withReturnTo('/quotes?app_base_url=https://evil.com&access_token=t&id=1')).toBe('/quotes?id=1');
  });
});

describe('PasscodeGate redirect handling (static)', () => {
  const gate = stripComments(readRepoFile('src', 'pages', 'PasscodeGate.jsx'));

  it('characterization: PasscodeGate reads ?redirect= in three places', () => {
    expect(gate.match(/params\.get\(\s*['"]redirect['"]\s*\)\s*\?\s*decodeURIComponent/g) || []).toHaveLength(3);
  });

  // When fixed, change it.fails to it
  it.fails('KNOWN BUG: PasscodeGate validates ?redirect= (safeReturnTo or equivalent) before navigate()', () => {
    const rawSites = gate.match(/decodeURIComponent\(\s*params\.get\(\s*['"]redirect['"]\s*\)\s*\)/g) || [];
    expect(rawSites.length, 'PasscodeGate passes decodeURIComponent(params.get("redirect")) straight to navigate()').toBe(0);
    expect(gate).toMatch(/safeReturnTo|safeRedirect|isSafe\w*Path/);
  });
});
