// @vitest-environment jsdom
/**
 * Module covered: src/hooks/useInactivityTimeout.jsx.
 * Findings: none.
 * Plain English: the session signs out after 15 minutes with no mouse, key,
 * scroll, touch or click activity. Any activity restarts the 15 minutes; the
 * timer is off when disabled, and stops on unmount or clearTimer().
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
afterEach(cleanup);
import { useInactivityTimeout } from '@/hooks/useInactivityTimeout';

const MIN = 60 * 1000;
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('useInactivityTimeout', () => {
  it('defaults to 15 minutes: fires at 15:00, not at 14:59.999', () => {
    const onTimeout = vi.fn();
    renderHook(() => useInactivityTimeout({ onTimeout }));
    vi.advanceTimersByTime(15 * MIN - 1);
    expect(onTimeout).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onTimeout).toHaveBeenCalledTimes(1);
  });

  it.each(['mousedown', 'keydown', 'scroll', 'touchstart', 'click'])('%s activity restarts the countdown', (evt) => {
    const onTimeout = vi.fn();
    renderHook(() => useInactivityTimeout({ onTimeout, timeoutMs: 1000 }));
    vi.advanceTimersByTime(900);
    act(() => { window.dispatchEvent(new Event(evt)); });
    vi.advanceTimersByTime(900);
    expect(onTimeout).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(onTimeout).toHaveBeenCalledTimes(1);
  });

  it('other events (e.g. mousemove) do NOT count as activity', () => {
    const onTimeout = vi.fn();
    renderHook(() => useInactivityTimeout({ onTimeout, timeoutMs: 1000 }));
    vi.advanceTimersByTime(900);
    window.dispatchEvent(new Event('mousemove'));
    vi.advanceTimersByTime(100);
    expect(onTimeout).toHaveBeenCalledTimes(1);
  });

  it('disabled: never fires, and resetTimer is a no-op', () => {
    const onTimeout = vi.fn();
    const { result } = renderHook(() => useInactivityTimeout({ onTimeout, timeoutMs: 1000, isEnabled: false }));
    act(() => result.current.resetTimer());
    vi.advanceTimersByTime(10_000);
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it('switching from enabled to disabled cancels the running countdown', () => {
    const onTimeout = vi.fn();
    const { rerender } = renderHook(({ on }) => useInactivityTimeout({ onTimeout, timeoutMs: 1000, isEnabled: on }), { initialProps: { on: true } });
    vi.advanceTimersByTime(500);
    rerender({ on: false });
    vi.advanceTimersByTime(5000);
    expect(onTimeout).not.toHaveBeenCalled();
  });

  it('clearTimer stops the countdown; unmount removes listeners and the timer', () => {
    const onTimeout = vi.fn();
    const remove = vi.spyOn(window, 'removeEventListener');
    const { result, unmount } = renderHook(() => useInactivityTimeout({ onTimeout, timeoutMs: 1000 }));
    act(() => result.current.clearTimer());
    vi.advanceTimersByTime(5000);
    expect(onTimeout).not.toHaveBeenCalled();
    act(() => result.current.clearTimer()); // second call with no timer is safe
    act(() => result.current.resetTimer());
    unmount();
    vi.advanceTimersByTime(5000);
    expect(onTimeout).not.toHaveBeenCalled();
    const removed = remove.mock.calls.map((c) => c[0]);
    expect(removed).toEqual(expect.arrayContaining(['mousedown', 'keydown', 'scroll', 'touchstart', 'click']));
    remove.mockRestore();
  });
});
