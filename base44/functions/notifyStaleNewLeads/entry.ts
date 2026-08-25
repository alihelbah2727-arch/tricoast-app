import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    const fiveDaysAgo = new Date();
    fiveDaysAgo.setDate(fiveDaysAgo.getDate() - 5);

    // Fetch all 'New' leads
    const newLeads = await base44.asServiceRole.entities.Lead.filter({ status: 'New' }, '-created_date', 500);

    // Filter: created more than 5 days ago
    const staleLeads = newLeads.filter(lead => {
      if (!lead.created_date) return false;
      return new Date(lead.created_date) < fiveDaysAgo;
    });

    if (staleLeads.length === 0) {
      return Response.json({ message: 'No stale new leads found.', count: 0 });
    }

    // Get all sales managers
    const allUsers = await base44.asServiceRole.entities.User.list();
    const salesManagers = allUsers.filter(u => u.role === 'sales_manager');

    if (salesManagers.length === 0) {
      return Response.json({ message: 'No sales managers found to notify.', count: staleLeads.length });
    }

    const eligibleManagers = await filterRecipientsByNotificationRule(base44, 'stale_new_lead', salesManagers);
    if (eligibleManagers.length === 0) {
      return Response.json({ message: 'Stale new lead notification disabled by notification rules.', count: staleLeads.length });
    }

    // Build HTML table of stale leads
    const leadsRows = staleLeads.map(lead => {
      const daysSince = Math.floor((Date.now() - new Date(lead.created_date).getTime()) / (1000 * 60 * 60 * 24));
      return `
        <tr style="border-bottom: 1px solid #f0f0f0;">
          <td style="padding: 8px 12px; font-size: 13px;">${lead.customer_name || '—'}</td>
          <td style="padding: 8px 12px; font-size: 13px; color: #555;">${lead.renovation_type || '—'}</td>
          <td style="padding: 8px 12px; font-size: 13px; color: #555;">${lead.assigned_to_name || '<em>Unassigned</em>'}</td>
          <td style="padding: 8px 12px; font-size: 13px; color: #555;">${lead.region || '—'}</td>
          <td style="padding: 8px 12px; font-size: 13px; font-weight: 600; color: #dc2626;">${daysSince} days</td>
        </tr>`;
    }).join('');

    const emailBody = `
      <div style="font-family: Arial, sans-serif; max-width: 680px; color: #111;">
        <div style="background: #1B2A4A; color: white; padding: 20px 24px; border-radius: 8px 8px 0 0;">
          <h2 style="margin: 0; font-size: 18px;">⚠️ Stale Lead Alert</h2>
          <p style="margin: 6px 0 0; font-size: 13px; opacity: 0.8;">The following leads have been in <strong>New</strong> status for over 5 days with no activity.</p>
        </div>
        <div style="background: #f9fafb; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 8px 8px; overflow: hidden;">
          <table style="width: 100%; border-collapse: collapse;">
            <thead>
              <tr style="background: #f3f4f6;">
                <th style="padding: 10px 12px; font-size: 11px; text-align: left; text-transform: uppercase; color: #6b7280; letter-spacing: 0.5px;">Customer</th>
                <th style="padding: 10px 12px; font-size: 11px; text-align: left; text-transform: uppercase; color: #6b7280; letter-spacing: 0.5px;">Reno Type</th>
                <th style="padding: 10px 12px; font-size: 11px; text-align: left; text-transform: uppercase; color: #6b7280; letter-spacing: 0.5px;">Assigned To</th>
                <th style="padding: 10px 12px; font-size: 11px; text-align: left; text-transform: uppercase; color: #6b7280; letter-spacing: 0.5px;">Region</th>
                <th style="padding: 10px 12px; font-size: 11px; text-align: left; text-transform: uppercase; color: #6b7280; letter-spacing: 0.5px;">Days Stale</th>
              </tr>
            </thead>
            <tbody>${leadsRows}</tbody>
          </table>
        </div>
        <p style="font-size: 12px; color: #9ca3af; margin-top: 16px; text-align: center;">
          Tri Coast OS · Automated Lead Alert · ${new Date().toLocaleDateString('en-CA', { dateStyle: 'long' })}
        </p>
      </div>`;

    // Send email to each sales manager
    const results = await Promise.all(eligibleManagers.map(manager =>
      base44.asServiceRole.integrations.Core.SendEmail({
        to: manager.email,
        subject: `⚠️ ${staleLeads.length} Lead${staleLeads.length > 1 ? 's' : ''} Stuck in "New" for 5+ Days`,
        body: emailBody,
      })
    ));

    return Response.json({
      message: `Notified ${eligibleManagers.length} sales manager(s) about ${staleLeads.length} stale lead(s).`,
      stale_count: staleLeads.length,
      managers_notified: eligibleManagers.map(m => m.email),
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});