import { Loader2, Undo2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PHASE_DELIVERED, PHASE_FAILED, PHASE_SUBMITTED, PHASE_SUBMITTING, PHASE_WAITING } from '@/lib/useUndoableSend';

/**
 * The Undo Send bar: shown while an email waits out its window, and after it has
 * been submitted or delivered. Once the email is on its way the undo control is
 * gone for good — nothing here pretends an email can be recalled after delivery.
 */
export default function UndoSendBar({ phase, secondsLeft = 0, recipient = '', busy = false, onUndo, onDismiss }) {
  if (phase === 'idle' || phase === 'cancelled') return null;

  const waiting = phase === PHASE_WAITING;
  const progress = waiting ? Math.max(0, Math.min(100, 100 - (secondsLeft / 60) * 100)) : 100;

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[70] w-[min(30rem,calc(100vw-2rem))]">
      <div className="rounded-xl border bg-card shadow-lg overflow-hidden">
        <div className="flex items-center gap-3 p-3">
          <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
            {waiting ? <Undo2 className="w-4 h-4 text-primary" /> : <Loader2 className="w-4 h-4 text-muted-foreground animate-spin" />}
          </div>
          <div className="flex-1 min-w-0">
            {waiting ? (
              <p className="text-sm font-medium">
                Sending{recipient ? ` to ${recipient}` : ''} in <span className="tabular-nums">{secondsLeft}s</span>
              </p>
            ) : phase === PHASE_SUBMITTING ? (
              <p className="text-sm font-medium">Submitting — the undo window has closed</p>
            ) : phase === PHASE_SUBMITTED ? (
              <p className="text-sm font-medium">Email submitted to the mail provider</p>
            ) : phase === PHASE_DELIVERED ? (
              <p className="text-sm font-medium">Email delivered</p>
            ) : (
              <p className="text-sm font-medium">Send failed</p>
            )}
            <p className="text-xs text-muted-foreground truncate">
              {waiting
                ? 'You can still cancel it — nothing has been sent yet'
                : phase === PHASE_FAILED
                  ? 'The email did not reach the provider, so nobody received it'
                  : 'Submitted emails cannot be recalled'}
            </p>
          </div>
          {waiting ? (
            <Button size="sm" onClick={onUndo} disabled={busy}>Undo send</Button>
          ) : (
            <Button size="sm" variant="outline" onClick={onDismiss} disabled={busy}>Done</Button>
          )}
          <button onClick={onDismiss} className="text-muted-foreground hover:text-foreground shrink-0" aria-label="Dismiss">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="h-1 bg-muted">
          <div className="h-1 bg-primary transition-[width] duration-1000 ease-linear" style={{ width: `${progress}%` }} />
        </div>
      </div>
    </div>
  );
}