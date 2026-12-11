import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { dismissNotice, isNoticeDismissed, pickWaitingSend } from '@/lib/undoSendNotice';

/**
 * Undo Send client state.
 *
 * The queued email lives on the server (ScheduledEmail), so this hook is only a
 * view of it: it shows the countdown, offers the undo, and follows the record to
 * its real outcome. Because the record is the source of truth, a refresh or a
 * closed tab changes nothing — the email still sends when its window closes, and
 * the undo still cancels it if it is genuinely still waiting.
 */

export const PHASE_IDLE = 'idle';
export const PHASE_WAITING = 'waiting';
export const PHASE_SUBMITTING = 'submitting';
export const PHASE_SUBMITTED = 'submitted';
export const PHASE_DELIVERED = 'delivered';
export const PHASE_CANCELLED = 'cancelled';
export const PHASE_FAILED = 'failed';

const NOTICE_MS = 9000;
// Safety net only: the queued record's own events drive the bar, so this slow
// poll just covers a missed event. It stops as soon as the send is terminal.
const POLL_MS = 30000;

const isTerminal = (status) => ['sent', 'delivered', 'cancelled', 'failed'].includes(status);

export default function useUndoableSend({ autoAttach = true, excludeKinds = [] } = {}) {
  const { user } = useAuth();
  const ownEmail = String(user?.email || '').toLowerCase();
  const [pending, setPending] = useState(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [justCancelled, setJustCancelled] = useState(false);
  const timerRef = useRef(null);
  const submittedRef = useRef(null);

  // Countdown to the end of the undo window.
  useEffect(() => {
    if (!pending?.scheduled_for) return undefined;
    const tick = () => {
      const ms = new Date(pending.scheduled_for).getTime() - Date.now();
      setSecondsLeft(Math.max(0, Math.ceil(ms / 1000)));
    };
    tick();
    timerRef.current = setInterval(tick, 1000);
    return () => clearInterval(timerRef.current);
  }, [pending?.scheduled_for, pending?.id]);

  // Follow the record until it leaves the queue, so the bar reports the real outcome.
  // The queue record is written on the server, so its own events carry the change;
  // a slow safety poll covers a missed event, and both stop once the send is terminal.
  useEffect(() => {
    if (!pending?.id || isTerminal(pending.status)) return undefined;
    const id = pending.id;
    let alive = true;
    const apply = (record) => {
      if (!alive || !record) return;
      setPending((prev) => (prev ? { ...prev, ...record } : record));
    };
    const poll = async () => {
      try {
        const record = await base44.entities.ScheduledEmail.get(id);
        apply(record);
      } catch (_) {
        /* transient — the next poll retries */
      }
    };
    const unsubscribe = base44.entities.ScheduledEmail.subscribe((event) => {
      if (event?.type === 'delete') return;
      if (event?.data?.id !== id) return;
      apply(event.data);
    });
    const interval = setInterval(poll, POLL_MS);
    poll();
    return () => {
      alive = false;
      unsubscribe?.();
      clearInterval(interval);
    };
  }, [pending?.id, pending?.status]);

  // Reattach to a waiting email after a refresh or a new session. Only the signed-in
  // user's OWN queued send is adopted: showing a bar for somebody else's email would
  // offer an undo this viewer has no business offering. And an email the caller has
  // already attached always wins, so a slow lookup (or one that started before the
  // send) can never replace the email that was just queued.
  // The kinds list arrives as a fresh array on every render, so it is keyed by value:
  // a re-render must never re-run this lookup, or a dismissed notice would be adopted
  // again the moment the sender closes it.
  const excludeKey = excludeKinds.join('|');
  useEffect(() => {
    if (!ownEmail) return undefined;
    let alive = true;
    const excluded = excludeKey ? excludeKey.split('|') : [];
    (async () => {
      try {
        if (!autoAttach) return;
        const rows = await base44.entities.ScheduledEmail.filter({ status: 'pending' }, '-created_date', 5);
        const latest = pickWaitingSend(rows, { excludeKinds: excluded, ownEmail });
        if (alive && latest) setPending((prev) => prev || latest);
      } catch (_) {
        /* no waiting email, or not permitted — nothing to show */
      }
    })();
    return () => { alive = false; };
  }, [autoAttach, ownEmail, excludeKey]);

  const phase = useMemo(() => {
    if (justCancelled) return PHASE_CANCELLED;
    if (!pending) return PHASE_IDLE;
    if (pending.status === 'delivered') return PHASE_DELIVERED;
    if (pending.status === 'sent') return PHASE_SUBMITTED;
    if (pending.status === 'sending') return PHASE_SUBMITTING;
    if (pending.status === 'cancelled') return PHASE_CANCELLED;
    if (pending.status === 'failed') return PHASE_FAILED;
    return secondsLeft > 0 ? PHASE_WAITING : PHASE_SUBMITTING;
  }, [pending, secondsLeft, justCancelled]);

  // When the window closes, the sender's own session hands the email over, so it
  // goes out on time rather than waiting for the 5-minute safety-net sweep. The
  // server refuses early submissions, and the claim makes duplicates impossible.
  useEffect(() => {
    if (!pending?.id || pending.status !== 'pending' || secondsLeft > 0) return;
    if (submittedRef.current === pending.id) return;
    submittedRef.current = pending.id;
    (async () => {
      try {
        await base44.functions.invoke('submitQueuedEmailNow', { id: pending.id });
      } catch (_) {
        /* the sweep is the backstop — the email still goes out */
      }
    })();
  }, [pending?.id, pending?.status, secondsLeft]);

  const dismiss = useCallback(() => {
    dismissNotice(pending?.id);
    setPending(null);
    setJustCancelled(false);
    setSecondsLeft(0);
  }, [pending?.id]);

  // A finished notice clears itself shortly after it appears.
  useEffect(() => {
    if (phase === PHASE_WAITING || phase === PHASE_SUBMITTING || phase === PHASE_IDLE) return undefined;
    const timeout = setTimeout(dismiss, NOTICE_MS);
    return () => clearTimeout(timeout);
  }, [phase, dismiss]);

  /** Queue an email behind its undo window. */
  const queue = useCallback(async (payload) => {
    setBusy(true);
    setJustCancelled(false);
    try {
      const res = await base44.functions.invoke('queueEmail', payload);
      const data = res?.data || {};
      if (data.error) throw new Error(data.error);
      setPending({
        id: data.id,
        status: data.status || 'pending',
        delay_seconds: data.delay_seconds,
        scheduled_for: data.scheduled_for,
        to_emails: payload.to,
        subject: payload.subject,
        body_text: payload.body,
      });
      return data;
    } finally {
      setBusy(false);
    }
  }, []);

  /**
   * Adopt an email another flow has already queued (a send driven by a backend
   * function rather than through `queue`). The stored record stays authoritative,
   * so the countdown, the undo and the outcome behave exactly the same.
   */
  const attach = useCallback((record) => {
    if (!record?.id || isNoticeDismissed(record.id)) return;
    setJustCancelled(false);
    submittedRef.current = null;
    setPending({
      id: record.id,
      status: record.status || 'pending',
      delay_seconds: record.delay_seconds,
      scheduled_for: record.scheduled_for,
      to_emails: record.to_emails || '',
      subject: record.subject || '',
      body_text: record.body_text || '',
    });
  }, []);

  /**
   * Undo the send. Returns the server's decision — `cancelled: true` only when the
   * submission was genuinely prevented; otherwise it carries the reason to show.
   */
  const cancel = useCallback(async (reason = 'Undo Send') => {
    if (!pending?.id) return { cancelled: false, reason: 'nothing_pending', message: 'There is no email waiting to send.' };
    setBusy(true);
    try {
      const res = await base44.functions.invoke('cancelQueuedEmail', { id: pending.id, reason });
      const data = res?.data || {};
      if (data.error) throw new Error(data.error);
      if (data.cancelled) {
        setJustCancelled(true);
        setPending((prev) => (prev ? { ...prev, ...(data.record || {}), status: 'cancelled' } : prev));
      } else if (data.status) {
        setPending((prev) => (prev ? { ...prev, status: data.status } : prev));
      }
      return data;
    } finally {
      setBusy(false);
    }
  }, [pending?.id]);

  return { phase, pending, secondsLeft, busy, queue, attach, cancel, dismiss };
}