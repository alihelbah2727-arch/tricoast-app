import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    // Get all sales reps (role = 'user')
    const reps = await base44.asServiceRole.entities.User.filter({ role: 'user' });
    
    if (!reps || reps.length === 0) {
      return Response.json({ message: 'No sales reps found' });
    }

    const eligibleReps = await filterRecipientsByNotificationRule(base44, 'weekly_rep_summary', reps);
    if (eligibleReps.length === 0) {
      return Response.json({ message: 'Weekly rep summary disabled by notification rules.' });
    }

    const results = [];

    // Process each sales rep
    for (const rep of eligibleReps) {
      // Get all quotes assigned to this rep
      const quotes = await base44.asServiceRole.entities.Quote.filter({ sales_rep_email: rep.email });
      
      if (!quotes || quotes.length === 0) continue;

      // Filter pending quotes (status = "Pending" only)
      const pendingQuotes = quotes.filter(q => q.status === 'Pending');
      
      // Find deadline alerts: quotes in "Sent" status for 7+ days
      const deadlineAlerts = pendingQuotes.filter(q => {
        if (q.status !== 'Sent' || !q.quote_date) return false;
        const quoteDate = new Date(q.quote_date);
        const daysSinceSent = Math.floor((Date.now() - quoteDate.getTime()) / (1000 * 60 * 60 * 24));
        return daysSinceSent >= 7;
      });

      // Send email to rep
      const emailBody = generateEmailHTML(rep.full_name, pendingQuotes, deadlineAlerts);
      
      try {
        await base44.integrations.Core.SendEmail({
          to: rep.email,
          subject: `Weekly Summary: ${pendingQuotes.length} Pending Quotes`,
          body: emailBody,
          from_name: 'Tri Coast OS'
        });
        results.push({ rep: rep.email, status: 'sent', pendingCount: pendingQuotes.length });
      } catch (emailError) {
        results.push({ rep: rep.email, status: 'failed', error: emailError.message });
      }
    }

    // Send summary to global CC emails
    const ccEmails = await getNotificationCCEmails(base44);
    for (const ccEmail of ccEmails) {
      try {
        await base44.asServiceRole.integrations.Core.SendEmail({
          to: ccEmail,
          subject: `[CC] Weekly Rep Summary — ${results.length} reps processed`,
          body: `<p>Weekly rep summary emails have been sent to ${results.length} sales representative(s).</p><p style="color:#888;font-size:12px;">This is a CC copy of an automated Tri Coast notification.</p>`,
          from_name: 'Tri Coast OS',
        });
      } catch (e) {
        console.error('CC email error:', e.message);
      }
    }

    return Response.json({ 
      message: 'Weekly summary emails processed',
      results 
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});

function generateEmailHTML(repName, pendingQuotes, deadlineAlerts) {
  const quotesHTML = pendingQuotes.map(q => `
    <tr>
      <td style="padding: 8px; border-bottom: 1px solid #e0e0e0;">#${q.quote_number || 'N/A'}</td>
      <td style="padding: 8px; border-bottom: 1px solid #e0e0e0;">${q.customer_name}</td>
      <td style="padding: 8px; border-bottom: 1px solid #e0e0e0;">${q.status}</td>
      <td style="padding: 8px; border-bottom: 1px solid #e0e0e0;">$${q.total?.toLocaleString() || '0'}</td>
    </tr>
  `).join('');

  const alertsHTML = deadlineAlerts.length > 0 ? `
    <div style="margin-top: 20px; padding: 12px; background: #fff3cd; border-left: 4px solid #ffc107;">
      <strong style="color: #856404;">⚠️ Action Required: ${deadlineAlerts.length} Quote(s) Pending 7+ Days</strong>
      <ul style="margin: 10px 0; padding-left: 20px; color: #856404;">
        ${deadlineAlerts.map(q => `<li>#${q.quote_number} - ${q.customer_name}</li>`).join('')}
      </ul>
    </div>
  ` : '';

  return `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #333;">
      <div style="background: #f8f9fa; padding: 20px; border-radius: 8px; margin-bottom: 20px;">
        <h2 style="margin: 0; color: #1a202c;">Weekly Sales Summary</h2>
        <p style="margin: 8px 0 0 0; color: #666; font-size: 14px;">Week of ${new Date().toLocaleDateString()}</p>
      </div>

      <p>Hi ${repName},</p>
      <p>Here's your weekly summary from Tri Coast OS:</p>

      <div style="margin: 20px 0;">
        <h3 style="color: #1a202c; border-bottom: 2px solid #e0e0e0; padding-bottom: 8px;">Your Pending Quotes (${pendingQuotes.length} total)</h3>
        <table style="width: 100%; border-collapse: collapse;">
          <thead>
            <tr style="background: #f0f0f0;">
              <th style="padding: 10px; text-align: left; border-bottom: 2px solid #ddd;">Quote #</th>
              <th style="padding: 10px; text-align: left; border-bottom: 2px solid #ddd;">Customer</th>
              <th style="padding: 10px; text-align: left; border-bottom: 2px solid #ddd;">Status</th>
              <th style="padding: 10px; text-align: left; border-bottom: 2px solid #ddd;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${quotesHTML || '<tr><td colspan="4" style="padding: 8px; text-align: center; color: #999;">No pending quotes</td></tr>'}
          </tbody>
        </table>
      </div>

      ${alertsHTML}

      <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #e0e0e0; font-size: 12px; color: #999;">
        <p>This is an automated message from Tri Coast OS. Follow up on pending quotes to keep your pipeline moving!</p>
      </div>
    </div>
  `;
}