import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const MAX_ATTACHMENTS = 10;

// Screenshots arrive as plain URLs or {name,url,type} objects depending on the
// caller; normalise both into the shape SupportTicket.attachments stores.
const normalizeAttachments = (raw) => {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, index) => {
      if (!item) return null;
      if (typeof item === 'string') return { name: `Screenshot ${index + 1}`, url: item, type: '' };
      const url = item.url || item.file_url || '';
      if (!url) return null;
      return {
        name: item.name || `Screenshot ${index + 1}`,
        url,
        type: item.type || '',
      };
    })
    .filter(Boolean)
    .slice(0, MAX_ATTACHMENTS);
};

const isImageAttachment = (att) =>
  String(att.type || '').startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp)$/i.test(att.name || att.url);

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();
    const { message, user_name, user_email, type, category, conversation_id, file_urls } = body;

    if (!message) {
      return Response.json({ error: 'Message is required' }, { status: 400 });
    }

    const attachments = normalizeAttachments(file_urls);

    // Save ticket to database using service role
    const ticketData = {
      reporter_name: user_name || 'Unknown',
      reporter_email: user_email || '',
      type: type || 'direct',
      category: category || (type === 'bug' ? 'bug' : 'general'),
      message,
      status: 'open',
      attachments,
    };
    if (conversation_id) ticketData.conversation_id = conversation_id;
    const ticket = await base44.asServiceRole.entities.SupportTicket.create(ticketData);
    const ticketUrl = `https://tricoast-os.com/support-tickets?ticket=${ticket.id}`;

    const CATEGORY_LABELS = {
      bug: '🐛 Bug Report',
      operations: '⚙️ Operations & Scheduling',
      sales: '📋 Quote & Sales',
      finance: '💰 Finance & Commission',
      hr: '👥 Onboarding & HR',
      general: '📬 General Support',
    };

    const categoryLabel = CATEGORY_LABELS[category] || CATEGORY_LABELS.general;

    const subject = `[${categoryLabel}] Support Ticket from ${user_name || user_email}`;

    const attachmentsHtml = attachments.length
      ? `
      <p><strong>Screenshots / attachments (${attachments.length}):</strong></p>
      <p>
        ${attachments
          .map((att, i) =>
            isImageAttachment(att)
              ? `<a href="${att.url}" style="display:inline-block;margin:0 8px 8px 0;"><img src="${att.url}" alt="${att.name || `Screenshot ${i + 1}`}" width="180" style="border:1px solid #e5e7eb;border-radius:8px;" /></a>`
              : `<a href="${att.url}" style="display:inline-block;margin:0 8px 8px 0;padding:6px 10px;border:1px solid #e5e7eb;border-radius:8px;color:#141d2e;text-decoration:none;">${att.name || `Attachment ${i + 1}`}</a>`
          )
          .join('')}
      </p>`
      : '';

    const bodyHtml = `
      <p><strong>A support ticket was submitted by ${user_name || 'a user'} (${user_email}):</strong></p>
      <p><strong>Category:</strong> ${categoryLabel}</p>
      <blockquote style="border-left: 4px solid #e5e7eb; padding-left: 12px; color: #374151;">
        ${message.replace(/\n/g, '<br/>')}
      </blockquote>
      ${attachmentsHtml}
      <p style="margin:24px 0;">
        <a href="${ticketUrl}" style="display:inline-block;padding:12px 22px;background-color:#f35f20;color:#000000;text-decoration:none;border-radius:10px;font-weight:700;">View Support Ticket</a>
      </p>
      <p>Please log into the app to follow up.</p>
    `;

    // Route support tickets exclusively to the tech support inbox — admins no longer receive these
    await base44.asServiceRole.integrations.Core.SendEmail({
      to: 'techsupport@tricoastrenos.com',
      subject,
      body: bodyHtml,
    });

    return Response.json({ success: true, notified: 1, attachments: attachments.length });
  } catch (error) {
    console.error('notifySupportRequest error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});