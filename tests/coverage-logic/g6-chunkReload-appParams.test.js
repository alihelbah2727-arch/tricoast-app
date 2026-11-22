// @vitest-environment jsdom
/**
 * Coverage (G6): src/lib/chunkReload.js, src/lib/lazyRetry.js, src/lib/app-params.js.
 *
 * Findings: none from the review. Pins the reload-loop guards (URL attempt
 * counter capped at 2, session budget of 10 reloads in 5 minutes) and the
 * app-bootstrap parameters that src/lib/authReturnTo.js strips from returnTo
 * (access_token is removed from the address bar; values in the URL are
 * persisted to localStorage — the reason the returnTo strip exists).
 *
 * Plain English: when a new version is published, an open browser can ask for
 * a file that no longer exists. The app reloads itself once or twice to pick
 * up the new files, but never loops forever.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  recoveryAttempts, isChunkError, clearChunkReloadHistory, resetChunkRecovery, isRecoveryReload,
  reloadFresh, reloadOnChunkError,
} from '@/lib/chunkReload';

const CHUNK_MSG = 'Failed to fetch dynamically imported module: https://x/assets/Quotes.js';

let loc;
function setLocation(url) {
  const u = new URL(url);
  loc = { href: u.href, search: u.search, pathname: u.pathname, hash: u.hash, origin: u.origin };
  vi.spyOn(window, 'location', 'get').mockReturnValue(loc);
}

beforeEach(() => {
  sessionStorage.clear();
  setLocation('https://tricoast-os.com/quotes?tab=sold');
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('chunkReload.isChunkError', () => {
  it.each([
    'Failed to fetch dynamically imported module: x',
    'Importing a module script failed.',
    'error loading dynamically imported module',
    'Failed to load module script: wrong MIME',
    'Module failed to load (500): /src/lib/quoteUtils.js',
  ])('recognises %s', (m) => expect(isChunkError(m)).toBe(true));
  it('ignores ordinary errors and non-strings', () => {
    expect(isChunkError('TypeError: x is undefined')).toBe(false);
    expect(isChunkError(undefined)).toBe(false);
    expect(isChunkError({ message: CHUNK_MSG })).toBe(false);
  });
});

describe('chunkReload.reloadOnChunkError', () => {
  it('first failure reloads with t=<now>&ra=1, keeping path and query', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-21T10:00:00Z'));
    expect(recoveryAttempts()).toBe(0);
    expect(reloadOnChunkError()).toBe(true);
    expect(loc.href).toBe(`/quotes?tab=sold&t=${Date.parse('2026-11-21T10:00:00Z')}&ra=1`);
    expect(JSON.parse(sessionStorage.getItem('vite_chunk_reloads'))).toEqual([Date.parse('2026-11-21T10:00:00Z')]);
  });
  it('second attempt sets ra=2 (no duplicate ra), third is refused', () => {
    setLocation('https://tricoast-os.com/quotes?t=1&ra=1');
    expect(reloadOnChunkError()).toBe(true);
    expect(new URL(loc.href, 'https://x').searchParams.getAll('ra')).toEqual(['2']);
    setLocation('https://tricoast-os.com/quotes?t=2&ra=2');
    expect(recoveryAttempts()).toBe(2);
    expect(reloadOnChunkError()).toBe(false);
  });
  it('refuses once 10 reloads happened inside 5 minutes; older ones fall out of the window', () => {
    vi.useFakeTimers();
    const now = Date.parse('2026-11-21T10:00:00Z');
    vi.setSystemTime(now);
    sessionStorage.setItem('vite_chunk_reloads', JSON.stringify(Array.from({ length: 10 }, (_, i) => now - i * 1000)));
    expect(reloadOnChunkError()).toBe(false);
    sessionStorage.setItem('vite_chunk_reloads', JSON.stringify([...Array.from({ length: 9 }, () => now - 1000), now - 5 * 60 * 1000, 'junk']));
    expect(reloadOnChunkError()).toBe(true);
  });
  it('a corrupt or non-array budget reads as empty', () => {
    sessionStorage.setItem('vite_chunk_reloads', '{"a":1}');
    expect(reloadOnChunkError()).toBe(true);
    sessionStorage.setItem('vite_chunk_reloads', 'not json');
    setLocation('https://tricoast-os.com/');
    expect(reloadOnChunkError()).toBe(true);
  });
  it('blocked sessionStorage does not break the URL cap', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(reloadOnChunkError()).toBe(true);
    setLocation('https://tricoast-os.com/?ra=2');
    expect(reloadOnChunkError()).toBe(false);
  });
  it('recoveryAttempts ignores junk, zero and negative values', () => {
    setLocation('https://tricoast-os.com/?ra=abc');
    expect(recoveryAttempts()).toBe(0);
    setLocation('https://tricoast-os.com/?ra=-3');
    expect(recoveryAttempts()).toBe(0);
  });
});

describe('chunkReload reset helpers', () => {
  it('isRecoveryReload is true only when t= is present', () => {
    expect(isRecoveryReload()).toBe(false);
    setLocation('https://tricoast-os.com/?t=5');
    expect(isRecoveryReload()).toBe(true);
  });
  it('resetChunkRecovery clears the budget and strips t/ra, keeping other params and the hash', () => {
    sessionStorage.setItem('vite_chunk_reloads', '[1,2]');
    setLocation('https://tricoast-os.com/quotes?tab=x&t=9&ra=2#top');
    const replace = vi.spyOn(window.history, 'replaceState').mockImplementation(() => {});
    resetChunkRecovery();
    expect(sessionStorage.getItem('vite_chunk_reloads')).toBe('[]');
    expect(replace).toHaveBeenCalledWith(window.history.state, '', '/quotes?tab=x#top');
  });
  it('resetChunkRecovery leaves a clean URL alone', () => {
    const replace = vi.spyOn(window.history, 'replaceState').mockImplementation(() => {});
    resetChunkRecovery();
    expect(replace).not.toHaveBeenCalled();
  });
  it('reloadFresh hands back the budget and drops the counters', () => {
    sessionStorage.setItem('vite_chunk_reloads', '[1]');
    setLocation('https://tricoast-os.com/sales?t=1&ra=2&x=1#h');
    reloadFresh();
    expect(loc.href).toBe('/sales?x=1#h');
    clearChunkReloadHistory();
    expect(sessionStorage.getItem('vite_chunk_reloads')).toBe('[]');
  });
});

describe('lazyRetry', () => {
  it('retries a chunk failure and resolves once the module becomes servable', async () => {
    vi.resetModules();
    vi.useFakeTimers();
    const React = await import('react');
    const { lazyRetry } = await import('@/lib/lazyRetry');
    const factory = vi.fn()
      .mockRejectedValueOnce(new Error(CHUNK_MSG))
      .mockRejectedValueOnce(new Error(CHUNK_MSG))
      .mockResolvedValue({ default: () => null });
    const Lazy = lazyRetry(factory);
    // React.lazy keeps its loader in _payload._result until first render.
    const loader = Lazy._payload._result;
    const p = loader();
    await vi.advanceTimersByTimeAsync(400 + 1000);
    await expect(p).resolves.toHaveProperty('default');
    expect(factory).toHaveBeenCalledTimes(3);
    expect(React.lazy).toBeTypeOf('function');
  });
  it('a non-chunk error is thrown at once without retry or reload', async () => {
    vi.resetModules();
    const { lazyRetry } = await import('@/lib/lazyRetry');
    const factory = vi.fn().mockRejectedValue(new TypeError('boom'));
    const loader = lazyRetry(factory)._payload._result;
    await expect(loader()).rejects.toThrow('boom');
    expect(factory).toHaveBeenCalledTimes(1);
    expect(loc.href).toBe('https://tricoast-os.com/quotes?tab=sold');
  });
  it('after ~66s of chunk failures it reloads with a cache-bust and stays pending', async () => {
    vi.resetModules();
    vi.useFakeTimers();
    const { lazyRetry } = await import('@/lib/lazyRetry');
    const factory = vi.fn().mockRejectedValue(new Error(CHUNK_MSG));
    const loader = lazyRetry(factory)._payload._result;
    let settled = false;
    loader().then(() => { settled = true; }, () => { settled = true; });
    await vi.advanceTimersByTimeAsync(400 + 1000 + 2000 + 4000 + 6000 + 9000 + 12000 + 15000 + 18000);
    expect(factory).toHaveBeenCalledTimes(10);
    expect(loc.href).toMatch(/\/quotes\?tab=sold&t=\d+&ra=1$/);
    await vi.advanceTimersByTimeAsync(1000);
    expect(settled).toBe(false);
  });
  it('when the reload budget is spent the chunk error is surfaced', async () => {
    vi.resetModules();
    vi.useFakeTimers();
    setLocation('https://tricoast-os.com/?ra=2');
    const { lazyRetry } = await import('@/lib/lazyRetry');
    const loader = lazyRetry(vi.fn().mockRejectedValue(new Error(CHUNK_MSG)))._payload._result;
    const p = loader();
    const assertion = expect(p).rejects.toThrow('Failed to fetch dynamically imported module');
    await vi.advanceTimersByTimeAsync(70_000);
    await assertion;
  });
});

describe('app-params bootstrap', () => {
  beforeEach(() => {
    vi.restoreAllMocks(); // real jsdom location for these
    localStorage.clear();
    vi.resetModules();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    window.history.replaceState({}, '', '/');
  });
  it('reads values from the URL, persists them, and strips access_token from the address bar', async () => {
    vi.stubEnv('VITE_BASE44_APP_ID', '');
    window.history.replaceState({}, '', '/quotes?app_id=aaaaaaaaaaaaaaaaaaaaaaaa&access_token=tok-xyz&functions_version=v7#frag');
    const { appParams } = await import('@/lib/app-params');
    expect(appParams.appId).toBe('aaaaaaaaaaaaaaaaaaaaaaaa');
    expect(appParams.token).toBe('tok-xyz');
    expect(appParams.functionsVersion).toBe('v7');
    expect(appParams.fromUrl).toBe(window.location.href);
    expect(localStorage.getItem('base44_access_token')).toBe('tok-xyz');
    expect(localStorage.getItem('base44_app_id')).toBe('aaaaaaaaaaaaaaaaaaaaaaaa');
    expect(window.location.search).not.toContain('access_token');
    expect(window.location.search).toContain('app_id=');
    expect(window.location.hash).toBe('#frag');
  });
  it('falls back to the stored token on a later load, and clear_access_token wipes it', async () => {
    localStorage.setItem('base44_access_token', 'stored-tok');
    window.history.replaceState({}, '', '/');
    let mod = await import('@/lib/app-params');
    expect(mod.appParams.token).toBe('stored-tok');
    vi.resetModules();
    localStorage.setItem('token', 'legacy');
    window.history.replaceState({}, '', '/?clear_access_token=true');
    mod = await import('@/lib/app-params');
    expect(mod.appParams.token).toBeNull();
    expect(localStorage.getItem('base44_access_token')).toBeNull();
    expect(localStorage.getItem('token')).toBeNull();
  });
  it('the build-time app id wins over a stored one when no URL value is given', async () => {
    vi.stubEnv('VITE_BASE44_APP_ID', 'bbbbbbbbbbbbbbbbbbbbbbbb');
    localStorage.setItem('base44_app_id', 'cccccccccccccccccccccccc');
    window.history.replaceState({}, '', '/');
    const { appParams } = await import('@/lib/app-params');
    expect(appParams.appId).toBe('bbbbbbbbbbbbbbbbbbbbbbbb');
    expect(localStorage.getItem('base44_app_id')).toBe('bbbbbbbbbbbbbbbbbbbbbbbb');
  });
});
