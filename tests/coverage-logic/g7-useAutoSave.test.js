// @vitest-environment jsdom
/**
 * Module covered: src/lib/useAutoSave.js (the Quote Builder's 5-second autosave).
 * Findings: D3 (edits typed during an in-flight save are dropped — confirmed here).
 *           D1/D2 (whole-record writes / save-on-open) live in QuoteBuilder, not
 *           in this hook; the hook only decides WHEN to call the save callback.
 *
 * Plain English: the hook waits for the debounce delay after the last change,
 * then calls the save function. It postpones while a dropdown/menu is open or the
 * page is scrolling, reports idle -> saving -> saved -> idle, treats `false` from
 * the save as "not ready yet" (no error), and shows "error" when the save throws
 * without retrying. KNOWN BUG D3: a change made while a save is running is never
 * scheduled, so those edits are not autosaved.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
afterEach(cleanup);
import { useAutoSave } from '@/lib/useAutoSave';

const flush = async () => { await act(async () => { await Promise.resolve(); await Promise.resolve(); }); };
const advance = async (ms) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

function setup({ shouldSave = true, save = vi.fn().mockResolvedValue(true), delay = 5000, deps = [1] } = {}) {
  const hook = renderHook(
    ({ shouldSave: s, deps: d }) => useAutoSave(s, save, delay, d),
    { initialProps: { shouldSave, deps } },
  );
  return { ...hook, save };
}

beforeEach(() => { vi.useFakeTimers(); document.body.innerHTML = ''; });
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; vi.restoreAllMocks(); });

describe('useAutoSave — debounce and status cycle', () => {
  it('does nothing while shouldSave is false', async () => {
    const { result, save } = setup({ shouldSave: false });
    await advance(60_000);
    expect(save).not.toHaveBeenCalled();
    expect(result.current).toBe('idle');
  });

  it('saves exactly once, 5000 ms after the change: idle -> saving -> saved -> idle', async () => {
    let resolve;
    const save = vi.fn(() => new Promise((r) => { resolve = r; }));
    const { result } = setup({ save });
    await advance(4999);
    expect(save).not.toHaveBeenCalled();
    await advance(1);
    expect(save).toHaveBeenCalledTimes(1);
    expect(result.current).toBe('saving');
    await act(async () => { resolve(true); });
    expect(result.current).toBe('saved');
    await advance(1999);
    expect(result.current).toBe('saved');
    await advance(1);
    expect(result.current).toBe('idle');
  });

  it('restarts the delay on every change (typing for 3 s twice saves once, 5 s after the last key)', async () => {
    const { rerender, save } = setup();
    await advance(3000);
    rerender({ shouldSave: true, deps: [2] });
    await advance(3000);
    rerender({ shouldSave: true, deps: [3] });
    await advance(4999);
    expect(save).not.toHaveBeenCalled();
    await advance(1);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('cancels a pending save when shouldSave turns false before the delay elapses', async () => {
    const { rerender, save } = setup();
    await advance(2000);
    rerender({ shouldSave: false, deps: [1] });
    await advance(10_000);
    expect(save).not.toHaveBeenCalled();
  });

  it('honours a custom debounce delay', async () => {
    const { save } = setup({ delay: 250 });
    await advance(249);
    expect(save).not.toHaveBeenCalled();
    await advance(1);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('unmount clears the pending timer — no save after the page is left', async () => {
    const { unmount, save } = setup();
    await advance(1000);
    unmount();
    await advance(10_000);
    expect(save).not.toHaveBeenCalled();
  });

  it('always calls the LATEST save callback (ref), not the one captured at schedule time', async () => {
    const first = vi.fn().mockResolvedValue(true);
    const second = vi.fn().mockResolvedValue(true);
    const { rerender } = renderHook(({ cb }) => useAutoSave(true, cb, 1000, [1]), { initialProps: { cb: first } });
    rerender({ cb: second });
    await advance(1000);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});

describe('useAutoSave — failure and "not ready" paths', () => {
  it('save returning false (validation incomplete) goes back to idle, not error, and does not retry', async () => {
    const save = vi.fn().mockResolvedValue(false);
    const { result } = setup({ save });
    await advance(5000);
    await flush();
    expect(result.current).toBe('idle');
    await advance(30_000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('a thrown save shows "error", logs it, and is NOT retried automatically', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const save = vi.fn().mockRejectedValue(new Error('network down'));
    const { result } = setup({ save });
    await advance(5000);
    await flush();
    expect(result.current).toBe('error');
    expect(err).toHaveBeenCalledWith('Auto-save failed:', expect.any(Error));
    await advance(60_000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(result.current).toBe('error');
  });

  it('after an error, the next edit schedules a fresh save (status returns to idle first)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const save = vi.fn().mockRejectedValueOnce(new Error('x')).mockResolvedValue(true);
    const { result, rerender } = setup({ save });
    await advance(5000);
    await flush();
    expect(result.current).toBe('error');
    rerender({ shouldSave: true, deps: [2] });
    expect(result.current).toBe('idle');
    await advance(5000);
    await flush();
    expect(save).toHaveBeenCalledTimes(2);
    expect(result.current).toBe('saved');
  });
});

describe('useAutoSave — postponed while a menu is open or the page scrolls', () => {
  it('an open Radix popper postpones the save; it runs one delay after the menu closes', async () => {
    const menu = document.createElement('div');
    menu.setAttribute('data-radix-popper-content-wrapper', '');
    document.body.appendChild(menu);
    const { save } = setup();
    await advance(5000);
    await advance(5000);
    expect(save).not.toHaveBeenCalled();
    menu.remove();
    await advance(5000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('a popper wrapper marked data-state="closed" does not block', async () => {
    const menu = document.createElement('div');
    menu.setAttribute('data-radix-popper-content-wrapper', '');
    menu.setAttribute('data-state', 'closed');
    document.body.appendChild(menu);
    const { save } = setup();
    await advance(5000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['open listbox', '<div data-state="open" role="listbox"></div>'],
    ['open menu', '<div data-state="open" role="menu"></div>'],
    ['self-flagged floating menu', '<div data-floating-menu-open="true"></div>'],
    ['any visible div[role=listbox] (even with no open state)', '<div role="listbox"></div>'],
  ])('%s postpones the save', async (_label, html) => {
    document.body.innerHTML = html;
    const { save } = setup();
    await advance(15_000);
    expect(save).not.toHaveBeenCalled();
    document.body.innerHTML = '';
    await advance(5000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('a hidden listbox does not block', async () => {
    document.body.innerHTML = '<div role="listbox" hidden></div>';
    const { save } = setup();
    await advance(5000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('a scroll in the last 250 ms postpones the save by one more delay', async () => {
    const { save } = setup();
    await advance(4900);
    window.dispatchEvent(new Event('scroll'));
    await advance(100); // timer fires while "scrolling" -> rescheduled
    expect(save).not.toHaveBeenCalled();
    await advance(5000);
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe('useAutoSave — edits during an in-flight save (D3)', () => {
  // When fixed, change it.fails to it
  it.fails('KNOWN BUG D3: a change made while a save is running is autosaved afterwards', async () => {
    let resolve;
    const save = vi.fn(() => new Promise((r) => { resolve = r; }));
    const { rerender } = setup({ save });
    await advance(5000);
    expect(save).toHaveBeenCalledTimes(1);
    rerender({ shouldSave: true, deps: [2] }); // user keeps typing during the save
    await act(async () => { resolve(true); });
    await advance(30_000);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it('pins today: the mid-save edit is ignored (useAutoSave.js:75 returns early) and never rescheduled', async () => {
    let resolve;
    const save = vi.fn(() => new Promise((r) => { resolve = r; }));
    const { rerender, result } = setup({ save });
    await advance(5000);
    rerender({ shouldSave: true, deps: [2] });
    await act(async () => { resolve(true); });
    await advance(30_000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(result.current).toBe('idle');
  });
});
