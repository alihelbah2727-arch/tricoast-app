// The rough materials "list is ready" notification.
//
// Sent the moment a rough materials list has actually been saved — never when a run merely
// starts — so a PM (or the admins) is only ever told about a list that exists. saveRoughMaterials
// is the single place a rough materials list is written, whether the run was started by Payment 1
// being verified, by documentation completing, or by hand.

import { schedulingUserCoversDistrict } from './districtRecipients.ts';

const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const FROM = 'Tri Coast Renovations <noreply@tricoast-os.com>';
const APP_URL = 'https://tricoast-os.com';

async function sendEmail(apiKey: string, payload: Record<string, unknown>) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (res.ok) return { ok: true, details: '' };
    return { ok: false, details: await res.text().catch(() => '') };
  } catch (e) {
    return { ok: false, details: (e as Error)?.message || String(e) };
  } finally {
    clearTimeout(timer);
  }
}

function detailsTable(rows: Array<[string, string]>) {
  return `
    <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;">
      <table style="width: 100%; border-collapse: collapse;">
        ${rows
          .map(
            ([label, value]) => `
          <tr>
            <td style="padding: 6px 0; color: #6b7280; font-size: 14px;"><strong>${label}:</strong></td>
            <td style="padding: 6px 0; font-size: 14px;">${value}</td>
          </tr>`
          )
          .join('')}
      </table>
    </div>`;
}

