import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { sendEmailToEach } from '../../shared/sendEmailToEach.ts';
import { validateNudge, buildSignoffNudgeEmail } from '../../shared/qaSignoff.ts';

const DEFAULT_ORIGIN = 'https://tricoast-os.com';

/**
 * Sends the reviewer a reminder about a QA sign-off that is still pending.
 * Only the test manager who submitted the request may nudge, and only while
 * the request is open. The reminder is counted on the record; a failed email
 * never loses that count and never blocks the response.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((error) => (error.status === 401 ? null : Promise.reject(error)));
    if (!user?.email) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const signoffId = body.signoff_id || body.signoffId;
    if (!signoffId) return Response.json({ error: 'signoff_id required' }, { status: 400 });

    const svc = base44.asServiceRole.entities;
    const signoff = await svc.QATestSignoff.get(signoffId).catch((error) =>
      error.status === 404 ? null : Promise.reject(error)
    );

    const check = validateNudge({ user, signoff });
    if (!check.ok) return Response.json({ error: check.error }, { status: check.status });

    const nudgeCount = Number(signoff.nudge_count || 0) + 1;
    const origin = String(req.headers.get('X-Base44-App-Url') || DEFAULT_ORIGIN).replace(/\/+$/, '');
    const { subject, html } = buildSignoffNudgeEmail({ record: signoff, origin, sentBy: user, nudgeCount });

    let emailedAt = '';
    let emailError = '';
    try {
      await sendEmailToEach(base44.asServiceRole, {
        to: signoff.approver_email,
        subject,
        body: html,
      });
      emailedAt = new Date().toISOString();
    } catch (error) {
      emailError = error?.message || 'Email could not be sent';
    }

    const updated = await svc.QATestSignoff.update(signoff.id, {
      nudge_count: nudgeCount,
      last_nudge_at: emailedAt || new Date().toISOString(),
      ...(emailError ? { email_error: emailError } : {}),
    });

    return Response.json({ signoff: updated, email_sent: !!emailedAt, email_error: emailError || null });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}