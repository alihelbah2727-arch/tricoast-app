import { waitUntil } from 'base44:runtime';
import { STATUS_PENDING, createQueuedEmail, getUndoDelaySeconds, submitQueuedEmail } from './emailQueue.ts';
import { isKillSwitchArmed } from './killSwitch.ts';

/**
 * Put a sender function's email behind its Undo Send window.
 *
 * The function queues itself and stops. When the window closes, the queue replays
 * the very same request with the claim it holds, and that replay performs the real
 * send. Everything the send would have done — build the document, submit it, text
 * the link, stamp the job as sent — therefore waits too, so an undo really does
 * stop all of it rather than only the email.
 *
 * Returns { body, status } for the caller to return to its own caller.
 */
export async function queueDeferredSend(base44, {
  functionName,
  kind,
  body,
  user,
  toEmails,
  ccEmails = '',
  subject,
  replyTo = '',
  fromName = '',
  quoteId = '',
  quoteNumber = '',
  customerName = '',
  logType = 'general',
  logDetails = '',
  bodyText = '',
  pdfUrl = undefined,
} = {}) {
  if (await isKillSwitchArmed(base44)) {
    console.warn(`${functionName} blocked: emergency kill switch armed`);
    return {
      body: { error: 'Emergency kill switch is armed — outbound email halted', kill_switch: true },
      status: 423,
    };
  }

  const delaySeconds = await getUndoDelaySeconds(base44);
  const record = await createQueuedEmail(base44.asServiceRole, {
    kind,
    logType,
    toEmails,
    ccEmails,
    fromName: fromName || user?.full_name || 'Tri Coast OS',
    replyTo,
    subject,
    bodyText,
    html: '',
    quoteId,
    quoteNumber,
    customerName,
    sentByEmail: user?.email || '',
    sentByName: user?.full_name || '',
    sourceFunction: functionName,
    deferFunction: functionName,
    deferPayload: body,
    logDetails,
    pdfUrl,
    delaySeconds,
  });

  // Hand the email over as soon as the window closes, with no browser involved, so
  // it still goes out if the sender closes the tab. A cancellation that lands first
  // takes the claim away, and the replay then refuses to do anything at all.
  const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') || '';
  waitUntil((async () => {
    await new Promise((resolve) => setTimeout(resolve, record.delay_seconds * 1000 + 800));
    try {
      const fresh = await base44.asServiceRole.entities.ScheduledEmail.get(record.id);
      if (!fresh || fresh.status !== STATUS_PENDING) return;
      const armed = await isKillSwitchArmed(base44).catch(() => false);
      await submitQueuedEmail(base44.asServiceRole, fresh, { apiKey: RESEND_API_KEY, killSwitchArmed: armed });
    } catch (error) {
      console.error('queueDeferredSend background submit failed:', error?.message || error);
    }
  })());

  return {
    body: {
      success: true,
      queued: true,
      id: record.id,
      scheduled_email_id: record.id,
      email_log_id: record.email_log_id,
      status: record.status,
      delay_seconds: record.delay_seconds,
      scheduled_for: record.scheduled_for,
    },
    status: 200,
  };
}