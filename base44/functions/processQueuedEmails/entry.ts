import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { processQueuedBatch } from '../../shared/emailQueue.ts';
import { isKillSwitchArmed } from '../../shared/killSwitch.ts';

/**
 * Safety net for the Undo Send queue (called by the Process Queued Emails
 * workflow every 5 minutes).
 *
 * The normal path submits a queued email from queueEmail's own background worker
 * the moment its undo window closes. This sweep exists for the case where that
 * worker is interrupted: it submits anything still waiting past its window, and
 * closes out claims whose submitter disappeared. An interrupted claim is marked
 * failed rather than resent, so an unknown delivery state can never turn into a
 * duplicate email.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (String(user.role || '').toLowerCase() !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (await isKillSwitchArmed(base44)) {
      console.warn('processQueuedEmails halted: emergency kill switch armed');
      return Response.json({ ok: true, halted: 'kill_switch_armed' });
    }

    const body = await req.json().catch(() => ({}));
    const limit = Number(body?.limit) || 20;
    const apiKey = Deno.env.get('RESEND_API_KEY');

    const results = await processQueuedBatch(base44.asServiceRole, { apiKey, limit });
    return Response.json({ ok: true, ...results, run_at: new Date().toISOString() });
  } catch (error) {
    console.error('processQueuedEmails error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}