import { describe, it, expect } from 'vitest';
import { dismissNotice, isNoticeDismissed, pickWaitingSend } from '../src/lib/undoSendNotice.js';

/**
 * Regression tests for the Undo Send notice.
 *
 * The behaviour under test is what the sender experiences after a send: the notice
 * they close with Done or X must actually go away and stay away, while an email that
 * is genuinely still waiting (a fresh page load) is still shown, and somebody else's
 * queued send is never offered to this viewer.
 */

const row = (over = {}) => ({
  id: 'se-1',
  kind: 'quote',
  status: 'pending',
  sent_by_email: 'rep@tricoast.com',
  ...over,
});

const ME = 'rep@tricoast.com';

describe('Undo Send notice adoption', () => {
  it('adopts the signed-in user\'s own waiting send', () => {
    const picked = pickWaitingSend([row()], { excludeKinds: ['contract'], ownEmail: ME });
    expect(picked?.id).toBe('se-1');
  });

  it('ignores another person\'s send and kinds this bar does not own', () => {
    const rows = [
      row({ id: 'se-other', sent_by_email: 'someone@tricoast.com' }),
      row({ id: 'se-contract', kind: 'contract' }),
      row({ id: 'se-mine' }),
    ];
    const picked = pickWaitingSend(rows, { excludeKinds: ['contract'], ownEmail: ME });
    expect(picked?.id).toBe('se-mine');
  });

  it('reads a paged result as well as a plain array', () => {
    expect(pickWaitingSend({ items: [row({ id: 'se-page' })] }, { ownEmail: ME })?.id).toBe('se-page');
    expect(pickWaitingSend(null, { ownEmail: ME })).toBeNull();
  });

  it('stops showing a send the sender closed with Done or X', () => {
    dismissNotice('se-closed');
    expect(isNoticeDismissed('se-closed')).toBe(true);
    expect(pickWaitingSend([row({ id: 'se-closed' })], { ownEmail: ME })).toBeNull();
  });

  it('still shows a different send after one was dismissed', () => {
    dismissNotice('se-first');
    const picked = pickWaitingSend(
      [row({ id: 'se-first' }), row({ id: 'se-second' })],
      { ownEmail: ME }
    );
    expect(picked?.id).toBe('se-second');
  });

  it('is harmless with nothing to dismiss', () => {
    dismissNotice(undefined);
    expect(isNoticeDismissed(undefined)).toBe(false);
  });
});