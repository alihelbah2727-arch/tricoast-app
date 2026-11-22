// @vitest-environment jsdom
/**
 * Modules covered: src/lib/useUndoableSend.js (with the real undoSendNotice.js).
 *
 * Finding IDs: none open in the review for this hook; behaviour pinned so the
 * Undo Send window cannot regress.
 *
 * Plain English: after "Send", an email waits on the server for its undo window.
 * The bar counts down the seconds, polls the stored record every 5 s, hands the
 * email over the moment the window closes (once only), lets the sender undo it,
 * reports the real outcome, and clears a finished notice after 9 s. It only ever
 * re-adopts the signed-in user's OWN waiting email, and never one they closed.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { cleanup } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  base44: {
    entities: { ScheduledEmail: { get: vi.fn(), filter: vi.fn() } },
    functions: { invoke: vi.fn() },
  },
  auth: { user: null },
}));
vi.mock('@/api/base44Client', () => ({ base44: mocks.base44 }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => mocks.auth }));

import useUndoableSend, {
  PHASE_IDLE, PHASE_WAITING, PHASE_SUBMITTING, PHASE_SUBMITTED, PHASE_CANCELLED, PHASE_DELIVERED, PHASE_FAILED,
} from '@/lib/useUndoableSend';
import { dismissNotice } from '@/lib/undoSendNotice';

const { invoke } = mocks.base44.functions;
const SE = mocks.base44.entities.ScheduledEmail;
const T0 = new Date('2026-11-21T15:00:00Z').getTime();
let server; // what the stored record currently says
let seq = 0;

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  mocks.auth.user = { email: 'Rep@Example.test' };
  server = null;
  SE.get.mockImplementation(async () => server);
  SE.filter.mockResolvedValue([]);
  invoke.mockImplementation(async (name, body) => {
    if (name === 'queueEmail') {
      seq += 1;
      server = { id: `e${seq}`, status: 'pending', scheduled_for: new Date(T0 + 10_000).toISOString(), delay_seconds: 10 };
      return { data: { ...server } };
    }
    if (name === 'submitQueuedEmailNow') return { data: { ok: true } };
    if (name === 'cancelQueuedEmail') return { data: { cancelled: true, record: { cancelled_reason: body.reason } } };
    return { data: {} };
  });
});
afterEach(() => vi.useRealTimers());

const flush = async (ms = 0) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };

describe('useUndoableSend', () => {
  it('queue → waiting countdown → handed over exactly once at 0 s → sent → notice clears after 9 s', async () => {
    const { result } = renderHook(() => useUndoableSend({ autoAttach: false }));
    expect(result.current.phase).toBe(PHASE_IDLE);
    await act(async () => { await result.current.queue({ to: 'cust@example.test', subject: 'Your quote', body: 'Hi' }); });
    expect(invoke).toHaveBeenCalledWith('queueEmail', { to: 'cust@example.test', subject: 'Your quote', body: 'Hi' });
    expect(result.current.phase).toBe(PHASE_WAITING);
    expect(result.current.secondsLeft).toBe(10);
    expect(result.current.pending).toMatchObject({ to_emails: 'cust@example.test', subject: 'Your quote', body_text: 'Hi' });

    await flush(4000);
    expect(result.current.secondsLeft).toBe(6);
    expect(SE.get).toHaveBeenCalledWith(server.id);

    await flush(6000);
    expect(result.current.secondsLeft).toBe(0);
    expect(result.current.phase).toBe(PHASE_SUBMITTING);
    const submits = () => invoke.mock.calls.filter((c) => c[0] === 'submitQueuedEmailNow');
    expect(submits()).toEqual([['submitQueuedEmailNow', { id: server.id }]]);

    server = { ...server, status: 'sent' };
    await flush(5000);
    expect(result.current.phase).toBe(PHASE_SUBMITTED);
    expect(submits()).toHaveLength(1);

    await flush(9000);
    expect(result.current.phase).toBe(PHASE_IDLE);
    expect(result.current.pending).toBe(null);
  });

  it('undo inside the window cancels it and reports cancelled', async () => {
    const { result } = renderHook(() => useUndoableSend({ autoAttach: false }));
    await act(async () => { await result.current.queue({ to: 'c@x.test', subject: 's', body: 'b' }); });
    let res;
    await act(async () => { res = await result.current.cancel(); });
    expect(invoke).toHaveBeenCalledWith('cancelQueuedEmail', { id: server.id, reason: 'Undo Send' });
    expect(res.cancelled).toBe(true);
    expect(result.current.phase).toBe(PHASE_CANCELLED);
    expect(result.current.pending).toMatchObject({ status: 'cancelled', cancelled_reason: 'Undo Send' });
    act(() => result.current.dismiss());
    expect(result.current.phase).toBe(PHASE_IDLE);
  });

  it('too-late undo: the server status is shown instead (sending → submitting)', async () => {
    const { result } = renderHook(() => useUndoableSend({ autoAttach: false }));
    await act(async () => { await result.current.queue({ to: 'c@x.test' }); });
    // The window has just closed: the stored record is already being sent.
    invoke.mockImplementation(async (n) => {
      if (n === 'cancelQueuedEmail') { server = { ...server, status: 'sending' }; return { data: { cancelled: false, status: 'sending', reason: 'too_late' } }; }
      return { data: {} };
    });
    let res;
    await act(async () => { res = await result.current.cancel('Changed mind'); });
    expect(res).toMatchObject({ cancelled: false, reason: 'too_late' });
    expect(result.current.phase).toBe(PHASE_SUBMITTING);
  });

  it('cancel with nothing pending, and server errors on queue/cancel, are reported', async () => {
    const { result } = renderHook(() => useUndoableSend({ autoAttach: false }));
    expect(await result.current.cancel()).toMatchObject({ cancelled: false, reason: 'nothing_pending' });
    invoke.mockResolvedValueOnce({ data: { error: 'Recipient blocked' } });
    await act(async () => { await expect(result.current.queue({ to: 'x@x.test' })).rejects.toThrow('Recipient blocked'); });
    expect(result.current.busy).toBe(false);
    expect(result.current.phase).toBe(PHASE_IDLE);
  });

  it('attach adopts a backend-queued record; delivered/failed outcomes map to their phases', async () => {
    const { result } = renderHook(() => useUndoableSend({ autoAttach: false }));
    act(() => result.current.attach({ id: 'ext-1', status: 'delivered' }));
    expect(result.current.phase).toBe(PHASE_DELIVERED);
    expect(result.current.pending).toMatchObject({ to_emails: '', subject: '', body_text: '' });
    act(() => result.current.attach({ id: 'ext-2', status: 'failed' }));
    expect(result.current.phase).toBe(PHASE_FAILED);
    act(() => result.current.attach(null));
    expect(result.current.pending.id).toBe('ext-2');
    dismissNotice('ext-closed');
    act(() => result.current.attach({ id: 'ext-closed', status: 'pending' }));
    expect(result.current.pending.id).toBe('ext-2');
  });

  it('re-attaches only the signed-in user\'s own waiting send, of an allowed kind, not one already closed', async () => {
    dismissNotice('w-closed');
    SE.filter.mockResolvedValue({ items: [
      { id: 'w-closed', sent_by_email: 'rep@example.test', kind: 'quote', status: 'pending' },
      { id: 'w-other', sent_by_email: 'someone@example.test', kind: 'quote', status: 'pending' },
      { id: 'w-po', sent_by_email: 'rep@example.test', kind: 'po', status: 'pending' },
      { id: 'w-mine', sent_by_email: 'REP@example.test', kind: 'quote', status: 'pending', scheduled_for: new Date(T0 + 3000).toISOString() },
    ] });
    server = { id: 'w-mine', status: 'pending', scheduled_for: new Date(T0 + 3000).toISOString() };
    const { result } = renderHook(() => useUndoableSend({ excludeKinds: ['po'] }));
    await flush(0);
    expect(SE.filter).toHaveBeenCalledWith({ status: 'pending' }, '-created_date', 5);
    expect(result.current.pending.id).toBe('w-mine');
    expect(result.current.secondsLeft).toBe(3);
  });

  it('no signed-in user: never looks for a waiting send', async () => {
    mocks.auth.user = null;
    renderHook(() => useUndoableSend());
    await flush(0);
    expect(SE.filter).not.toHaveBeenCalled();
  });

  it('a failed poll is retried on the next tick without losing the notice', async () => {
    const { result } = renderHook(() => useUndoableSend({ autoAttach: false }));
    await act(async () => { await result.current.queue({ to: 'c@x.test' }); });
    SE.get.mockRejectedValueOnce(new Error('network'));
    await flush(5000);
    expect(result.current.phase).toBe(PHASE_WAITING);
  });
});
