// @vitest-environment jsdom
/**
 * Module covered: src/hooks/use-mobile.jsx (useIsMobile).
 * Findings: none.
 * Plain English: the layout switches to "mobile" below 768 px wide (767 is
 * mobile, 768 is not), re-evaluated whenever the media query fires, and the
 * listener is removed on unmount.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
afterEach(cleanup);
import { useIsMobile } from '@/hooks/use-mobile';

let listeners;
let mql;
beforeEach(() => {
  listeners = new Set();
  mql = {
    addEventListener: vi.fn((_t, fn) => listeners.add(fn)),
    removeEventListener: vi.fn((_t, fn) => listeners.delete(fn)),
  };
  window.matchMedia = vi.fn(() => mql);
});
const setWidth = (w) => { Object.defineProperty(window, 'innerWidth', { value: w, configurable: true, writable: true }); };

describe('useIsMobile', () => {
  it('queries max-width 767px (breakpoint 768)', () => {
    setWidth(1024);
    renderHook(() => useIsMobile());
    expect(window.matchMedia).toHaveBeenCalledWith('(max-width: 767px)');
  });

  it.each([[767, true], [768, false], [320, true], [1920, false]])('width %i -> mobile %s', (w, expected) => {
    setWidth(w);
    const { result } = renderHook(() => useIsMobile());
    expect(result.current).toBe(expected);
  });

  it('updates when the media query changes, and removes its listener on unmount', () => {
    setWidth(1200);
    const { result, unmount } = renderHook(() => useIsMobile());
    expect(result.current).toBe(false);
    setWidth(500);
    act(() => { listeners.forEach((fn) => fn()); });
    expect(result.current).toBe(true);
    unmount();
    expect(mql.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function));
    expect(listeners.size).toBe(0);
  });
});
