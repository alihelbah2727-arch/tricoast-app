import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();

    if (user?.role !== 'admin') {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { ticket_id, reply_message, reporter_email, reporter_name, attachments = [], cc_emails = [] } = await req.json();

    if (!reporter_email || !reply_message) {
      return Response.json({ error: 'Missing required fields' }, { status: 400 });
    }

    // Record the reply in the ticket's chat thread first, so the conversation is
    // never lost if the email notification fails to send.
    await base44.asServiceRole.entities.SupportTicketMessage.create({
      ticket_id,
      reporter_email,
      reporter_name: reporter_name || '',
      author_email: user.email,
      author_name: user.full_name || user.email,
      author_role: 'admin',
      body: reply_message,
      attachments,
      source: 'email_reply',
    });

    const subject = `Re: Your Support Request — Trico Astrenos Tech Support`;

    // Build attachments HTML: inline images, links for other files
    const attachmentsHtml = attachments.length > 0
      ? `<div style="margin-top: 16px; border-top: 1px solid #e5e7eb; padding-top: 12px;">
          <p style="font-size: 13px; color: #6b7280; margin-bottom: 8px;">Attachments:</p>
          ${attachments.map((att) => {
            if (att.type && att.type.startsWith('image/')) {
              return `<div style="margin-bottom: 8px;"><img src="${att.url}" alt="${att.name}" style="max-width: 100%; border-radius: 6px; border: 1px solid #e5e7eb;" /></div>`;
            }
            return `<p style="margin: 4px 0;"><a href="${att.url}" target="_blank" style="color: #2563eb;">${att.name}</a></p>`;
          }).join('')}
        </div>`
      : '';

    const bodyHtml = `
      <p>Hi ${reporter_name || 'there'},</p>
      <p>Our team has reviewed your support request and wanted to follow up:</p>
      <blockquote style="border-left: 4px solid #e5e7eb; padding-left: 12px; color: #374151; margin: 16px 0;">
        ${reply_message.replace(/\n/g, '<br/>')}
      </blockquote>
      ${attachmentsHtml}
      <p>If you have any further questions, please don't hesitate to reach out.</p>
      <p style="margin-top: 24px; color: #6b7280; font-size: 14px;">— Trico Astrenos Tech Support</p>
    `;

    // Send to reporter
    await base44.asServiceRole.integrations.Core.SendEmail({
      to: reporter_email,
      subject,
      body: bodyHtml,
      from_name: 'Trico Astrenos Support',
    });

    // Send CC copies
    for (const ccEmail of cc_emails) {
      await base44.asServiceRole.integrations.Core.SendEmail({
        to: ccEmail,
        subject: `[CC] ${subject}`,
        body: bodyHtml,
        from_name: 'Trico Astrenos Support',
      });
    }

    // Save reply to admin_notes with timestamp
    const ticket = await base44.asServiceRole.entities.SupportTicket.filter({ id: ticket_id });
    if (ticket.length > 0) {
      const existing = ticket[0].admin_notes || '';
      const timestamp = new Date().toLocaleString('en-CA', { timeZone: 'America/Toronto' });
      const ccNote = cc_emails.length > 0 ? ` (CC: ${cc_emails.join(', ')})` : '';
      const updatedNotes = existing
        ? `${existing}\n\n---\nReply sent by ${user.email} on ${timestamp}${ccNote}:\n${reply_message}`
        : `Reply sent by ${user.email} on ${timestamp}${ccNote}:\n${reply_message}`;
      await base44.asServiceRole.entities.SupportTicket.update(ticket_id, {
        admin_notes: updatedNotes,
        status: 'in_progress',
      });
    }

    return Response.json({ success: true });
  } catch (error) {
    console.error('replySupportTicket error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});