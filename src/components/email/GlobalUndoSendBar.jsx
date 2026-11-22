import React, { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import useUndoableSend from '@/lib/useUndoableSend';
import UndoSendBar from '@/components/email/UndoSendBar';

const KIND_LABELS = {
  contract: 'Contract',
  purchase_order: 'Purchase order',
  scope: 'Scope of work',
};

/**
 * The app-wide Undo Send bar.
 *
 * Every screen that sends an email queues it behind the same undo window, and the
 * queue record is the same wherever it was sent from — so the countdown and the Undo
 * are mounted once here rather than per screen, and they follow the email across
 * navigation. Quote and job-reply sends keep their own bar (they restore the message
 * as an editable draft), so those kinds are left to them.
 */
export default function GlobalUndoSendBar() {
  const { user } = useAuth();
  const ownEmail = String(user?.email || '').toLowerCase();
  const undo = useUndoableSend({ excludeKinds: ['quote', 'job_reply'] });
  const attachRef = useRef(undo.attach);
  attachRef.current = undo.attach;

  // A send from any screen appears here as soon as its queue record is created —
  // no polling, and only the signed-in user's own sends are picked up.
  useEffect(() => {
    if (!ownEmail) return undefined;
    const unsubscribe = base44.entities.ScheduledEmail.subscribe((event) => {
      const record = event?.data;
      if (event?.type !== 'create' || !record?.id) return;
      if (String(record.sent_by_email || '').toLowerCase() !== ownEmail) return;
      if (record.status !== 'pending') return;
      if (['quote', 'job_reply'].includes(record.kind)) return;
      attachRef.current(record);
    });
    return unsubscribe;
  }, [ownEmail]);

  const label = KIND_LABELS[undo.pending?.kind] || 'Email';

  const handleUndo = async () => {
    const result = await undo.cancel('Undo Send');
    if (result?.cancelled) {
      toast.success(`${label} cancelled`, {
        description: 'It was never submitted, so the recipient did not receive it.',
      });
    } else {
      toast.error('Could not cancel', {
        description: result?.message || 'This email has already been submitted.',
      });
    }
  };

  return (
    <UndoSendBar
      phase={undo.phase}
      secondsLeft={undo.secondsLeft}
      recipient={undo.pending?.to_emails || ''}
      busy={undo.busy}
      onUndo={handleUndo}
      onDismiss={undo.dismiss}
    />
  );
}