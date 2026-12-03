import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { cancelQueuedEmail } from '../../shared/emailQueue.ts';

/**
 * Cancel a queued email while its undo window is still open.
 *
 * Returns a decision, never a guess: `cancelled: true` means the Resend
 * submission was genuinely prevented. When the email was already submitted the
 * call answers `cancelled: false` with the real status and a plain explanation —
 * delivery cannot be recalled, and this endpoint never pretends otherwise.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) {
      return Response.json({ error: 'Authentication required' }, { status: 401 });
    }

    const { id, reason } = await req.json();
    if (!id) {
      return Response.json({ error: 'Missing queued email id' }, { status: 400 });
    }

    const result = await cancelQueuedEmail(base44.asServiceRole, {
      id,
      actorEmail: user.email || '',
      actorName: user.full_name || '',
      isAdmin: ['admin', 'data_admin'].includes(String(user.role || '').toLowerCase()),
      reason: reason || 'Undo Send',
    });

    return Response.json(result);
  } catch (error) {
    console.error('cancelQueuedEmail error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}