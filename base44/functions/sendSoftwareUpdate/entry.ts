import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    // Admin-only function
    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden: Admin access required' }, { status: 403 });
    }

    const { subject, message, version, downloadUrl, attachments, targetEmails } = await req.json();

    if (!subject || !message) {
      return Response.json({ error: 'Subject and message are required' }, { status: 400 });
    }

    // Fetch all users or use specified targets
    const users = await base44.asServiceRole.entities.User.list();
    const allEmails = users.map(u => u.email).filter(Boolean);
    const userEmails = (targetEmails && targetEmails.length > 0)
      ? allEmails.filter(e => targetEmails.includes(e))
      : allEmails;

    if (userEmails.length === 0) {
      return Response.json({ success: true, count: 0, message: 'No users to notify' });
    }

    // Send emails
    let successCount = 0;
    let failureCount = 0;

    for (const email of userEmails) {
      try {
        const htmlBody = `
          <div style="font-family: Arial, sans-serif; color: #333; max-width: 600px; margin: 0 auto;">
            <div style="background: #f5f5f5; padding: 20px; border-radius: 8px; margin-bottom: 20px;">
              <h2 style="color: #1B2A4A; margin: 0 0 10px 0;">Software Update Available</h2>
              ${version ? `<p style="margin: 0; color: #666; font-size: 14px;">Version ${version}</p>` : ''}
            </div>
            <div style="line-height: 1.6; color: #555;">
              ${message.replace(/\n/g, '<br/>')}
            </div>
            ${attachments && attachments.length > 0 ? `
              <div style="margin-top: 24px;">
                ${attachments.map(a => {
                  const isImage = /\.(png|jpg|jpeg|gif|webp|svg)$/i.test(a.name);
                  if (isImage) {
                    return `<div style="margin-bottom: 12px;"><img src="${a.url}" alt="${a.name}" style="max-width: 100%; border-radius: 6px; border: 1px solid #eee;" /></div>`;
                  }
                  return `<div style="margin-bottom: 8px;"><a href="${a.url}" style="color: #F47920; text-decoration: none; font-size: 13px;">📎 ${a.name}</a></div>`;
                }).join('')}
              </div>
            ` : ''}
            ${downloadUrl ? `
              <div style="margin-top: 24px; text-align: center;">
                <a href="${downloadUrl}" style="display: inline-block; background: #F47920; color: white; padding: 12px 24px; border-radius: 6px; text-decoration: none; font-weight: 600;">Download Update</a>
              </div>
            ` : ''}
            <div style="margin-top: 32px; padding-top: 20px; border-top: 1px solid #eee; font-size: 12px; color: #999;">
              <p>TriCoast Renovations • Home Depot Authorized Contractor</p>
            </div>
          </div>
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