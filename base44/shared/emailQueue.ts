import { normalizeEmailList } from './normalizeEmail.ts';
import { applyPostSendMarks } from './postSendMarks.ts';

/**
 * Undo Send / Email Recall queue.
 *
 * Every outbound email that waits out an undo window is stored server-side as a
 * ScheduledEmail record, so the countdown, the cancellation and the delivery
 * status all survive a page refresh, a closed tab or the sender walking away.
 * The record — not the browser — is the source of truth for a send:
 *
 *   pending ──claim──▶ sending ──▶ sent ──webhook──▶ delivered
 *      │                   │
 *      └──cancel──▶ cancelled                  └──▶ failed (retries exhausted)
 *
 * The rule this module exists to protect: an email is only ever reported as
 * cancelled when the Resend submission was genuinely prevented. Cancellation
 * flips the record out of `pending` with a conditional update, and the
 * submitter only sends after winning a claim on exactly the same state. Whoever
 * moves the record first wins; the loser is told delivery has already started.
 * A claim that is interrupted is closed as failed WITHOUT being resent, because
 * an unknown delivery state must never become a duplicate email.
 */

export const STATUS_PENDING = 'pending';
export const STATUS_SENDING = 'sending';
export const STATUS_SENT = 'sent';
export const STATUS_DELIVERED = 'delivered';
export const STATUS_CANCELLED = 'cancelled';
export const STATUS_FAILED = 'failed';

/** Undo window bounds the settings control is clamped to (seconds). */
export const MIN_UNDO_SECONDS = 30;
export const MAX_UNDO_SECONDS = 60;
export const DEFAULT_UNDO_SECONDS = 45;
export const EMAIL_UNDO_SETTING_KEY = 'email_undo_delay_seconds';
export const RESEND_ENDPOINT = 'https://api.resend.com/emails';

/** Failed submissions are retried this many times before the send is marked failed. */
export const MAX_SEND_ATTEMPTS = 3;
/** Delay before a failed submission may be retried (its undo window reopens — nothing was delivered). */
export const RETRY_BACKOFF_MS = 20_000;
/** A claim older than this is closed as failed; it is never auto-resent (duplicate safety). */
export const STALE_CLAIM_MS = 3 * 60 * 1000;

export const STATUS_LABELS = {
  [STATUS_PENDING]: 'Pending',
  [STATUS_SENDING]: 'Sending',
  [STATUS_SENT]: 'Sent',
  [STATUS_DELIVERED]: 'Delivered',
  [STATUS_CANCELLED]: 'Cancelled',
  [STATUS_FAILED]: 'Failed',
};

/** Clamp a configured undo window to the supported 30-60 second range. */
export function clampUndoSeconds(value) {
  const seconds = Math.round(Number(value));
  if (!Number.isFinite(seconds)) return DEFAULT_UNDO_SECONDS;
  return Math.min(MAX_UNDO_SECONDS, Math.max(MIN_UNDO_SECONDS, seconds));
}

/** Read the app-wide undo window (admin-configured, default 45s). */
export async function getUndoDelaySeconds(base44) {
  try {
    const rows = await base44.asServiceRole.entities.AppSettings.filter({ key: EMAIL_UNDO_SETTING_KEY });
    return clampUndoSeconds(rows?.[0]?.value);
  } catch (_) {
    return DEFAULT_UNDO_SECONDS;
  }
}

export function isTerminalStatus(status) {
  return status === STATUS_SENT
    || status === STATUS_DELIVERED
    || status === STATUS_CANCELLED
    || status === STATUS_FAILED;
}

/** An email can only be recalled while it is still waiting out its undo window. */
export function isCancellable(record) {
  return !!record && record.status === STATUS_PENDING;
}

/** Why a recall is impossible — shown verbatim to the user. */
export function recallBlockedMessage(status) {
  switch (status) {
    case STATUS_SENDING:
    case STATUS_SENT:
    case STATUS_DELIVERED:
      return 'This email has already been submitted to the mail provider, so it can no longer be recalled.';
    case STATUS_CANCELLED:
      return 'This email was already cancelled and never reached the recipient.';
    case STATUS_FAILED:
      return 'This email never made it to the mail provider, so there is nothing to recall.';
    default:
      return 'This email is no longer waiting to send, so it can no longer be recalled.';
  }
}

