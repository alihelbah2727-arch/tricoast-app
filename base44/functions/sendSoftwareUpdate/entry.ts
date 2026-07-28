import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    // Admin-only function
    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const { subject, message, version, downloadUrl, attachments, targetEmails, targetRoles } = await req.json();

    if (!subject || !message) {
      return Response.json({ error: 'Subject and message are required' }, { status: 400 });
    }

    // Fetch all users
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

    // Send emails
    let successCount = 0;
    let failureCount = 0;

    for (const email of userEmails) {
      try {
        const htmlBody = `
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
                    return `<div style="margin-bottom:12px;"><img src="${a.url}" alt="${a.name}" style="max-width:100%;border-radius:8px;border:1px solid #2a2a2a;" /></div>`;
                  }
                  return `<div style="margin-bottom:8px;"><a href="${a.url}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#1e3a5f;color:#60a5fa;text-decoration:none;font-size:13px;padding:10px 18px;border-radius:6px;border:1px solid #2563eb;font-weight:600;">📎 ${a.name}</a></div>`;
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

        await base44.integrations.Core.SendEmail({
          to: email,
          subject: subject,
          body: htmlBody,
        });
        successCount++;
      } catch (error) {
        console.error(`Failed to send email to ${email}:`, error);
        failureCount++;
      }
    }

    // Log to SystemUpdateLog
    try {
      await base44.asServiceRole.entities.SystemUpdateLog.create({
        version: version || null,
        subject: subject,
        message: message.substring(0, 500), // Store first 500 chars
        sent_at: new Date().toISOString(),
        target_audience: targetRoles ? `roles:${targetRoles.join(',')}` : (targetEmails ? 'specific' : 'all'),
        target_roles: targetRoles || null,
        recipient_count: userEmails.length,
        success_count: successCount,
        failure_count: failureCount,
        sent_by_email: user.email,
        sent_by_name: user.full_name,
      });
    } catch (logError) {
      console.error('Failed to log update:', logError);
    }

    // Log to SystemUpdateLog entity
    try {
      await base44.asServiceRole.entities.SystemUpdateLog.create({
        version: version || null,
        subject: subject,
        message: message,
        target_audience: targetRoles && targetRoles.length > 0 ? 'roles' : targetEmails && targetEmails.length > 0 ? 'specific' : 'all',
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
      console.error('Failed to log update to SystemUpdateLog:', logError);
    }

    return Response.json({
      success: true,
      count: successCount,
      failed: failureCount,
      message: `Sent to ${successCount} users${failureCount > 0 ? ` (${failureCount} failed)` : ''}`,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});