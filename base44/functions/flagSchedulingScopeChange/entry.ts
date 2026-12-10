import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';
import { filterRecipientsByQuoteDistrict } from '../../shared/districtRecipients.ts';
import { isSoldJob } from '../../shared/scopeChangeNotification.ts';

// Suppress repeat notifications within this window so chunked note-typing
// (autosave fires every few seconds) and bulk photo uploads don't spam
// scheduling + admins with one email per keystroke/file.
const NOTIFY_COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes

const FROM_ADDRESS = 'Tri Coast Renovations <noreply@tricoast-os.com>';

// Send via Resend directly — the platform Core.SendEmail integration is slow
// and silently swallows failures. Every other working notify* function in this
// app uses this Resend-direct path, so we match it for reliability.
async function sendResendEmail(to: string, subject: string, html: string) {
  const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
  if (!RESEND_API_KEY) return { ok: false, error: 'RESEND_API_KEY not set' };
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM_ADDRESS, to: [to], subject, html }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      return { ok: false, error: `Resend ${res.status}: ${text.slice(0, 200)}` };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json().catch(() => ({}));
    const {
      quote_id,
      notes,
      user_email,
      source = 'notes',            // 'notes' | 'attachment'
      attachment_type,             // 'Drawing' | 'Photo' (when source === 'attachment')
      attachment_name,             // file name (when source === 'attachment')
    } = body;
    if (!quote_id) return Response.json({ error: 'Missing quote_id' }, { status: 400 });

    let quote;
    try {
      quote = await base44.asServiceRole.entities.Quote.get(quote_id);
    } catch {
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });

    const nowIso = new Date().toISOString();
    const nowMs = Date.now();

    // Build a human-readable "what changed" reason + a stable signature used
    // for exact-duplicate suppression.
    let reasonText;
    let signature;
    if (source === 'attachment') {
      const aType = attachment_type || 'Attachment';
      const aName = attachment_name || '(unnamed)';
      reasonText = `📎 New ${aType} added: ${aName}`;
      signature = `attachment::${aType}::${aName}`;
    } else {
      const noteText = (notes ?? '').toString();
      reasonText = noteText
        ? (noteText.length > 400 ? noteText.slice(0, 400) + '…' : noteText)
        : '(no note content)';
      signature = `notes::${noteText}`;
    }

    // Scope changes are only tracked once the job is sold. On a quote that is
    // still being worked (New / Pending / Sent), or one that was merged or
    // cancelled, nothing is flagged at all: scheduling must not get a
    // scope-change action item for a job that has not been sold.
    if (!isSoldJob(quote.status)) {
      return Response.json({
        success: true,
        message: `No scope-change flag — job status is ${quote.status || 'unknown'}, not Sold.`,
        notified: 0,
        emailed: 0,
        skipped_not_sold: true,
      });
    }

    // --- Notification suppression (check BEFORE advancing the timestamp) -----
    // The cooldown is anchored to the last *sent* notification's timestamp, so
    // a trickle of uploads — each within 15 min of the previous — still gets a
    // fresh email once 15 min have passed since the last real send (instead of
    // the window resetting on every suppressed run and never sending again).
    const lastNotifiedSignature = quote.scope_change_for_scheduling_note || '';
    const lastNotifiedAt = quote.scope_change_for_scheduling_at
      ? new Date(quote.scope_change_for_scheduling_at).getTime()
      : 0;
    const sameAsLast = source === 'attachment'
      ? lastNotifiedSignature === reasonText
      : (quote.scope_change_for_scheduling_note || '').startsWith('📎')
        ? false // notes change after an attachment change is a real new change
        : lastNotifiedSignature === reasonText;
    const withinCooldown = lastNotifiedAt > 0 && (nowMs - lastNotifiedAt) < NOTIFY_COOLDOWN_MS;
    const suppressed = sameAsLast || withinCooldown;

    // Re-flag the quote so scheduling dashboards surface the scope change.
    // When suppressed, keep the existing timestamp so the cooldown stays
    // anchored to the last real send; only advance it when we actually notify.
    await base44.asServiceRole.entities.Quote.update(quote_id, {
      scope_change_for_scheduling: true,
      scope_change_for_scheduling_at: suppressed
        ? (quote.scope_change_for_scheduling_at || nowIso)
        : nowIso,
      scope_change_for_scheduling_by: user_email || quote.updated_by_id || '',
      scope_change_for_scheduling_note: reasonText,
    });

    if (suppressed) {
      return Response.json({
        success: true,
        message: `Flag set; notification suppressed (${sameAsLast ? 'duplicate' : 'cooldown'}).`,
        notified: 0,
        suppressed: true,
      });
    }

    // --- Notify scheduling + admin users (in-app + email) ---------------------
    const [schedulers, admins] = await Promise.all([
      base44.asServiceRole.entities.User.filter({ role: 'scheduling' }),
      base44.asServiceRole.entities.User.filter({ role: 'admin' }),
    ]);
    const recipients = [...schedulers, ...admins].filter(
      (u, i, arr) => u.email && arr.findIndex(x => x.email === u.email) === i
    );

    const customer = quote.customer_name || '—';
    const qNum = quote.quote_number || quote_id;
    const message = source === 'attachment'
      ? `📋 Scope changed for ${customer} (Job ${qNum}). ${reasonText}`
      : `📋 Scope changed for ${customer} (Job ${qNum}). "After Sold" notes were updated:\n${reasonText}`;
    const subject = `📋 Scope Changed — ${customer} (Job ${qNum})`;
    const emailBody = `
    <div style="font-family:Arial,sans-serif;max-width:650px;margin:0 auto;color:#1a1a1a;">
      <div style="background:#be123c;padding:20px 28px;border-radius:8px 8px 0 0;">
        <h2 style="color:white;margin:0;font-size:18px;">📋 Scope Changed — Review Required</h2>
        <p style="color:#fecdd3;margin:4px 0 0;font-size:13px;">Scheduling notification — Tri Coast OS</p>
      </div>
      <div style="background:#fff1f2;padding:14px 28px;border-bottom:2px solid #be123c;">
        <p style="margin:0;font-size:14px;color:#9f1239;">
          <strong>Action Required:</strong> ${source === 'attachment' ? 'A drawing or photo was added to this job. Please review the updated scope before scheduling continues.' : 'The "After Sold" notes for this job were updated. Please review the scope change before scheduling continues.'}
        </p>
      </div>
      <div style="background:white;padding:20px 28px;">
        <table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;font-size:13px;">
          <tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;width:40%;">Job #</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:600;">${qNum}</td></tr>
          <tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Customer</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${customer}</td></tr>
          <tr><td style="padding:8px 12px;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;vertical-align:top;">${source === 'attachment' ? 'Attachment' : 'After Sold Notes'}</td><td style="padding:8px 12px;white-space:pre-wrap;">${reasonText}</td></tr>
        </table>
      </div>
      <div style="background:#f8f9fa;padding:14px 28px;border-radius:0 0 8px 8px;border-top:1px solid #e5e7eb;font-size:11px;color:#999;text-align:center;">
        Tri Coast OS • Automated Scheduling Notification
      </div>
    </div>`;

    const eligibleRecipients = filterRecipientsByQuoteDistrict(
      await filterRecipientsByNotificationRule(base44, 'scope_change_for_scheduling', recipients),
      quote,
    );
    if (eligibleRecipients.length === 0) {
      return Response.json({ success: true, message: 'Flag set; scope-change notification disabled by notification rules.', notified: 0 });
    }

    // Create in-app notifications + send emails (Resend-direct) + log each send.
    const sendResults = await Promise.all(
      eligibleRecipients.map(async (u) => {
        await base44.asServiceRole.entities.Notification.create({
          user_email: u.email,
          quote_id,
          quote_number: qNum,
          type: 'scheduling',
          message,
          read: false,
        }).catch(() => null);

        const result = await sendResendEmail(u.email, subject, emailBody);
        await base44.asServiceRole.entities.EmailLog.create({
          type: 'scope',
          direction: 'outbound',
          quote_id,
          quote_number: qNum,
          customer_name: customer,
          recipient_email: u.email,
          recipients: u.email,
          subject,
          sent_by_email: user_email || '',
          status: result.ok ? 'success' : 'failed',
          error_details: result.ok ? '' : result.error,
          details: `Scope change notification (${source === 'attachment' ? 'Drawing/Photo added' : 'After Sold notes update'})`,
        }).catch(() => null);
        return result.ok;
      })
    );

    const emailed = sendResults.filter(Boolean).length;

    return Response.json({
      success: true,
      message: `Scheduling flagged for scope change on ${qNum} — ${eligibleRecipients.length} recipient(s), ${emailed} email(s) sent.`,
      notified: eligibleRecipients.length,
      emailed,
    });
  } catch (error) {
    console.error('flagSchedulingScopeChange error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}