/** Token identifying whoever currently owns a submission (works in Deno and Node). */
export function makeClaimToken() {
  const webcrypto = globalThis.crypto;
  if (webcrypto?.randomUUID) return webcrypto.randomUUID();
  return `claim-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function makeAuditEvent({ action, actor, actorName, detail, at }) {
  return {
    at: at || new Date().toISOString(),
    by: actor || 'system',
    by_name: actorName || '',
    action,
    detail: detail || '',
  };
}

/** The audit trail is append-only: every entry keeps who did what and when. */
export function appendAuditEvent(record, event) {
  const events = Array.isArray(record?.audit_events) ? record.audit_events : [];
  return [...events, event];
}

export function buildQueuedEmailRecord({
  kind,
  toEmails,
  ccEmails = '',
  fromName = '',
  replyTo = '',
  subject,
  bodyText = '',
  html = '',
  attachments = [],
  quoteId = '',
  quoteNumber = '',
  customerName = '',
  sentByEmail = '',
  sentByName = '',
  sourceFunction = '',
  deferFunction = '',
  deferPayload = null,
  delaySeconds,
  nowMs = Date.now(),
}) {
  const delay = clampUndoSeconds(delaySeconds);
  const scheduledFor = new Date(nowMs + delay * 1000).toISOString();
  return {
    kind: kind || 'raw',
    status: STATUS_PENDING,
    delay_seconds: delay,
    scheduled_for: scheduledFor,
    to_emails: toEmails,
    cc_emails: ccEmails,
    from_name: fromName,
    reply_to: replyTo,
    subject,
    body_text: bodyText,
    html,
    attachments,
    quote_id: quoteId,
    quote_number: quoteNumber,
    customer_name: customerName,
    sent_by_email: sentByEmail,
    sent_by_name: sentByName,
    source_function: sourceFunction,
    defer_function: deferFunction || '',
    defer_payload: deferPayload || null,
    attempt_count: 0,
    audit_events: [
      makeAuditEvent({
        action: 'queued',
        actor: sentByEmail,
        actorName: sentByName,
        detail: `Undo window ${delay}s — scheduled to submit at ${scheduledFor}`,
        at: new Date(nowMs).toISOString(),
      }),
    ],
  };
}

/** Keep the linked Email Delivery Log row in step with the queue record. */
export async function syncLinkedEmailLog(svc, record, { status, error = '', resendId = '', deliveredAt = '', cancelledBy = '', reason = '' }) {
  if (!record?.email_log_id) return null;
  const patch = { status };
  if (status === STATUS_SENT && resendId) patch.resend_email_id = resendId;
  if (status === STATUS_DELIVERED) {
    patch.delivered_at = deliveredAt || new Date().toISOString();
    patch.details = 'Delivered — confirmed by the mail provider. Delivered emails cannot be recalled.';
  }
  if (status === STATUS_CANCELLED) {
    patch.cancelled_at = new Date().toISOString();
    patch.cancelled_by = cancelledBy;
    patch.cancelled_reason = reason || 'Undo Send';
    patch.details = 'Cancelled before submission — this email never reached the recipient.';
  }
  if (status === STATUS_FAILED) {
    patch.error_details = error || 'Send failed';
    patch.details = 'Submission to the mail provider failed.';
  }
  if (status === STATUS_PENDING) {
    patch.details = `Queued — undo window open until ${record.scheduled_for}${error ? ` (retrying: ${error})` : ''}`;
  }
  try {
    return await svc.entities.EmailLog.update(record.email_log_id, patch);
  } catch (err) {
    console.error('syncLinkedEmailLog failed:', err?.message || err);
    return null;
  }
}

/** Store the pending email (and its Pending row in the Email Delivery Log). */
export async function createQueuedEmail(svc, params) {
  const payload = buildQueuedEmailRecord(params);
  const created = await svc.entities.ScheduledEmail.create(payload);

  const log = await svc.entities.EmailLog.create({
    type: params.logType || 'general',
    direction: 'outbound',
    quote_id: params.quoteId || undefined,
    quote_number: params.quoteNumber || undefined,
    customer_name: params.customerName || undefined,
    recipient_email: payload.to_emails,
    recipients: payload.to_emails,
    subject: payload.subject,
    body_text: payload.body_text,
    pdf_url: params.pdfUrl || undefined,
    sent_by_email: payload.sent_by_email || 'system',
    status: STATUS_PENDING,
    scheduled_email_id: created.id,
    undo_expires_at: payload.scheduled_for,
    details: params.logDetails || `Queued — undo window ${payload.delay_seconds}s (submits at ${payload.scheduled_for})`,
  });

  const linked = await svc.entities.ScheduledEmail.update(created.id, { email_log_id: log.id });
  return { ...created, ...linked, email_log_id: log.id };
}

/**
 * Take ownership of a pending email. The conditional update only matches a record
 * that is still `pending`, so exactly one caller can win — and a cancel that got
 * there first takes ownership away for good.
 */
export async function claimQueuedEmail(svc, record, token, nowMs = Date.now()) {
  const claimedAt = new Date(nowMs).toISOString();
  let won = 0;
  try {
    const result = await svc.entities.ScheduledEmail.updateMany(
      { id: record.id, status: STATUS_PENDING },
      { $set: { status: STATUS_SENDING, claim_token: token, claimed_at: claimedAt } },
    );
    // Ownership is proved by the write count, not by re-reading the record: the
    // conditional update only matches a record that is STILL pending, so a
    // non-zero count means THIS caller took the claim. Seeing status "sending"
    // on a re-read proves nothing — a rival submitter, or the same one a second
    // later, would see exactly the same state and both would send, which is how
    // one email became two. The stored token cannot be compared either: it reads
    // back masked.
    won = Number(result?.updated ?? result?.matched ?? 0);
  } catch (err) {
    console.error('claimQueuedEmail update failed:', err?.message || err);
    return null; // no claim, no send: the email stays pending for the next sweep
  }
  if (!Number.isFinite(won) || won < 1) return null;
  const fresh = await svc.entities.ScheduledEmail.get(record.id).catch(() => null);
  if (fresh && fresh.status === STATUS_SENDING) return fresh;
  return null;
}

export function buildResendPayload(record) {
  const payload = {
    from: `${record.from_name || 'Tri Coast OS'} <noreply@tricoast-os.com>`,
    to: normalizeEmailList(record.to_emails),
    subject: record.subject || '',
  };
  if (record.html) payload.html = record.html;
  else payload.text = record.body_text || '';
  const cc = normalizeEmailList(record.cc_emails);
  if (cc.length) payload.cc = cc;
  if (record.reply_to) payload.reply_to = record.reply_to;
  // An attachment travels either as a link to this app's own stored file (path) or
  // as the document the sender built itself (content, base64) — a generated quote
  // or scope document has no file URL of its own.
  const attachments = (Array.isArray(record.attachments) ? record.attachments : []).filter((a) => a?.url || a?.content);
  if (attachments.length) {
    payload.attachments = attachments.map((a) => (a.content
      ? { filename: a.filename || 'attachment', content: a.content }
      : { filename: a.filename || 'attachment', path: a.url }));
  }
  return payload;
}

async function failOrRetry(svc, claimed, error, { nowMs = Date.now(), retryable = true } = {}) {
  const attempts = (claimed.attempt_count || 0) + 1;
  const at = new Date(nowMs).toISOString();
  const willRetry = retryable && attempts < MAX_SEND_ATTEMPTS;

  const patch = willRetry
    ? {
      status: STATUS_PENDING,
      attempt_count: attempts,
      claim_token: '',
      claimed_at: '',
      scheduled_for: new Date(nowMs + RETRY_BACKOFF_MS).toISOString(),
      error,
      audit_events: appendAuditEvent(claimed, makeAuditEvent({
        action: 'submit_retry',
        actor: 'system',
        detail: `Attempt ${attempts} failed and will retry: ${error}`,
        at,
      })),
    }
    : {
      status: STATUS_FAILED,
      attempt_count: attempts,
      failed_at: at,
      claim_token: '',
      error,
      audit_events: appendAuditEvent(claimed, makeAuditEvent({
        action: 'failed',
        actor: 'system',
        detail: `Attempt ${attempts} failed permanently: ${error}`,
        at,
      })),
    };

  const updated = await svc.entities.ScheduledEmail.update(claimed.id, patch);
  await syncLinkedEmailLog(svc, { ...claimed, ...updated }, { status: patch.status, error });
  return { status: patch.status, error, attempts, record: updated };
}

/**
 * Hand a claimed email over to the backend function that owns its whole send
 * (document, submission, log, stamps). The function only does the work when it
 * is given the claim the queue holds, so nothing can be sent around the window.
 */
async function submitDeferredSend(svc, claimed, { nowMs = Date.now() } = {}) {
  // Mark the job in flight for the instant of the hand-over: the function it is
  // replayed into only does the work while the queue holds the job, and only a
  // record that is still pending is taken — an undo that got there first wins.
  try {
    if (claimed.status !== STATUS_SENDING) {
      await svc.entities.ScheduledEmail.updateMany(
        { id: claimed.id, status: STATUS_PENDING },
        { $set: { status: STATUS_SENDING, claimed_at: new Date(nowMs).toISOString() } },
      );
      const fresh = await svc.entities.ScheduledEmail.get(claimed.id).catch(() => null);
      if (fresh) claimed = { ...claimed, ...fresh };
    }
  } catch (err) {
    console.error('deferred hand-over claim failed:', err?.message || err);
  }

  let result;
  try {
    const response = await svc.functions.invoke(claimed.defer_function, {
      ...(claimed.defer_payload || {}),
      __undo_submit: true,
      __scheduled_email_id: claimed.id,
      __defer_token: claimed.claim_token || '',
    });
    // The function's own body (a refusal or a real error included) is never
    // mistaken for success: only a body without an error counts as handed over.
    result = response?.data ?? response ?? {};
  } catch (error) {
    return failOrRetry(svc, claimed, `Deferred send failed: ${error?.message || error}`, { nowMs });
  }
  if (result?.error) {
    return failOrRetry(svc, claimed, `Deferred send failed: ${result.error}${result.details ? ` — ${String(result.details).slice(0, 200)}` : ''}`, { nowMs });
  }

  const at = new Date(nowMs).toISOString();
  const resendId = result?.resend_email_id || '';
  // A hand-over counts as a send only when the function confirms one: the provider's
  // message id when it reports it, otherwise the sender's own success flag, which a
  // sender only sets after the provider accepted the email. Anything else is recorded
  // as a failure with the returned body attached, so a job is never marked sent, and
  // never left unstamped, without the email really going out.
  if (!resendId && result?.success !== true) {
    return failOrRetry(svc, claimed, `Deferred send did not confirm a send: ${JSON.stringify(result ?? null).slice(0, 300)}`, { nowMs });
  }
  // Stamp the job here as well as in the sender. A sender only stamps after it has
  // genuinely sent, so re-applying its marks is a no-op — but doing it from the queue
  // keeps the job's "sent" stamps in step even when the live revision of that function
  // is older than its stamping code.
  try {
    await applyPostSendMarks(svc, claimed.defer_payload?.post_send);
  } catch (error) {
    console.error('deferred post-send marks failed:', error?.message || error);
  }
  const updated = await svc.entities.ScheduledEmail.update(claimed.id, {
    status: STATUS_SENT,
    submitted_at: at,
    resend_email_id: resendId,
    error: '',
    audit_events: appendAuditEvent(claimed, makeAuditEvent({
      action: 'submitted',
      actor: claimed.sent_by_email,
      actorName: claimed.sent_by_name,
      detail: `Handed over to ${claimed.defer_function}${resendId ? ` (${resendId})` : ''} — no longer recallable`,
      at,
    })),
  });
  await syncLinkedEmailLog(svc, { ...claimed, ...updated }, { status: STATUS_SENT, resendId });
  return { status: STATUS_SENT, resend_email_id: resendId, record: updated };
}

/** Submit a claimed email to Resend and record exactly what happened. */
export async function submitQueuedEmail(svc, claimed, { apiKey, killSwitchArmed = false, nowMs = Date.now() } = {}) {
  if (killSwitchArmed) {
    return failOrRetry(svc, claimed, 'Emergency kill switch is armed — outbound email halted.', { nowMs, retryable: false });
  }
  if (claimed.defer_function) {
    return submitDeferredSend(svc, claimed, { nowMs });
  }
  if (!apiKey) {
    return failOrRetry(svc, claimed, 'RESEND_API_KEY is not configured.', { nowMs, retryable: false });
  }

  let response;
  try {
    response = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(buildResendPayload(claimed)),
      signal: AbortSignal.timeout(20000),
    });
  } catch (error) {
    return failOrRetry(svc, claimed, `Resend request failed: ${error?.message || error}`, { nowMs });
  }

  if (!response.ok) {
    const details = await response.text().catch(() => '');
    return failOrRetry(svc, claimed, `Resend rejected the email: ${details || response.status}`, { nowMs });
  }

  const data = await response.json().catch(() => ({}));
  const at = new Date(nowMs).toISOString();
  const updated = await svc.entities.ScheduledEmail.update(claimed.id, {
    status: STATUS_SENT,
    submitted_at: at,
    resend_email_id: data?.id || '',
    error: '',
    audit_events: appendAuditEvent(claimed, makeAuditEvent({
      action: 'submitted',
      actor: claimed.sent_by_email,
      actorName: claimed.sent_by_name,
      detail: `Accepted by Resend${data?.id ? ` (${data.id})` : ''} — no longer recallable`,
      at,
    })),
  });
  await syncLinkedEmailLog(svc, { ...claimed, ...updated }, { status: STATUS_SENT, resendId: data?.id || '' });
  return { status: STATUS_SENT, resend_email_id: data?.id || '', record: updated };
}

/** The payload the sender gets back to restore their message as an editable draft. */
export function buildRestoredDraft(record) {
  if (!record) return null;
  return {
    kind: record.kind || 'raw',
    to: record.to_emails || '',
    cc: record.cc_emails || '',
    subject: record.subject || '',
    body: record.body_text || '',
    quote_id: record.quote_id || '',
    quote_number: record.quote_number || '',
    customer_name: record.customer_name || '',
    attachments: Array.isArray(record.attachments) ? record.attachments : [],
  };
}

/**
 * Cancel a waiting email. Only the sender (or an admin) may cancel, and only
 * while the record is still `pending` — so a genuine cancellation is the only
 * outcome ever reported as cancelled.
 */
export async function cancelQueuedEmail(svc, { id, actorEmail = '', actorName = '', isAdmin = false, reason = 'Undo Send', nowMs = Date.now() }) {
  const record = await svc.entities.ScheduledEmail.get(id).catch(() => null);
  if (!record) {
    return { cancelled: false, reason: 'not_found', message: 'That queued email no longer exists.' };
  }
  if (!isAdmin && String(record.sent_by_email || '').toLowerCase() !== String(actorEmail).toLowerCase()) {
    return {
      cancelled: false,
      reason: 'forbidden',
      status: record.status,
      message: 'Only the person who sent this email (or an admin) can cancel it.',
    };
  }
  if (record.status !== STATUS_PENDING) {
    return {
      cancelled: false,
      reason: 'not_cancellable',
      status: record.status,
      message: recallBlockedMessage(record.status),
    };
  }

  const at = new Date(nowMs).toISOString();
  await svc.entities.ScheduledEmail.updateMany(
    { id, status: STATUS_PENDING },
    { $set: { status: STATUS_CANCELLED, cancelled_at: at, cancelled_by: actorEmail, cancelled_reason: reason, claim_token: '' } },
  );

  const fresh = await svc.entities.ScheduledEmail.get(id).catch(() => null);
  if (!fresh || fresh.status !== STATUS_CANCELLED) {
    const status = fresh?.status || 'unknown';
    return { cancelled: false, reason: 'too_late', status, message: recallBlockedMessage(status) };
  }

  const updated = await svc.entities.ScheduledEmail.update(id, {
    audit_events: appendAuditEvent(fresh, makeAuditEvent({
      action: 'cancelled', actor: actorEmail, actorName, detail: reason, at,
    })),
  });
  await syncLinkedEmailLog(svc, { ...fresh, ...updated }, { status: STATUS_CANCELLED, cancelledBy: actorEmail, reason });
  return {
    cancelled: true,
    status: STATUS_CANCELLED,
    message: 'Email cancelled — it was never submitted and will not reach the recipient.',
    draft: buildRestoredDraft({ ...fresh, ...updated }),
    record: { ...fresh, ...updated },
  };
}

/** Apply a Resend webhook outcome (delivered / failed) to the matching queue record. */
export async function markDeliveryOutcome(svc, { resendEmailId, outcome, detail = '', nowMs = Date.now() }) {
  if (!resendEmailId) return { matched: false, reason: 'missing_id' };
  const rows = await svc.entities.ScheduledEmail.filter({ resend_email_id: resendEmailId });
  const record = rows?.[0];
  if (!record) return { matched: false, reason: 'no_record' };
  if (record.status === STATUS_CANCELLED) {
    return { matched: true, status: record.status, ignored: true, reason: 'cancelled_never_sent' };
  }

  const at = new Date(nowMs).toISOString();
  const patch = {
    audit_events: appendAuditEvent(record, makeAuditEvent({
      action: outcome === 'delivered' ? 'delivered' : 'failed',
      actor: 'resend_webhook',
      detail: detail || outcome,
      at,
    })),
  };
  if (outcome === 'delivered') {
    patch.status = STATUS_DELIVERED;
    patch.delivered_at = at;
  } else if (outcome === 'failed') {
    patch.status = STATUS_FAILED;
    patch.failed_at = at;
    patch.error = detail || 'Delivery failed at the mail provider';
  } else if (outcome === 'sent' && (record.status === STATUS_PENDING || record.status === STATUS_SENDING)) {
    patch.status = STATUS_SENT;
    patch.submitted_at = record.submitted_at || at;
  } else {
    return { matched: true, status: record.status, ignored: true };
  }

  const updated = await svc.entities.ScheduledEmail.update(record.id, patch);
  await syncLinkedEmailLog(svc, { ...record, ...updated }, { status: patch.status, error: patch.error, deliveredAt: patch.delivered_at });
  return { matched: true, status: patch.status, record: updated };
}

/**
 * Safety net for the queue: submit everything whose undo window has closed, and
 * close out claims whose submitter disappeared. Interrupted claims are failed
 * rather than resent — an unknown delivery state must never become a duplicate.
 */
export async function processQueuedBatch(svc, { apiKey, limit = 20, nowMs = Date.now() } = {}) {
  const results = { due: 0, sent: 0, retried: 0, failed: 0, skipped: 0, stale_claims_closed: 0 };

  const due = await svc.entities.ScheduledEmail.filter(
    { status: STATUS_PENDING, scheduled_for: { $lte: new Date(nowMs).toISOString() } },
    '-scheduled_for',
    limit,
  );
  results.due = due.length;

  for (const record of due) {
    const claimed = await claimQueuedEmail(svc, record, makeClaimToken(), nowMs);
    if (!claimed) {
      results.skipped += 1; // cancelled (or claimed elsewhere) between read and claim
      continue;
    }
    const outcome = await submitQueuedEmail(svc, claimed, { apiKey, nowMs });
    if (outcome.status === STATUS_SENT) results.sent += 1;
    else if (outcome.status === STATUS_PENDING) results.retried += 1;
    else results.failed += 1;
  }

  const inFlight = await svc.entities.ScheduledEmail.filter({ status: STATUS_SENDING }, '-claimed_at', limit);
  for (const record of inFlight) {
    const claimedMs = Date.parse(record.claimed_at || '');
    if (!Number.isFinite(claimedMs) || nowMs - claimedMs < STALE_CLAIM_MS) continue;
    const at = new Date(nowMs).toISOString();
    const detail = 'Submission was interrupted and the delivery state is unknown. It was not resent automatically, so no duplicate could be created — check the mail provider before resending.';
    const updated = await svc.entities.ScheduledEmail.update(record.id, {
      status: STATUS_FAILED,
      failed_at: at,
      claim_token: '',
      error: detail,
      audit_events: appendAuditEvent(record, makeAuditEvent({ action: 'failed', actor: 'system', detail, at })),
    });
    await syncLinkedEmailLog(svc, { ...record, ...updated }, { status: STATUS_FAILED, error: detail });
    results.stale_claims_closed += 1;
  }

  return results;
}