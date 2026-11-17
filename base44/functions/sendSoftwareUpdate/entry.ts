import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { normalizeEmailList } from '../../shared/normalizeEmail.ts';
import { syncWhatsNewFromUpdateLogs } from '../../shared/whatsNewSync.ts';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
const FROM_ADDRESS = 'Tri Coast OS <noreply@tricoast-os.com>';
const BATCH_SIZE = 50; // Resend allows up to 50 recipients per call

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    // Admin-only function
    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    if (!RESEND_API_KEY) {
      return Response.json({ error: 'RESEND_API_KEY not configured' }, { status: 500 });
    }

    const { subject, message, version, downloadUrl, attachments, targetEmails, targetRoles } = await req.json();

    if (!subject || !message) {
      return Response.json({ error: 'Subject and message are required' }, { status: 400 });
    }

    // Fetch all users (Service Role bypasses RLS so we see the full user list)
    const users = await base44.asServiceRole.entities.User.list();
    let userEmails = users.map(u => u.email).filter(Boolean);

    // Filter by roles if specified
    if (targetRoles && targetRoles.length > 0) {
      userEmails = users
        .filter(u => targetRoles.includes(u.role))
        .map(u => u.email)
        .filter(Boolean);
    } else if (targetEmails && targetEmails.length > 0) {
      // Filter by specific emails if specified
      userEmails = userEmails.filter(e => targetEmails.includes(e));
    }

    if (userEmails.length === 0) {
      return Response.json({ success: true, count: 0, message: 'No users to notify' });
    }

    // Build the HTML email body once — reused for every batch
    const htmlBody = buildEmailHtml({ subject, message, version, downloadUrl, attachments });

    // Software-update emails always CC the shared tech admin mailbox, and use
    // the sender's personal address as the Reply-To. SendEmail integration
    // doesn't support CC, so we send via Resend directly (same path as quotes).
    const senderEmail = user.email;
    const replyTo = senderEmail || undefined;
    const CC_ADDRESS = 'techadmin@tricoastrenos.com';

    let successCount = 0;
    let failureCount = 0;
    let ccIncluded = false; // Only CC techadmin on the first batch to avoid duplicates

    for (let i = 0; i < userEmails.length; i += BATCH_SIZE) {
      const batch = userEmails.slice(i, i + BATCH_SIZE);
      const ccInBatch = batch.includes(CC_ADDRESS);
      // Only add techadmin to CC on the first batch if they aren't already a
      // direct recipient of that batch (otherwise they'd get a duplicate copy).
      const shouldSendCc = !ccIncluded && !ccInBatch;
      const cc = shouldSendCc ? [CC_ADDRESS] : undefined;
      try {
        await sendViaResend({
          recipients: batch,
          cc,
          replyTo,
          subject,
          htmlBody,
        });
        successCount += batch.length;
        // techadmin has now received the email either via CC or via a direct send
        if (shouldSendCc || ccInBatch) ccIncluded = true;
      } catch (error) {
        console.error(`Batch send failed (${batch.length} recipients):`, error?.message || error);
        failureCount += batch.length;
      }
    }

    // Log a single SystemUpdateLog record per send
    try {
      await base44.asServiceRole.entities.SystemUpdateLog.create({
        version: version || null,
        subject,
        message: message,
        target_audience:
          targetRoles && targetRoles.length > 0
            ? 'roles'
            : targetEmails && targetEmails.length > 0
              ? 'specific'
              : 'all',
        target_roles: targetRoles || [],
        recipient_count: userEmails.length,
        success_count: successCount,
        failure_count: failureCount,
        sent_by_email: user.email,
        sent_by_name: user.full_name,
        sent_at: new Date().toISOString(),
        download_url: downloadUrl || null,
        attachments_count: attachments ? attachments.length : 0,
      });
    } catch (logError) {
      console.error('Failed to log update:', logError);
    }

    // Publish the same update into the in-app "What's New" feed straight away.
    try {
      await syncWhatsNewFromUpdateLogs(base44.asServiceRole);
    } catch (syncError) {
      console.error('Failed to sync What\'s New:', syncError);
    }

    return Response.json({
      success: true,
      count: successCount,
      failed: failureCount,
      message: `Sent to ${successCount} user${successCount !== 1 ? 's' : ''}${failureCount > 0 ? ` (${failureCount} failed)` : ''}`,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});

