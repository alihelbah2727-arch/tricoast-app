// @vitest-environment jsdom
/**
 * Modules covered: src/lib/VisualEditAgent.jsx
 *
 * Finding IDs: NEW-G8-4 (observation: the message listener accepts commands
 * from any origin — the origin check is commented out). Note: nothing in src/
 * imports this component (the Base44 vite plugin ships its own visual-edit
 * agent), so it is currently dead code; these tests pin its protocol in case it
 * is ever mounted.
 *
 * Plain English: the Base44 editor's in-page helper. The parent window toggles
 * "visual edit" mode; then hovering a tagged element draws an outline, clicking
 * it selects it and reports it to the parent, and the parent can push new
 * Tailwind classes (merged, or replaced for a revert) or new text into it.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act, cleanup } from '@testing-library/react';
import VisualEditAgent from '@/lib/VisualEditAgent';

let posted;
const send = (type, data, origin = 'https://editor.example.test') => act(() => {
  window.dispatchEvent(new MessageEvent('message', { data: { type, data }, origin }));
});
const types = () => posted.map((m) => m.type);
const overlays = () => [...document.body.children].filter((el) => el.style && el.style.zIndex === '9999');

beforeEach(() => {
  vi.useFakeTimers();
  posted = [];
  vi.spyOn(window.parent, 'postMessage').mockImplementation((msg) => { posted.push(msg); });
  document.body.innerHTML = `
    <div id="card" data-source-location="Card.jsx:10" class="p-2 text-sm">Total $1,000.00</div>
    <div id="card2" data-source-location="Card.jsx:10" class="p-2">Second</div>
    <span id="legacy" data-linenumber="7" data-filename="Old.jsx">Old</span>
    <svg><path id="p"></path></svg>
    <p id="plain">untagged</p>`;
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); document.body.innerHTML = ''; document.body.style.cursor = ''; });

const mount = () => render(<VisualEditAgent />, { container: document.body.appendChild(document.createElement('div')) });

describe('VisualEditAgent', () => {
  it('announces itself and tags legacy line-numbered elements with a visual selector id', () => {
    mount();
    expect(types()).toContain('visual-edit-agent-ready');
    expect(document.getElementById('legacy').dataset.visualSelectorId).toBe('visual-id-Old.jsx-7-0');
  });

  it('edit mode off: hovering and clicking do nothing', () => {
    mount();
    document.getElementById('card').dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    document.getElementById('card').click();
    expect(overlays()).toHaveLength(0);
    expect(types()).not.toContain('element-selected');
  });

  it('edit mode on: hover outlines every element sharing the id; click selects and reports it', () => {
    mount();
    send('toggle-visual-edit-mode', { enabled: true });
    expect(document.body.style.cursor).toBe('crosshair');
    act(() => { document.getElementById('card').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); });
    expect(overlays()).toHaveLength(2);
    expect(overlays()[0].querySelector('div').textContent).toBe('div');
    act(() => { document.getElementById('card').dispatchEvent(new MouseEvent('mouseout', { bubbles: true })); });
    expect(overlays()).toHaveLength(0);

    act(() => { document.getElementById('card').click(); });
    const sel = posted.find((m) => m.type === 'element-selected');
    expect(sel).toMatchObject({ tagName: 'DIV', classes: 'p-2 text-sm', visualSelectorId: 'Card.jsx:10', dataSourceLocation: 'Card.jsx:10', isDynamicContent: false });
    expect(sel.position).toMatchObject({ width: 0, height: 0, centerX: 0 });
    expect(overlays()).toHaveLength(2); // selected outlines

    // Hovering the already-selected element adds no hover outline.
    act(() => { document.getElementById('card').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); });
    expect(overlays()).toHaveLength(2);

    send('request-element-position');
    expect(posted.at(-1)).toMatchObject({ type: 'element-position-update', visualSelectorId: 'Card.jsx:10', isInViewport: false });

    send('unselect-element');
    expect(overlays()).toHaveLength(0);
    send('toggle-visual-edit-mode', { enabled: false });
    expect(document.body.style.cursor).toBe('default');
  });

  it('untagged elements and SVG paths are ignored', () => {
    mount();
    send('toggle-visual-edit-mode', { enabled: true });
    act(() => { document.getElementById('plain').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); });
    act(() => { document.getElementById('p').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); });
    act(() => { document.getElementById('plain').click(); });
    expect(overlays()).toHaveLength(0);
    expect(types()).not.toContain('element-selected');
  });

  it('update-classes merges with tailwind-merge (p-4 replaces p-2); replace:true overwrites; update-content sets text', () => {
    mount();
    send('update-classes', { visualSelectorId: 'Card.jsx:10', classes: 'p-4 font-bold' });
    expect(document.getElementById('card').className).toBe('text-sm p-4 font-bold');
    expect(document.getElementById('card2').className).toBe('p-4 font-bold');
    send('update-classes', { visualSelectorId: 'Card.jsx:10', classes: 'p-2', replace: true });
    expect(document.getElementById('card').className).toBe('p-2');
    send('update-content', { visualSelectorId: 'Card.jsx:10', content: 'Changed' });
    expect(document.getElementById('card').innerText).toBe('Changed');
    act(() => { vi.advanceTimersByTime(100); });
    // Unknown id and malformed messages are ignored (malformed ones only warn).
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    send('update-classes', { visualSelectorId: 'nope', classes: 'x' });
    send('update-classes', {});
    send('update-content', {});
    send('something-else', {});
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('an open dropdown in the editor: hover is suppressed and a click asks the parent to close dropdowns', () => {
    mount();
    send('toggle-visual-edit-mode', { enabled: true });
    send('dropdown-state', { isOpen: true });
    act(() => { document.getElementById('card').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); });
    expect(overlays()).toHaveLength(0);
    act(() => { document.getElementById('card').click(); });
    expect(types()).toContain('close-dropdowns');
    expect(types()).not.toContain('element-selected');
    send('dropdown-state', { isOpen: false });
    send('popover-drag-state', { isDragging: true });
    act(() => { document.getElementById('card').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); });
    expect(overlays()).toHaveLength(0);
  });

  it('unmount removes its listeners', () => {
    const { unmount } = mount();
    unmount();
    send('update-content', { visualSelectorId: 'Card.jsx:10', content: 'After unmount' });
    expect(document.getElementById('card').innerText).not.toBe('After unmount');
  });

  describe('CURRENT BEHAVIOUR — NEW-G8-4 observation: no origin check on editor commands', () => {
    it('a message from any origin can rewrite on-screen text', () => {
      mount();
      send('update-content', { visualSelectorId: 'Card.jsx:10', content: 'Total $1.00' }, 'https://attacker.example');
      expect(document.getElementById('card').innerText).toBe('Total $1.00');
    });
  });
});
