import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

const STATUS_LABELS: Record<string, string> = {
  open: 'Open',
  in_progress: 'In Progress',
  resolved: 'Resolved',
};

const STATUS_NOTES: Record<string, string> = {
  open: 'This ticket has been reopened and is back in the support queue.',
  in_progress: 'Our support team is actively working on this ticket.',
  resolved: 'This ticket has been marked as resolved. If anything is still not working, just reply to this email and we will pick it back up.',
};

const LOGO_URL = 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/7d79be8af_download6.png';
const APP_URL = 'https://tricoast-os.com';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');

// Reporter mailboxes on the company domain filter the platform's default sender,
// so ticket updates go out through the app's verified branded domain — the same
// path every other staff-facing notification in Tri Coast OS uses. The platform
// integration is only the fallback when the branded key is not configured.
async function sendBranded(to: string, subject: string, html: string, text: string): Promise<string | null> {
  if (!RESEND_API_KEY) return null;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      // A monitored sender with a real Reply-To, a plain-text alternative and the
      // reporter's own address in the body: HTML-only mail from a no-reply address
      // is what staff mailboxes on the company domain filter most aggressively.
      from: 'Tri Coast OS Support <support@tricoast-os.com>',
      reply_to: 'techsupport@tricoastrenos.com',
      to,
      subject,
      html: `<!DOCTYPE html><html><head><meta charset="UTF-8"/></head><body style="margin:0;padding:0;">${html}</body></html>`,
      text,
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Resend error: ${err}`);
  }
  const payload = await res.json().catch(() => ({}));
  return payload?.id || 'sent';
}

// Emails the ticket reporter whenever an admin changes the ticket's status.
// Called after the status has already been saved, so a mail failure never
// reverts the ticket — the caller reports the failure instead.
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    const user = await base44.auth.me();
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (user.role !== 'admin') {
      return Response.json({ error: 'Only an admin can change a ticket status' }, { status: 403 });
    }

    const { ticket_id, previous_status, new_status } = await req.json();
    if (!ticket_id || !new_status) {
      return Response.json({ error: 'ticket_id and new_status are required' }, { status: 400 });
    }
    // Only an actual status change notifies anyone.
    if (previous_status && previous_status === new_status) {
      return Response.json({ success: true, skipped: 'no_status_change' });
    }

    const ticket = await base44.asServiceRole.entities.SupportTicket.get(ticket_id);
    if (!ticket) {
      return Response.json({ error: 'Ticket not found' }, { status: 404 });
    }

    const to = String(ticket.reporter_email || '').trim();
    if (!to) {
      return Response.json({ success: true, skipped: 'no_reporter_email' });
    }

    const label = STATUS_LABELS[new_status] || new_status;
    const note = STATUS_NOTES[new_status] || `The status of your support ticket is now ${label}.`;
    const reporterName = ticket.reporter_name || 'there';
    const ticketUrl = `${APP_URL}/support-tickets?ticket=${ticket.id}`;
    const excerpt = String(ticket.message || '').slice(0, 600).replace(/\n/g, '<br/>');
    // On resolution the admin's notes explain what was done, so they are shown
    // to the reporter. Other status changes never include internal notes.
    const resolutionNotes = new_status === 'resolved'
      ? String(ticket.admin_notes || '').trim().replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c] as string)).replace(/\n/g, '<br/>')
      : '';

    const subject = `Support Ticket Update: ${label}`;

    const bodyHtml = `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;background:#f6f7f9;padding:24px;">
  <div style="background:#f35f20;border-radius:10px 10px 0 0;padding:18px 24px;">
    <img src="${LOGO_URL}" alt="Tri Coast OS" style="max-width:170px;height:auto;display:block;margin-bottom:6px;" />
    <div style="font-size:12px;font-weight:700;color:#000000;">Tri Coast OS Support</div>
  </div>
  <div style="background:#ffffff;border:1px solid #e5e7eb;border-top:none;border-radius:0 0 10px 10px;padding:24px;color:#141d2e;font-size:15px;line-height:1.6;">
    <h2 style="margin:0 0 12px;font-size:20px;color:#141d2e;">Your support ticket is now ${label}</h2>
    <p style="margin:0 0 12px;">Hi ${reporterName},</p>
    <p style="margin:0 0 16px;">${note}</p>

    <div style="border-left:4px solid #f35f20;background:#f9fafb;padding:12px 16px;border-radius:6px;margin-bottom:20px;">
      <div style="font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#6a7181;margin-bottom:6px;">
        ${ticket.category ? ticket.category.replace(/_/g, ' ') : 'support'} ticket
      </div>
      <div style="color:#141d2e;font-size:14px;">${excerpt}</div>
    </div>

    ${resolutionNotes ? `<div style="border-left:4px solid #16a34a;background:#f0fdf4;padding:12px 16px;border-radius:6px;margin-bottom:20px;">
      <div style="font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#166534;margin-bottom:6px;">Resolution notes</div>
      <div style="color:#141d2e;font-size:14px;">${resolutionNotes}</div>
    </div>` : ''}

    <p style="margin:0 0 20px;">
      <a href="${ticketUrl}" style="display:inline-block;padding:12px 22px;background-color:#f35f20;color:#000000;text-decoration:none;border-radius:10px;font-weight:700;">View Support Ticket</a>
    </p>

    <p style="margin:0;color:#6a7181;font-size:13px;">
      You are receiving this because you submitted this ticket. Reply to this email if you need anything else.
    </p>
  </div>
</div>`.trim();

    const textBody = [
      `Hi ${reporterName},`,
      '',
      `Your support ticket is now ${label}.`,
      note,
      '',
      `Ticket: ${String(ticket.message || '').slice(0, 600)}`,
      resolutionNotes ? `Resolution notes: ${String(ticket.admin_notes || '').trim()}` : '',
      '',
      `View your ticket: ${ticketUrl}`,
      '',
      'You are receiving this because you submitted this ticket. Reply to this email if you need anything else.',
    ].filter((line) => line !== null && line !== undefined).join('\n');

    // Two independent delivery routes. The branded sender and the platform sender
    // leave from different infrastructure, so a suppression or filter on one route
    // can never silence the notification on its own.
    const attempts: Array<{ via: string; ok: boolean; providerId?: string | null }> = [];

    try {
      const providerId = await sendBranded(to, subject, bodyHtml, textBody);
      if (providerId) attempts.push({ via: 'resend', ok: true, providerId });
    } catch (e) {
      console.error('Branded ticket email failed:', (e as Error).message);
    }

    try {
      await base44.asServiceRole.integrations.Core.SendEmail({
        to,
        subject,
        body: bodyHtml,
        text: textBody,
        from_name: 'Tri Coast OS Support',
        category: 'transactional',
      });
      attempts.push({ via: 'platform', ok: true });
    } catch (e) {
      console.error('Platform ticket email failed:', (e as Error).message);
    }

    if (attempts.length === 0) {
      return Response.json({ error: 'The reporter could not be emailed by either mail route.' }, { status: 502 });
    }

    // Every ticket notification is recorded in Email Logs, one row per route that
    // accepted it, so the send can always be checked after a status change.
    for (const attempt of attempts) {
      try {
        await base44.asServiceRole.entities.EmailLog.create({
          type: 'general',
          direction: 'outbound',
          recipient_email: to,
          recipients: to,
          customer_name: ticket.reporter_name || '',
          subject,
          sent_by_email: user.email,
          status: attempt.via === 'resend' ? 'sent' : 'success',
          sent_at: new Date().toISOString(),
          resend_email_id: attempt.providerId || '',
          details: `Support ticket marked ${label} — sent via ${attempt.via}`,
        });
      } catch (e) {
        console.error('Ticket email log failed:', (e as Error).message);
      }
    }

    return Response.json({ success: true, emailed_to: to, status: new_status, routes: attempts.map(a => a.via) });
  } catch (error) {
    console.error('notifySupportTicketStatus error:', error);
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
});