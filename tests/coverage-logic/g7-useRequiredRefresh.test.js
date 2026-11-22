// @vitest-environment jsdom
/**
 * Modules covered: src/hooks/useRequiredRefresh.js, src/hooks/useAppSessionReporter.js
 * (detectBuildVersion + session report).
 * Findings: none.
 * Plain English: the running build is read from the page's
 * /assets/index-<hash>.js script tag. On a published host the app asks the
 * server which build is live (now, every 5 minutes, and when the tab becomes
 * visible) and asks the user to refresh when they differ. Preview/dev hosts never
 * nag. Each app load reports its build to recordAppSession once; a failing report
 * is swallowed.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
afterEach(cleanup);

const invoke = vi.fn();
vi.mock('@/api/base44Client', () => ({ base44: { functions: { invoke: (...a) => invoke(...a) } } }));

import useRequiredRefresh from '@/hooks/useRequiredRefresh';
import useAppSessionReporter, { detectBuildVersion } from '@/hooks/useAppSessionReporter';

const setScript = (src) => {
  document.head.innerHTML = '';
  if (src) { const s = document.createElement('script'); s.setAttribute('src', src); document.head.appendChild(s); }
};
const setHost = (host) => {
  Object.defineProperty(window, 'location', { value: { ...window.location, host }, configurable: true, writable: true });
};
const originalLocation = window.location;

beforeEach(() => { invoke.mockReset(); });
afterEach(() => {
  Object.defineProperty(window, 'location', { value: originalLocation, configurable: true, writable: true });
  vi.useRealTimers();
});

describe('detectBuildVersion', () => {
  it.each([
    ['/assets/index-x5D9ynCR.js', 'index-x5D9ynCR'],
    ['https://cdn.example/assets/index-Ab_c-9.js', 'index-Ab_c-9'],
    ['/assets/index-.js', null],
    ['/assets/vendor-abc.js', null],
    [null, null],
  ])('%s -> %s', (src, expected) => {
    setScript(src);
    expect(detectBuildVersion()).toBe(expected);
  });
});

describe('useAppSessionReporter', () => {
  it('reports the running build and host once', () => {
    setScript('/assets/index-abc123.js');
    setHost('tricoast-os.base44.app');
    invoke.mockResolvedValue({});
    const { rerender } = renderHook(() => useAppSessionReporter());
    rerender();
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith('recordAppSession', { appVersion: 'index-abc123', appHost: 'tricoast-os.base44.app' });
  });

  it('no build tag (dev server) -> nothing reported; a rejected report is swallowed', async () => {
    setScript(null);
    renderHook(() => useAppSessionReporter());
    expect(invoke).not.toHaveBeenCalled();
    setScript('/assets/index-zz.js');
    invoke.mockRejectedValue(new Error('offline'));
    renderHook(() => useAppSessionReporter());
    await act(async () => {});
    expect(invoke).toHaveBeenCalledTimes(1);
  });
});

describe('useRequiredRefresh', () => {
  it('published host, live build differs -> refresh required', async () => {
    setScript('/assets/index-old111.js');
    setHost('tricoast-os.base44.app');
    invoke.mockResolvedValue({ data: { version: 'index-new222' } });
    const { result } = renderHook(() => useRequiredRefresh());
    await act(async () => {});
    expect(invoke).toHaveBeenCalledWith('getPublishedVersion', {});
    expect(result.current).toBe(true);
  });

  it('same build -> not required; upper-case host still counts as published', async () => {
    setScript('/assets/index-same.js');
    setHost('WWW.TRICOAST-OS.COM');
    invoke.mockResolvedValue({ data: { version: 'index-same' } });
    const { result } = renderHook(() => useRequiredRefresh());
    await act(async () => {});
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(result.current).toBe(false);
  });

  it('preview / localhost never checks', async () => {
    setScript('/assets/index-x.js');
    setHost('localhost:5173');
    const { result } = renderHook(() => useRequiredRefresh());
    await act(async () => {});
    expect(invoke).not.toHaveBeenCalled();
    expect(result.current).toBe(false);
  });

  it('server error or missing version leaves the flag false', async () => {
    setScript('/assets/index-x.js');
    setHost('tricoast-os.com');
    invoke.mockRejectedValueOnce(new Error('500'));
    const { result } = renderHook(() => useRequiredRefresh());
    await act(async () => {});
    expect(result.current).toBe(false);
    invoke.mockResolvedValueOnce({ data: {} });
    const second = renderHook(() => useRequiredRefresh());
    await act(async () => {});
    expect(second.result.current).toBe(false);
  });

  it('re-checks every 5 minutes and on tab focus; stops after unmount', async () => {
    vi.useFakeTimers();
    setScript('/assets/index-a.js');
    setHost('tricoast-os.com');
    invoke.mockResolvedValue({ data: { version: 'index-a' } });
    const { result, unmount } = renderHook(() => useRequiredRefresh());
    await act(async () => {});
    expect(invoke).toHaveBeenCalledTimes(1);
    invoke.mockResolvedValue({ data: { version: 'index-b' } });
    await act(async () => { await vi.advanceTimersByTimeAsync(5 * 60 * 1000 - 1); });
    expect(invoke).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(result.current).toBe(true);
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(invoke).toHaveBeenCalledTimes(2);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(invoke).toHaveBeenCalledTimes(3);
    unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(20 * 60 * 1000); });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(invoke).toHaveBeenCalledTimes(3);
  });
});