async function sendViaResend({ recipients, cc, replyTo, subject, htmlBody }) {
  const validRecipients = normalizeEmailList(recipients);
  const payload = {
    from: FROM_ADDRESS,
    to: validRecipients,
    ...(cc && cc.length ? { cc } : {}),
    ...(replyTo ? { reply_to: replyTo } : {}),
    subject,
    html: htmlBody,
  };
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Resend error: ${err}`);
  }
  return res;
}

function buildEmailHtml({ subject, message, version, downloadUrl, attachments }) {
  return `
<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background-color:#0f0f0f;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#0f0f0f;padding:40px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:#141414;border-radius:16px;overflow:hidden;border:1px solid #2a2a2a;">

        <!-- Header -->
        <tr>
          <td style="background:linear-gradient(135deg,#0d1b2e 0%,#1a2d45 100%);padding:36px 40px;text-align:center;border-bottom:1px solid #1e3a5f;">
            <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/6f9ba55e6_Tricoast-OSLogo.png" alt="Tricoast OS" style="height:80px;width:auto;margin-bottom:20px;display:block;margin-left:auto;margin-right:auto;" />
            <div style="display:inline-block;background:linear-gradient(90deg,#1e3a5f,#0e2a45);border:1px solid #2563eb;border-radius:20px;padding:6px 16px;margin-bottom:16px;">
              <span style="color:#60a5fa;font-size:11px;font-weight:700;letter-spacing:2px;text-transform:uppercase;">System Update</span>
              ${version ? `<span style="color:#94a3b8;font-size:11px;margin-left:8px;">v${version}</span>` : ''}
            </div>
            <h1 style="margin:0;color:#f1f5f9;font-size:24px;font-weight:700;letter-spacing:-0.5px;">${subject}</h1>
          </td>
        </tr>

        <!-- Body -->
        <tr>
          <td style="padding:36px 40px;">
            <div style="color:#cbd5e1;font-size:15px;line-height:1.8;">
              ${message}
            </div>

            ${attachments && attachments.length > 0 ? `
              <div style="margin-top:28px;padding:20px;background:#1e1e1e;border-radius:10px;border:1px solid #2a2a2a;">
                <p style="margin:0 0 12px 0;color:#64748b;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1.5px;">Attachments</p>
                ${attachments.map(a => {
                  const isImage = /\.(png|jpg|jpeg|gif|webp|svg)$/i.test(a.name);
                  if (isImage) {
                    return `<div style="margin-bottom:16px;">
                      <table cellpadding="0" cellspacing="0" style="margin-bottom:10px;"><tr>
                        <td style="background:#1e3a5f;border:1px solid #2563eb;border-radius:6px;">
                          <a href="${a.url}" target="_blank" rel="noopener noreferrer" style="display:inline-block;color:#60a5fa;text-decoration:none;font-size:13px;padding:10px 18px;font-weight:600;">📎 ${a.name}</a>
                        </td>
                        <td style="padding-left:10px;">
                          <a href="${a.url}" target="_blank" rel="noopener noreferrer" style="color:#60a5fa;text-decoration:underline;font-size:12px;font-weight:600;">⬇ Download</a>
                        </td>
                      </tr></table>
                      <a href="${a.url}" target="_blank" rel="noopener noreferrer" style="display:block;text-decoration:none;">
                        <img src="${a.url}" alt="${a.name}" style="max-width:100%;border-radius:8px;border:1px solid #2a2a2a;display:block;" />
                      </a>
                    </div>`;
                  }
                  return `<div style="margin-bottom:10px;">
                    <a href="${a.url}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#1e3a5f;color:#60a5fa;text-decoration:none;font-size:13px;padding:10px 18px;border-radius:6px;border:1px solid #2563eb;font-weight:600;">📎 ${a.name}</a>
                    <a href="${a.url}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-left:10px;color:#60a5fa;text-decoration:underline;font-size:12px;font-weight:600;">⬇ Download</a>
                  </div>`;
                }).join('')}
              </div>
            ` : ''}

            ${downloadUrl ? `
              <div style="margin-top:32px;text-align:center;">
                <a href="${downloadUrl}" style="display:inline-block;background:linear-gradient(135deg,#f97316,#ea580c);color:white;padding:14px 36px;border-radius:8px;text-decoration:none;font-weight:700;font-size:15px;letter-spacing:0.3px;box-shadow:0 4px 20px rgba(249,115,22,0.35);">
                  ⬇ Download Update
                </a>
              </div>
            ` : ''}
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="background:#0d0d0d;padding:24px 40px;text-align:center;border-top:1px solid #1e1e1e;">
            <p style="margin:0 0 4px 0;color:#475569;font-size:12px;">Tricoast-OS Platform</p>
            <p style="margin:0;color:#334155;font-size:11px;">This is an automated system notification. Please do not reply to this email.</p>
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>
  `;
}