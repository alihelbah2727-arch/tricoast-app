import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { findDuplicateClientGroups } from '../../shared/duplicateClientMatch.ts';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

/**
 * Notifies data_admin users of potential DUPLICATE CLIENTS detected across
 * lead records — same/similar service address (incl. unit-number differences),
 * same email, same phone, or same contact name with different contact details.
 * This is client-level duplication, NOT duplicate Lead IDs / Booking IDs.
 */
function escapeHtml(s: any): string {
  return String(s == null ? '' : s)
    .replace(/&/g, '&').replace(/</g, '<').replace(/>/g, '>')
    .replace(/"/g, '"');
}

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);

    const leads = await base44.asServiceRole.entities.Lead.list('-updated_date', 2000);
    const groups = findDuplicateClientGroups(leads);

    if (groups.length === 0) {
      return Response.json({ message: 'No duplicate client groups found.', count: 0 });
    }

    // Data_Admin only — never consultants / sales reps. Users without an email
    // address are excluded by the read itself.
    const dataAdmins = await base44.asServiceRole.entities.User.filter({
      role: 'data_admin',
      email: { $ne: '' },
    });

    if (dataAdmins.length === 0) {
      return Response.json({ message: 'No data_admin users to notify.', groups: groups.length });
    }

    const eligibleDataAdmins = await filterRecipientsByNotificationRule(base44, 'duplicate_lead', dataAdmins);
    if (eligibleDataAdmins.length === 0) {
      return Response.json({ message: 'Duplicate-lead notification disabled by notification rules.', groups: groups.length });
    }

    const totalLeads = groups.reduce((n, g) => n + g.leads.length, 0);

    const groupBlocks = groups.slice(0, 25).map((g) => {
      const rows = g.leads.map((l) => `
        <tr style="border-bottom: 1px solid #f0f0f0;">
          <td style="padding: 8px 12px; font-size: 13px;">${escapeHtml(l.customer_name || '—')}</td>
          <td style="padding: 8px 12px; font-size: 13px; color: #555;">${escapeHtml(l.lead_number || l.booking_id || '—')}</td>
          <td style="padding: 8px 12px; font-size: 13px; color: #555;">${escapeHtml(l.email || '—')}</td>
          <td style="padding: 8px 12px; font-size: 13px; color: #555;">${escapeHtml(l.phone || '—')}</td>
          <td style="padding: 8px 12px; font-size: 13px; color: #555;">${escapeHtml([l.address, l.city, l.postal_code].filter(Boolean).join(', ') || '—')}</td>
          <td style="padding: 8px 12px; font-size: 13px; color: #555;">${escapeHtml(l.store_number ? '#' + l.store_number : '—')}</td>
        </tr>`).join('');
      return `
        <div style="margin-bottom: 14px; border: 1px solid #e5e7eb; border-radius: 6px; overflow: hidden;">
          <div style="background: #f3f4f6; padding: 8px 12px; font-size: 12px; font-weight: 600; color: #374151;">
            ${escapeHtml(g.reason)} · ${g.leads.length} leads
          </div>
          <table style="width: 100%; border-collapse: collapse;">
            <thead>
              <tr style="background: #fafafa;">
                <th style="padding: 8px 12px; font-size: 10px; text-align: left; text-transform: uppercase; color: #6b7280;">Customer</th>
                <th style="padding: 8px 12px; font-size: 10px; text-align: left; text-transform: uppercase; color: #6b7280;">Lead #</th>
                <th style="padding: 8px 12px; font-size: 10px; text-align: left; text-transform: uppercase; color: #6b7280;">Email</th>
                <th style="padding: 8px 12px; font-size: 10px; text-align: left; text-transform: uppercase; color: #6b7280;">Phone</th>
                <th style="padding: 8px 12px; font-size: 10px; text-align: left; text-transform: uppercase; color: #6b7280;">Service Address</th>
                <th style="padding: 8px 12px; font-size: 10px; text-align: left; text-transform: uppercase; color: #6b7280;">Store</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>`;
    }).join('');

    const emailBody = `
      <div style="font-family: Arial, sans-serif; max-width: 720px; color: #111;">
        <div style="background: #1B2A4A; color: white; padding: 20px 24px; border-radius: 8px 8px 0 0;">
          <h2 style="margin: 0; font-size: 18px;">🔁 Duplicate Client Review</h2>
          <p style="margin: 6px 0 0; font-size: 13px; opacity: 0.8;">
            ${groups.length} potential duplicate client group${groups.length > 1 ? 's' : ''} involving ${totalLeads} lead${totalLeads > 1 ? 's' : ''} detected. These are the SAME client across multiple lead records — link them in Tri Coast OS.
          </p>
        </div>
        <div style="padding: 16px 0;">
          ${groupBlocks}
        </div>
        <p style="font-size: 12px; color: #9ca3af; margin-top: 16px; text-align: center;">
          Review and link duplicate clients in the Lead Automation page · Tri Coast OS · ${new Date().toLocaleDateString('en-CA', { dateStyle: 'long' })}
        </p>
      </div>`;

    const subject = `🔁 ${groups.length} Duplicate Client Group${groups.length > 1 ? 's' : ''} Need Review`;

    await Promise.all(eligibleDataAdmins.map((u) =>
      base44.asServiceRole.integrations.Core.SendEmail({
        to: u.email,
        subject,
        body: emailBody,
      })
    ));

    return Response.json({
      message: `Notified ${dataAdmins.length} data_admin user(s) about ${groups.length} duplicate client group(s).`,
      group_count: groups.length,
      data_admins_notified: eligibleDataAdmins.map((u) => u.email),
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}