import { createClientFromRequest } from 'npm:@base44/sdk@0.8.43';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';
import { getTriCoastLogoImg } from '../../shared/triCoastLogo.ts';
import { getLeadAssignmentWatchers } from '../../shared/leadAssignmentWatchers.ts';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');

// Branded direct send via Resend using the verified tricoast-os.com domain.
// Mirrors the assignment email sent by parseOutlookLeadEmail so reps get the
// same branded notification regardless of whether the lead was assigned
// automatically (intake) or manually (Edit Info in the lead details).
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

function esc(v: any): string {
  if (v === null || v === undefined) return '';
  return String(v)
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"');
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { lead_id, assigned_to_email, assigned_to_name, assigned_by_email } = await req.json();

    if (!lead_id) return Response.json({ error: 'lead_id is required' }, { status: 400 });
    const newRepEmail = (assigned_to_email || '').trim().toLowerCase();
    if (!newRepEmail) return Response.json({ success: true, skipped: true, reason: 'no_assignee' });

    // Fetch the current lead so notification reflects the latest saved fields.
    let lead: any = null;
    try {
      lead = await base44.asServiceRole.entities.Lead.get(lead_id);
    } catch (e) {
      return Response.json({ error: 'Could not load lead: ' + e.message }, { status: 500 });
    }
    if (!lead) return Response.json({ error: 'Lead not found' }, { status: 404 });

    // Only notify if the rep we're being asked about is actually the current assignee
    // (guards against stale calls landing after a further reassignment).
    if ((lead.assigned_to_email || '').trim().toLowerCase() !== newRepEmail) {
      return Response.json({ success: true, skipped: true, reason: 'assignee_changed' });
    }

    // Don't notify if the rep is assigning to themselves — no need to email yourself.
    if (assigned_by_email && assigned_by_email.trim().toLowerCase() === newRepEmail) {
      return Response.json({ success: true, skipped: true, reason: 'self_assignment' });
    }

    const assignedName = assigned_to_name || lead.assigned_to_name || newRepEmail;

    // Mark when the rep received this assignment (used for the Lead Intake badge + timestamp).
    try {
      await base44.asServiceRole.entities.Lead.update(lead_id, {
        assigned_at: new Date().toISOString(),
      });
    } catch (e) {
      console.log('Failed to mark assigned_at:', (e as Error).message);
    }

    const ccEmails = await getNotificationCCEmails(base44);
    const watchers = getLeadAssignmentWatchers(newRepEmail, {
      city: lead.city,
      region: lead.region,
      address: lead.address,
      store_name: lead.store_name,
      store_number: lead.store_number,
      renovation_type: lead.renovation_type,
      lead_type: lead.lead_type,
    });
    const cc = Array.from(new Set([
      ...(assigned_by_email ? [assigned_by_email] : []),
      ...watchers,
      ...ccEmails.filter((e: string) => e.toLowerCase() !== newRepEmail && !watchers.includes(e.toLowerCase())),
    ]));

    const subject = `New Lead Assigned: ${lead.customer_name || 'New Lead'}`;
    const bodyHtml = `
<p>Hi ${esc(assignedName)},</p>
<p>This lead has been assigned to you in Tri Coast OS${assigned_by_email ? ` by ${esc(assigned_by_email)}` : ''}.</p>

<table style="border-collapse: collapse; width: 100%; max-width: 600px;">
  <tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold; width: 160px;">Customer Name</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${esc(lead.customer_name)}</td></tr>
  ${lead.booking_id ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Booking ID</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${esc(lead.booking_id)}</td></tr>` : ''}
  ${lead.renovation_type ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Renovation Type</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${esc(lead.renovation_type)}</td></tr>` : ''}
  ${lead.email ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Email</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${esc(lead.email)}</td></tr>` : ''}
  ${lead.phone ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Phone</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${esc(lead.phone)}</td></tr>` : ''}
  ${lead.address ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Address</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${esc(lead.address)}${lead.city ? ', ' + esc(lead.city) : ''}${lead.postal_code ? ' ' + esc(lead.postal_code) : ''}</td></tr>` : ''}
  ${lead.region ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Region</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${esc(lead.region)}</td></tr>` : ''}
  ${lead.store_number ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Store</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">#${esc(lead.store_number)}</td></tr>` : ''}
  ${lead.project_type ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Service</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${esc(lead.project_type)}</td></tr>` : ''}
  ${lead.notes ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Notes</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${esc(lead.notes)}</td></tr>` : ''}
</table>

<p style="margin-top: 16px;">Please follow up with this customer as soon as possible.</p>
<p><a href="https://tricoast-os.base44.app/leads?leadId=${lead.id}" style="display: inline-block; margin-top: 8px; padding: 10px 20px; background-color: #ea580c; color: white; text-decoration: none; border-radius: 6px; font-weight: bold;">View Lead in Tri Coast OS →</a></p>
<p>— Tri Coast OS</p>
    `.trim();

    try {
      await sendBrandedEmail({
        to: newRepEmail,
        cc,
        subject,
        bodyHtml,
        replyTo: assigned_by_email || undefined,
      });
      try {
        await base44.asServiceRole.entities.Lead.update(lead_id, {
          assignment_email_sent_at: new Date().toISOString(),
        });
      } catch (markErr) {
        console.log('Failed to mark assignment_email_sent_at:', (markErr as Error).message);
      }
      try {
        await base44.asServiceRole.entities.EmailLog.create({
          type: 'general',
          recipient_email: newRepEmail,
          recipients: newRepEmail,
          subject,
          customer_name: lead.customer_name || null,
          sent_by_email: assigned_by_email || 'system',
          status: 'success',
          details: `lead_assignment_email|manual_reassign|lead_id=${lead_id}`,
        });
      } catch (logErr) {
        console.log('Failed to log reassignment email:', logErr.message);
      }
      return Response.json({ success: true, notified: newRepEmail });
    } catch (e) {
      try {
        await base44.asServiceRole.entities.EmailLog.create({
          type: 'general',
          recipient_email: newRepEmail,
          recipients: newRepEmail,
          subject,
          customer_name: lead.customer_name || null,
          sent_by_email: assigned_by_email || 'system',
          status: 'failed',
          error_details: (e as Error).message || String(e),
          details: `lead_assignment_email|manual_reassign|lead_id=${lead_id}`,
        });
      } catch (logErr) {
        console.log('Failed to log reassignment email failure:', logErr.message);
      }
      return Response.json({ error: (e as Error).message }, { status: 500 });
    }
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});