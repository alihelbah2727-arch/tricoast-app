// @vitest-environment jsdom
/**
 * Module covered: src/hooks/useLateLineItems.js.
 * Findings: relates to D1/D27 (line items lost / duplicated on screen).
 * Plain English: rows that reach the server after the Quote Builder loaded are
 * appended once. A row the editor already loaded (even if the user deleted it),
 * or one it is holding on screen by client_row_id / _key, is never appended.
 * Nothing happens for a new quote or before the editor is ready.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, cleanup } from '@testing-library/react';
afterEach(cleanup);
import useLateLineItems from '@/hooks/useLateLineItems';

const run = (props) => {
  const append = vi.fn();
  const hook = renderHook((p) => useLateLineItems({ append, ...p }), { initialProps: props });
  return { append, ...hook };
};

describe('useLateLineItems', () => {
  it('appends only server rows the editor never loaded, and records their ids', () => {
    const loaded = new Set(['s1']);
    const { append } = run({ isNew: false, ready: true, loadedIds: loaded, serverRows: [{ id: 's1' }, { id: 's2', line_item_name: 'Late Demo' }] });
    expect(append).toHaveBeenCalledWith([{ id: 's2', line_item_name: 'Late Demo' }]);
    expect(loaded.has('s2')).toBe(true);
  });

  it('a row the user deleted this session (id still in loadedIds) is NOT re-added by a refetch', () => {
    const { append } = run({ isNew: false, ready: true, loadedIds: new Set(['gone']), serverRows: [{ id: 'gone' }], screenRows: [] });
    expect(append).not.toHaveBeenCalled();
  });

  it('accepts a ref ({ current: Set }) as loadedIds', () => {
    const ref = { current: new Set() };
    const { append } = run({ isNew: false, ready: true, loadedIds: ref, serverRows: [{ id: 'x' }] });
    expect(append).toHaveBeenCalledWith([{ id: 'x' }]);
    expect(ref.current.has('x')).toBe(true);
  });

  it('a row being saved (on screen by client_row_id, or by _key) is not duplicated', () => {
    const { append } = run({
      isNew: false, ready: true, loadedIds: new Set(),
      screenRows: [{ client_row_id: 'c-1' }, { _key: 'k-9' }, null, { id: 'held' }],
      serverRows: [{ id: 'new1', client_row_id: 'c-1' }, { id: 'new2', client_row_id: 'k-9' }, { id: 'held' }, { id: 'real-late' }],
    });
    expect(append).toHaveBeenCalledTimes(1);
    expect(append.mock.calls[0][0].map((r) => r.id)).toEqual(['real-late']);
  });

  it('rows without an id are ignored', () => {
    const { append } = run({ isNew: false, ready: true, loadedIds: new Set(), serverRows: [{ line_item_name: 'no id' }] });
    expect(append).not.toHaveBeenCalled();
  });

  it.each([
    ['new quote', { isNew: true, ready: true }],
    ['not ready', { isNew: false, ready: false }],
    ['no id set', { isNew: false, ready: true, loadedIds: null }],
  ])('%s -> nothing appended', (_l, p) => {
    const { append } = run({ loadedIds: new Set(), serverRows: [{ id: 'a' }], ...p });
    expect(append).not.toHaveBeenCalled();
  });

  it('a second refetch with the same rows does not append them twice', () => {
    const loaded = new Set();
    const { append, rerender } = run({ isNew: false, ready: true, loadedIds: loaded, serverRows: [{ id: 'a' }] });
    rerender({ isNew: false, ready: true, loadedIds: loaded, serverRows: [{ id: 'a' }] });
    expect(append).toHaveBeenCalledTimes(1);
  });
});
