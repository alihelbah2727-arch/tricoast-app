import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    // Get all active leads (not closed)
    const leads = await base44.asServiceRole.entities.Lead.filter({});
    const now = new Date();
    const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);

    const staleLeads = leads.filter(lead => {
      // Skip terminal statuses
      if (['Lost', 'Sold', 'No Opportunity'].includes(lead.status)) return false;
      // Must have an assigned rep
      if (!lead.assigned_to_email) return false;
      // Check last update
      const lastUpdate = new Date(lead.updated_date);
      return lastUpdate < threeDaysAgo;
    });

    if (staleLeads.length === 0) {
      return Response.json({ message: 'No stale leads found', sent: 0 });
    }

    const allUsers = await base44.asServiceRole.entities.User.list();
    const repEmailSet = new Set(staleLeads.map(l => l.assigned_to_email).filter(Boolean));
    const candidateReps = allUsers.filter(u => repEmailSet.has(u.email));
    const eligibleReps = await filterRecipientsByNotificationRule(base44, 'stale_lad_reminder', candidateReps);
    const eligibleRepEmails = new Set(eligibleReps.map(u => u.email));

    // Group stale leads by assigned rep
    const byRep = {};
    for (const lead of staleLeads) {
      const email = lead.assigned_to_email;
      if (!byRep[email]) byRep[email] = { name: lead.assigned_to_name || email, leads: [] };
      byRep[email].leads.push(lead);
    }

    let emailsSent = 0;

    for (const [repEmail, { name, leads: repLeads }] of Object.entries(byRep)) {
      if (!eligibleRepEmails.has(repEmail)) continue;
      const leadRows = repLeads.map(lead => {
        const daysSince = Math.floor((now - new Date(lead.updated_date)) / (24 * 60 * 60 * 1000));
        return `
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 10px 12px; font-weight: 500;">${lead.customer_name}</td>
            <td style="padding: 10px 12px; color: #64748b;">${lead.renovation_type || '—'}</td>
            <td style="padding: 10px 12px; color: #64748b;">${lead.status}</td>
            <td style="padding: 10px 12px; color: #ef4444; font-weight: 600;">${daysSince} day${daysSince !== 1 ? 's' : ''}</td>
          </tr>`;
      }).join('');

      const emailBody = `
        <div style="font-family: Inter, sans-serif; max-width: 600px; margin: 0 auto; background: #f8fafc; padding: 24px;">
          <div style="background: white; border-radius: 12px; padding: 32px; box-shadow: 0 1px 3px rgba(0,0,0,0.1);">
            <h2 style="margin: 0 0 8px; color: #1e293b; font-size: 20px;">Leads Needing Attention</h2>
            <p style="margin: 0 0 24px; color: #64748b;">Hi ${name}, the following leads haven't been updated in 3+ days and may need a follow-up:</p>
            <table style="width: 100%; border-collapse: collapse; border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden;">
              <thead>
                <tr style="background: #f1f5f9;">
                  <th style="padding: 10px 12px; text-align: left; font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase;">Customer</th>
                  <th style="padding: 10px 12px; text-align: left; font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase;">Renovation</th>
                  <th style="padding: 10px 12px; text-align: left; font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase;">Status</th>
                  <th style="padding: 10px 12px; text-align: left; font-size: 12px; color: #64748b; font-weight: 600; text-transform: uppercase;">Last Update</th>
                </tr>
              </thead>
              <tbody>${leadRows}</tbody>
            </table>
            <p style="margin: 24px 0 0; color: #94a3b8; font-size: 13px;">Log in to the Tri Coast app to update these leads and keep the pipeline moving.</p>
          </div>
        </div>`;

      await base44.asServiceRole.integrations.Core.SendEmail({
        to: repEmail,
        subject: `⚠️ ${repLeads.length} Lead${repLeads.length !== 1 ? 's' : ''} Need${repLeads.length === 1 ? 's' : ''} Follow-Up`,
        body: emailBody,
      });

      emailsSent++;
    }

    return Response.json({ message: `Reminders sent to ${emailsSent} rep(s)`, sent: emailsSent, stale_leads: staleLeads.length });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});