import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import {
  STATUS_PENDING,
  claimQueuedEmail,
  makeClaimToken,
  recallBlockedMessage,
  submitQueuedEmail,
} from '../../shared/emailQueue.ts';
import { isKillSwitchArmed } from '../../shared/killSwitch.ts';

/**
 * Submit a queued email whose undo window has closed.
 *
 * The sender's own session calls this the moment the countdown reaches zero, so
 * an email goes out on time instead of waiting for the safety-net sweep. It is
 * safe by construction: the window is enforced server-side (an early call is
 * refused, never submitted), the claim allows exactly one submitter, and a
 * cancellation that got there first wins. It is also the recovery path when a
 * sender reopens a tab whose window has already closed.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) {
      return Response.json({ error: 'Authentication required' }, { status: 401 });
    }

    const { id } = await req.json();
    if (!id) {
      return Response.json({ error: 'Missing queued email id' }, { status: 400 });
    }

    const record = await base44.asServiceRole.entities.ScheduledEmail.get(id).catch(() => null);
    if (!record) {
      return Response.json({ error: 'That queued email no longer exists.' }, { status: 404 });
    }

    const isAdmin = String(user.role || '').toLowerCase() === 'admin';
    if (!isAdmin && String(record.sent_by_email || '').toLowerCase() !== String(user.email || '').toLowerCase()) {
      return Response.json({ error: 'Only the person who sent this email (or an admin) can submit it.' }, { status: 403 });
    }

    if (record.status !== STATUS_PENDING) {
      return Response.json({ submitted: false, status: record.status, message: recallBlockedMessage(record.status) });
    }

    // The undo window is the whole point — never submit before it closes.
    if (Date.parse(record.scheduled_for) > Date.now()) {
      return Response.json({
        submitted: false,
        status: STATUS_PENDING,
        reason: 'undo_window_open',
        message: 'The undo window is still open, so this email is still cancellable.',
      });
    }

    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    const killSwitchArmed = await isKillSwitchArmed(base44).catch(() => false);

    const claimed = await claimQueuedEmail(base44.asServiceRole, record, makeClaimToken());
    if (!claimed) {
      const fresh = await base44.asServiceRole.entities.ScheduledEmail.get(id).catch(() => null);
      return Response.json({
        submitted: false,
        status: fresh?.status || 'unknown',
        message: 'This email was already submitted or cancelled by someone else.',
      });
    }

    const outcome = await submitQueuedEmail(base44.asServiceRole, claimed, { apiKey: RESEND_API_KEY, killSwitchArmed });
    return Response.json({
      submitted: outcome.status === 'sent',
      status: outcome.status,
      error: outcome.error || null,
    });
  } catch (error) {
    console.error('submitQueuedEmailNow error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}