function emailShell({
  accent,
  heading,
  subheading,
  bodyHtml,
  ctaLabel,
  ctaUrl,
  footer,
}: {
  accent: string;
  heading: string;
  subheading: string;
  bodyHtml: string;
  ctaLabel: string;
  ctaUrl: string;
  footer: string;
}) {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: ${accent}; padding: 20px; border-radius: 8px 8px 0 0;">
        <h1 style="color: white; margin: 0; font-size: 20px;">${heading}</h1>
        <p style="color: #93c5fd; margin: 5px 0 0 0; font-size: 14px;">${subheading}</p>
      </div>
      <div style="background: #f8fafc; padding: 24px; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 8px 8px;">
        ${bodyHtml}
        <div style="text-align: center; margin: 24px 0;">
          <a href="${ctaUrl}" style="display: inline-block; padding: 12px 28px; background: #F26522; color: white; text-decoration: none; border-radius: 6px; font-weight: 700; font-size: 14px;">${ctaLabel}</a>
        </div>
        <p style="color: #6b7280; font-size: 13px; margin-top: 20px;">${footer}</p>
      </div>
    </div>`;
}

/**
 * Tells the assigned Project Manager that a rough materials list is ready for review, or — when
 * no PM is assigned yet — alerts the admins so the list gets an owner.
 */
export async function notifyPmRoughMaterialsSaved({
  base44,
  quote,
  listId = '',
  itemCount = 0,
}: {
  base44: any;
  quote: any;
  listId?: string;
  itemCount?: number;
}) {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  if (!apiKey) {
    console.warn('RESEND_API_KEY not set — skipping rough materials ready notification');
    return { skipped: 'No RESEND_API_KEY' };
  }
  if (!quote?.id) return { skipped: 'No quote linked' };

  const quoteNumber = quote.quote_number || '';
  const customerName = quote.customer_name || 'Customer';
  const renovationType = quote.renovation_type || '';
  const pmEmail = String(quote.project_manager_email || '').trim();
  const pmName = quote.project_manager_name || 'Project Manager';

  const rows: Array<[string, string]> = [
    ['Customer', customerName],
    ['Quote #', quoteNumber],
  ];
  if (renovationType) rows.push(['Renovation Type', renovationType]);
  if (itemCount) rows.push(['Items on list', String(itemCount)]);
  const typeSuffix = renovationType ? ` — ${renovationType}` : '';

  if (pmEmail) {
    const subject = `Action Required: Rough Materials Ready for Review — ${quoteNumber} (${customerName})`;
    const html = emailShell({
      accent: '#1B2A4A',
      heading: 'Rough Materials List — Action Required',
      subheading: `Ready for review · ${quoteNumber}`,
      bodyHtml: `
        <p style="color: #374151; font-size: 15px;">Hi ${pmName},</p>
        <p style="color: #374151; font-size: 15px;">
          The Rough Materials Advisor has generated a rough materials list for
          <strong>${customerName}</strong> (${quoteNumber}${typeSuffix}) and it is ready for your review.
        </p>
        ${detailsTable(rows)}
        <p style="color: #374151; font-size: 15px;">
          Please review the generated list, verify quantities and SKUs, and confirm it is ready for purchasing.
        </p>`,
      ctaLabel: 'Review Rough Materials List',
      ctaUrl: `${APP_URL}/rough-materials-advisor`,
      footer: 'This list was generated automatically for this job and is waiting on your review.',
    });

    const send = await sendEmail(apiKey, { from: FROM, to: [pmEmail], subject, html });
    if (!send.ok) {
      console.error('Failed to send PM rough materials ready email:', send.details);
      return { error: 'PM email failed', details: send.details };
    }

    await base44.asServiceRole.entities.EmailLog.create({
      type: 'general',
      quote_id: quote.id,
      quote_number: quoteNumber,
      customer_name: customerName,
      recipient_email: pmEmail,
      recipients: pmEmail,
      subject,
      sent_by_email: 'system',
      status: 'success',
      details: `Rough materials list ${listId} saved — PM notified for review`,
    }).catch((e: any) => console.error('EmailLog write failed:', e?.message || e));

    console.log(`Rough materials ready notification sent to PM ${pmEmail} for quote ${quoteNumber}`);
    return { pm_notified: pmEmail, subject };
  }

  // No PM assigned yet — the list still needs an owner, so alert the admins.
  const allUsers = await base44.asServiceRole.entities.User.list().catch(() => []);
  const adminEmails = allUsers
    .filter((u: any) => u.role === 'admin' || (u.role === 'scheduling' && schedulingUserCoversDistrict(u, quote.district)))
    .map((u: any) => u.email)
    .filter(Boolean);
  if (adminEmails.length === 0) return { skipped: 'No PM assigned and no admins to notify' };

  const subject = `⚠️ Action Required: Assign PM for ${quoteNumber} (${customerName}) — Rough Materials Ready`;
  const html = emailShell({
    accent: '#dc2626',
    heading: '⚠️ Action Required: Assign Project Manager',
    subheading: `Rough materials ready · ${quoteNumber}`,
    bodyHtml: `
      <p style="color: #374151; font-size: 15px;">
        The rough materials list for <strong>${customerName}</strong> (${quoteNumber}${typeSuffix}) is ready,
        but <strong>no Project Manager is assigned</strong> to this job.
      </p>
      <p style="color: #374151; font-size: 15px;">
        Assign a Project Manager so the list can be reviewed and released to purchasing.
      </p>
      ${detailsTable(rows)}`,
    ctaLabel: 'Assign Project Manager Now',
    ctaUrl: `${APP_URL}/quote/${quote.id}`,
    footer: 'Once a PM is assigned, they will automatically receive the rough materials review notification.',
  });

  const send = await sendEmail(apiKey, { from: FROM, to: adminEmails, subject, html });
  if (!send.ok) {
    console.error('Failed to send admin PM-assignment alert:', send.details);
    return { error: 'Admin alert failed', details: send.details };
  }

  await base44.asServiceRole.entities.EmailLog.create({
    type: 'general',
    quote_id: quote.id,
    quote_number: quoteNumber,
    customer_name: customerName,
    recipient_email: adminEmails.join(', '),
    recipients: adminEmails.join(', '),
    subject,
    sent_by_email: 'system',
    status: 'success',
    details: `Rough materials list ${listId} saved with no PM assigned — admins alerted to assign one`,
  }).catch((e: any) => console.error('EmailLog write failed:', e?.message || e));

  console.log(`Admin PM-assignment alert sent for quote ${quoteNumber}`);
  return { admins_alerted: adminEmails.length };
}