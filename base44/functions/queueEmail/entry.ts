import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { waitUntil } from 'base44:runtime';
import {
  STATUS_PENDING,
  createQueuedEmail,
  getUndoDelaySeconds,
  submitQueuedEmail,
} from '../../shared/emailQueue.ts';
import { buildReplyTo } from '../../shared/replyToAddress.ts';
import { buildSenderCc } from '../../shared/ccHelpers.ts';
import { getUserSignatureHtml } from '../../shared/userSignature.ts';
import { isKillSwitchArmed } from '../../shared/killSwitch.ts';
import { normalizeEmailList } from '../../shared/normalizeEmail.ts';

// Roles permitted to send from the per-job communications thread (scheduling
// hub, purchasing hub, PM workspace). Mirrors sendJobReply so the queue never
// becomes a way around the existing send permissions.
const ALLOWED_ROLES = new Set([
  'admin', 'sales_manager', 'scheduling', 'project_manager',
  'po_orderer', 'purchasing', 'finance', 'contract_admin', 'data_admin',
]);

const SUPPORTED_KINDS = new Set(['job_reply', 'raw']);

/**
 * Queue an outbound email behind its Undo Send window.
 *
 * The email is stored server-side and submitted to Resend only once the window
 * closes — by this function's background worker, or by the Process Queued Emails
 * sweep if the worker was interrupted. Because cancellation and submission fight
 * over the same `pending` record, exactly one of them wins: an email reported as
 * cancelled was truly never submitted.
 */
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) {
      return Response.json({ error: 'Authentication required' }, { status: 401 });
    }
    const role = String(user.role || '').toLowerCase();
    if (user.role && !ALLOWED_ROLES.has(role)) {
      return Response.json({ error: 'Your role is not permitted to send from this thread' }, { status: 403 });
    }

    const body = await req.json();
    const kind = String(body.kind || 'job_reply');
    if (!SUPPORTED_KINDS.has(kind)) {
      return Response.json({ error: `Unsupported email kind: ${kind}` }, { status: 400 });
    }

    // Global Emergency Kill Switch — halt all outbound email when armed.
    if (await isKillSwitchArmed(base44)) {
      console.warn('queueEmail blocked: emergency kill switch armed');
      return Response.json({ error: 'Emergency kill switch is armed — outbound email halted', kill_switch: true }, { status: 423 });
    }

    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    if (!RESEND_API_KEY) {
      return Response.json({ error: 'RESEND_API_KEY not configured' }, { status: 500 });
    }

    const sentByEmail = user.email || '';
    const sentByName = user.full_name || user.display_name || 'Tri Coast OS';
    const delaySeconds = await getUndoDelaySeconds(base44);

    let params;
    if (kind === 'job_reply') {
      const { quote_id, quote_number, customer_name, to, subject } = body;
      const text = body.body;
      if (!quote_id || !to || !subject || !text) {
        return Response.json({ error: 'Missing required fields: quote_id, to, subject, body' }, { status: 400 });
      }
      const recipients = normalizeEmailList(to);
      if (!recipients.length) {
        return Response.json({ error: 'No recipients' }, { status: 400 });
      }
      const signatureHtml = await getUserSignatureHtml(base44, sentByEmail, text);
      params = {
        kind,
        logType: 'general',
        toEmails: recipients.join(', '),
        ccEmails: (buildSenderCc(sentByEmail, recipients) || []).join(', '),
        fromName: sentByName,
        // Thread replies back to THIS quote's inbound address so subsequent
        // customer replies are captured against the same job.
        replyTo: buildReplyTo('quote', quote_id, sentByEmail) || sentByEmail,
        subject,
        bodyText: text,
        html: text.replace(/\n/g, '<br/>') + (signatureHtml || ''),
        quoteId: quote_id,
        quoteNumber: quote_number || '',
        customerName: customer_name || '',
        sentByEmail,
        sentByName,
        sourceFunction: 'queueEmail',
        delaySeconds,
      };
    } else {
      // Generic payload for senders that build their own body and attachments.
      const recipients = normalizeEmailList(body.to || body.recipients || []);
      if (!recipients.length) {
        return Response.json({ error: 'No recipients' }, { status: 400 });
      }
      if (!body.subject) {
        return Response.json({ error: 'Missing subject' }, { status: 400 });
      }
      params = {
        kind,
        logType: body.log_type || 'general',
        toEmails: recipients.join(', '),
        ccEmails: normalizeEmailList(body.cc || []).join(', '),
        fromName: body.from_name || sentByName,
        replyTo: body.reply_to || '',
        subject: body.subject,
        bodyText: body.body || '',
        html: body.html || '',
        attachments: Array.isArray(body.attachments) ? body.attachments.slice(0, 5) : [],
        quoteId: body.quote_id || '',
        quoteNumber: body.quote_number || '',
        customerName: body.customer_name || '',
        sentByEmail,
        sentByName,
        sourceFunction: 'queueEmail',
        delaySeconds,
      };
    }

    const record = await createQueuedEmail(base44.asServiceRole, params);

    // Submit as soon as the undo window closes, with no browser involvement, so
    // the email still goes out if the sender closes the tab or loses connection.
    // A cancellation that lands first makes the claim fail — nothing is sent.
    waitUntil((async () => {
      await new Promise((resolve) => setTimeout(resolve, record.delay_seconds * 1000 + 800));
      try {
        const fresh = await base44.asServiceRole.entities.ScheduledEmail.get(record.id);
        if (!fresh || fresh.status !== STATUS_PENDING) return;
        const armed = await isKillSwitchArmed(base44).catch(() => false);
        await submitQueuedEmail(base44.asServiceRole, fresh, { apiKey: RESEND_API_KEY, killSwitchArmed: armed });
      } catch (error) {
        console.error('queueEmail background submit failed:', error?.message || error);
      }
    })());

    return Response.json({
      success: true,
      id: record.id,
      email_log_id: record.email_log_id,
      status: record.status,
      delay_seconds: record.delay_seconds,
      scheduled_for: record.scheduled_for,
    });
  } catch (error) {
    console.error('queueEmail error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}