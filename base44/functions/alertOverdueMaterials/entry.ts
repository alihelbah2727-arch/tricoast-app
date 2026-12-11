import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);

    // Service-role: this runs as a scheduled job
    const now = new Date();
    const cutoffHours = 48;

    // Build a role-lookup map so each PM recipient can be gated by the notification rule.
    const allUsers = await base44.asServiceRole.entities.User.list();
    const userByEmail = {};
    allUsers.forEach(u => { if (u.email) userByEmail[u.email.toLowerCase()] = u; });

    // Fetch all active sold quotes that have a job start date
    const quotes = await base44.asServiceRole.entities.Quote.filter({
      status: { $in: ['Sold', 'Sold Paid in Full'] },
      is_active: true,
    }, '-job_start_date', 500);

    const alertsTriggered = [];

    for (const quote of quotes) {
      if (!quote.job_start_date) continue;
      if (!quote.project_manager_email) continue;

      const startDate = new Date(quote.job_start_date);
      const hoursUntilStart = (startDate.getTime() - now.getTime()) / (1000 * 60 * 60);

      // Only alert when we are within 48 hours of start (or already past start)
      if (hoursUntilStart > cutoffHours) continue;

      // Required materials for this quote that have not arrived on site
      const overdueItems = await base44.asServiceRole.entities.MaterialLineItem.filter({
        quote_id: quote.id,
        is_required: true,
        received_on_site: { $ne: true },
        material: { $exists: true, $ne: '' },
      });

      if (overdueItems.length === 0) continue;

      // Send alert email to project manager
      const itemList = overdueItems.map(m => `• ${m.material}${m.description ? ` — ${m.description}` : ''}`).join('\n');
      const hoursLabel = hoursUntilStart < 0
        ? `${Math.abs(Math.round(hoursUntilStart))} hours ago (job already started)`
        : `in ${Math.round(hoursUntilStart)} hours`;

      const subject = `⚠️ Required Materials Not Received — ${quote.customer_name} (${quote.quote_number})`;
      const body = `
<strong>High Priority Alert: Required Materials Not Received</strong>

<p>The following required materials for job <strong>${quote.quote_number} — ${quote.customer_name}</strong> have not been received on site. The job is scheduled to start <strong>${hoursLabel}</strong>.</p>

<pre>${itemList}</pre>

<p><strong>Job Details:</strong><br/>
Address: ${quote.customer_address || 'N/A'}<br/>
Start Date: ${quote.job_start_date}<br/>
Renovation: ${quote.renovation_type || 'N/A'}<br/>
Store: ${quote.store_name || 'N/A'}</p>

<p>Please take immediate action to confirm delivery or update the material status.</p>
      `.trim();

      const pmUser = quote.project_manager_email ? userByEmail[quote.project_manager_email.toLowerCase()] : null;
      const eligiblePm = pmUser ? await filterRecipientsByNotificationRule(base44, 'overdue_materials', [pmUser]) : [];
      if (eligiblePm.length === 0) {
        continue; // PM role not enabled for overdue_materials notification rule
      }

      try {
        await base44.asServiceRole.integrations.Core.SendEmail({
          to: quote.project_manager_email,
          subject,
          body,
        });

        alertsTriggered.push({
          quote_number: quote.quote_number,
          pm_email: quote.project_manager_email,
          overdue_count: overdueItems.length,
        });

        console.log(`Alert sent for ${quote.quote_number} to ${quote.project_manager_email} — ${overdueItems.length} overdue items`);
      } catch (emailErr) {
        console.error(`Failed to send alert for ${quote.quote_number}:`, emailErr.message);
      }
    }

    return Response.json({
      checked: quotes.length,
      alerts_sent: alertsTriggered.length,
      alerts: alertsTriggered,
    });
  } catch (error) {
    console.error('alertOverdueMaterials error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
}