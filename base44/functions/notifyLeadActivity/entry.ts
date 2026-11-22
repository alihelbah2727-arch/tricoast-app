import { createClientFromRequest } from 'npm:@base44/sdk@0.8.43';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';
import { getTriCoastLogoImg } from '../../shared/triCoastLogo.ts';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');

function esc(v: any): string {
  if (v === null || v === undefined) return '';
  return String(v)
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"');
}

function isRealEmail(e: any): boolean {
  return !!e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e));
}

// Branded send via Resend using the verified tricoast-os.com domain.
async function sendBrandedEmail({ to, cc, subject, bodyHtml, replyTo }: {
  to: string;
  cc?: string[];
  subject: string;
  bodyHtml: string;
  replyTo?: string;
}): Promise<void> {
  const fullHtml = `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"/></head>
<body style="font-family:Arial,sans-serif;font-size:15px;color:#333;max-width:600px;margin:0 auto;padding:24px;">
  <div style="margin-bottom:24px;padding-bottom:16px;border-bottom:3px solid #F26522;">
    ${getTriCoastLogoImg('max-width:180px;height:auto;display:block;')}
    <div style="font-size:11px;color:#F26522;font-weight:700;margin-top:6px;">The Home Depot's Trusted National Renovator</div>
    <div style="font-size:11px;color:#555;">1-888-510-RENO (7366)</div>
  </div>
  <div>${bodyHtml}</div>
</body>
</html>`;
  const payload: Record<string, any> = {
    from: `Tri Coast OS <noreply@tricoast-os.com>`,
    to,
    subject,
    html: fullHtml,
  };
  if (cc && cc.length) payload.cc = cc;
  if (replyTo) payload.reply_to = replyTo;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Resend error: ${err}`);
  }
}

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();
    const {
      lead_id,
      actor_email,
      actor_name,
      activity_type,
      title,
      notes,
      mentioned_emails,
      is_reply,
      reply_to_name,
    } = body || {};

    if (!lead_id) {
      return Response.json({ error: 'lead_id is required' }, { status: 400 });
    }

    const actorEmail = (actor_email || '').trim().toLowerCase();

    // Load the lead (service role) so we can resolve the assigned rep + customer.
    let lead: any = null;
    try {
      lead = await base44.asServiceRole.entities.Lead.get(lead_id);
    } catch {
      return Response.json({ error: 'Could not load lead' }, { status: 500 });
    }
    if (!lead) {
      return Response.json({ error: 'Lead not found' }, { status: 404 });
    }

    const assignedEmail = (lead.assigned_to_email || '').trim().toLowerCase();

    // Build the recipient set: assigned rep + @mentioned emails, minus the actor.
    const mentioned = Array.isArray(mentioned_emails)
      ? mentioned_emails.map((e: string) => e.trim().toLowerCase()).filter(isRealEmail)
      : [];
    const recipientSet = Array.from(new Set(
      [assignedEmail, ...mentioned].filter((e) => isRealEmail(e) && e !== actorEmail)
    ));

    if (recipientSet.length === 0) {
      return Response.json({ success: true, skipped: true, reason: 'no_recipients' });
    }

    const actorName = actor_name || actor_email || 'A teammate';
    const customerName = lead.customer_name || 'a lead';
    const leadUrl = `https://tricoast-os.base44.app/leads?leadId=${lead_id}`;
    const activityLabel = is_reply
      ? 'replied to an activity'
      : 'logged a new activity';
    const subject = is_reply
      ? `New reply on lead — ${lead.customer_name || ''}`.trim()
      : `New activity on lead — ${lead.customer_name || ''}`.trim();
    const titleText = title || (is_reply ? 'Reply' : 'Activity');

    let notified = 0;
    let failed = 0;

    for (const recipient of recipientSet) {
      const isMention = mentioned.includes(recipient);
      const salutation = recipient === assignedEmail
        ? (lead.assigned_to_name || assignedEmail)
        : recipient;
      const reasonLine = isMention
        ? 'You were @mentioned in this update.'
        : 'An activity was just logged on a lead assigned to you.';

      const bodyHtml = `
<p>Hi ${esc(salutation)},</p>
<p><strong>${esc(actorName)}</strong> ${activityLabel} on the lead for <strong>${esc(customerName)}</strong>.</p>
${reply_to_name ? `<p style="font-size:13px;color:#64748b;">In reply to <strong>${esc(reply_to_name)}</strong>.</p>` : ''}
<p style="margin:16px 0 8px;font-size:13px;color:#64748b;letter-spacing:.04em;text-transform:uppercase;">${esc(titleText)}</p>
${notes ? `<p style="margin:0 0 16px;padding:12px 14px;background:#fff7ed;border-left:3px solid #f97316;border-radius:6px;">${esc(notes)}</p>` : ''}
<p style="margin:0 0 8px;font-size:13px;color:#64748b;">${reasonLine}</p>
<p><a href="${esc(leadUrl)}" style="display:inline-block;margin-top:8px;padding:10px 20px;background-color:#ea580c;color:white;text-decoration:none;border-radius:6px;font-weight:bold;">View Lead in Tri Coast OS →</a></p>
<p>— Tri Coast OS</p>
      `.trim();

      try {
        // Email — cc the actor (sender) so they keep a copy on replies/mentions.
        const cc = await getNotificationCCEmails(base44);
        await sendBrandedEmail({
          to: recipient,
          cc: Array.from(new Set([
            ...(actorEmail ? [actorEmail] : []),
            ...cc.filter((e: string) => e.toLowerCase() !== recipient),
          ])),
          subject,
          bodyHtml,
          replyTo: actorEmail || undefined,
        });
      } catch (e) {
        console.log(`notifyLeadActivity email failed for ${recipient}:`, (e as Error).message);
      }

      // In-app notification (bell).
      try {
        await base44.asServiceRole.entities.Notification.create({
          user_email: recipient,
          type: isMention ? 'mention' : 'comment',
          message: `${actorName} ${activityLabel} on lead "${customerName}": ${titleText}`,
          mentioned_by_email: actor_email || '',
          mentioned_by_name: actorName,
        });
      } catch (e) {
        console.log(`notifyLeadActivity notification failed for ${recipient}:`, (e as Error).message);
      }

      notified++;
    }

    return Response.json({ success: true, notified, recipients: recipientSet });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}