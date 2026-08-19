import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { getTriCoastLogoImg } from '../../shared/triCoastLogo.ts';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
const NUDGE_AFTER_HOURS = 24;

function esc(v: any): string {
  if (v === null || v === undefined) return '';
  return String(v)
    .replace(/&/g, '&')
    .replace(/</g, '<')
    .replace(/>/g, '>')
    .replace(/"/g, '"');
}

// Branded reminder send via Resend using the verified tricoast-os.com domain.
async function sendBrandedEmail({ to, subject, bodyHtml }: {
  to: string;
  subject: string;
  bodyHtml: string;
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
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: `Tri Coast OS <noreply@tricoast-os.com>`,
      to,
      subject,
      html: fullHtml,
    }),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Resend error: ${err}`);
  }
}

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);

    let payload: any = {};
    try { payload = await req.json(); } catch {}
    const dryRun = !!payload.dry_run;

    // Threshold: assigned more than NUDGE_AFTER_HOURS ago.
    const threshold = new Date(Date.now() - NUDGE_AFTER_HOURS * 60 * 60 * 1000);

    // Pull all 'New' leads; we'll filter in-memory since we need an AND on
    // assigned_to_email presence + assigned_at age + no prior nudge.
    const newLeads = await base44.asServiceRole.entities.Lead.filter({ status: 'New' }, '-created_date', 500);

    const candidates = newLeads.filter((l: any) => {
      if (!l.assigned_to_email) return false;
      if (l.lead_nudge_sent_at) return false;
      const assigned = l.assigned_at || l.created_date;
      if (!assigned) return false;
      return new Date(assigned) < threshold;
    });

    if (dryRun) {
      return Response.json({
        success: true,
        dry_run: true,
        considered: candidates.length,
        candidates: candidates.map((l: any) => ({
          lead_id: l.id,
          customer_name: l.customer_name,
          assigned_to_email: l.assigned_to_email,
          assigned_at: l.assigned_at,
          status: l.status,
        })),
      });
    }

    if (candidates.length === 0) {
      return Response.json({ success: true, message: 'No assigned leads need a nudge.', nudged: 0, failed: 0 });
    }

    let nudged = 0;
    let failed = 0;

    for (const lead of candidates) {
      const repEmail = (lead.assigned_to_email || '').trim().toLowerCase();
      const repName = lead.assigned_to_name || repEmail;
      const now = new Date();
      const assignedDate = lead.assigned_at ? new Date(lead.assigned_at) : (lead.created_date ? new Date(lead.created_date) : null);
      const hoursSince = assignedDate ? Math.max(1, Math.floor((now.getTime() - assignedDate.getTime()) / (60 * 60 * 1000))) : null;

      const subject = `Reminder: Follow up with ${lead.customer_name || 'your assigned lead'}`;
      const bodyHtml = `
<p>Hi ${esc(repName)},</p>
<p>This is a friendly reminder that the lead below is still in <strong>New</strong> status${hoursSince ? ` (assigned about ${hoursSince} hour${hoursSince !== 1 ? 's' : ''} ago)` : ''} — it looks like the customer hasn't been contacted yet. Please follow up as soon as possible to keep the pipeline moving.</p>
<table style="border-collapse: collapse; width: 100%; max-width: 600px;">
  <tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold; width: 160px;">Customer Name</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${esc(lead.customer_name)}</td></tr>
  ${lead.booking_id ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Booking ID</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${esc(lead.booking_id)}</td></tr>` : ''}
  ${lead.renovation_type ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Renovation Type</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${esc(lead.renovation_type)}</td></tr>` : ''}
  ${lead.email ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Email</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${esc(lead.email)}</td></tr>` : ''}
  ${lead.phone ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Phone</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${esc(lead.phone)}</td></tr>` : ''}
  ${lead.address ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Address</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${esc(lead.address)}${lead.city ? ', ' + esc(lead.city) : ''}${lead.postal_code ? ' ' + esc(lead.postal_code) : ''}</td></tr>` : ''}
  ${lead.region ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Region</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${esc(lead.region)}</td></tr>` : ''}
  ${lead.store_number ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Store</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">#${esc(lead.store_number)}</td></tr>` : ''}
</table>

<p style="margin-top: 16px;"><a href="https://tricoast-os.base44.app/leads" style="display: inline-block; margin-top: 8px; padding: 10px 20px; background-color: #ea580c; color: white; text-decoration: none; border-radius: 6px; font-weight: bold;">View Lead in Tri Coast OS →</a></p>
<p>— Tri Coast OS</p>
      `.trim();

      try {
        await sendBrandedEmail({ to: repEmail, subject, bodyHtml });
        try {
          await base44.asServiceRole.entities.Lead.update(lead.id, {
            lead_nudge_sent_at: now.toISOString(),
          });
        } catch (markErr) {
          console.log('Failed to mark lead_nudge_sent_at:', (markErr as Error).message);
        }
        try {
          await base44.asServiceRole.entities.EmailLog.create({
            type: 'general',
            recipient_email: repEmail,
            recipients: repEmail,
            subject,
            customer_name: lead.customer_name || null,
            sent_by_email: 'system',
            status: 'success',
            details: `lead_assignment_nudge|lead_id=${lead.id}`,
          });
        } catch (logErr) {
          console.log('Failed to log nudge email:', (logErr as Error).message);
        }
        nudged++;
      } catch (e) {
        try {
          await base44.asServiceRole.entities.EmailLog.create({
            type: 'general',
            recipient_email: repEmail,
            recipients: repEmail,
            subject,
            customer_name: lead.customer_name || null,
            sent_by_email: 'system',
            status: 'failed',
            error_details: (e as Error).message || String(e),
            details: `lead_assignment_nudge|lead_id=${lead.id}`,
          });
        } catch (logErr) {
          console.log('Failed to log nudge email failure:', (logErr as Error).message);
        }
        failed++;
      }
    }

    return Response.json({ success: true, considered: candidates.length, nudged, failed });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}