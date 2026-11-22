import { createClientFromRequest } from 'npm:@base44/sdk@0.8.44';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';
import { normalizeEmail } from '../../shared/normalizeEmail.ts';

// Sent monthly (10th) to every consultant (sales rep, role 'user') reminding them
// to clean up their lead flow. Includes a per-status count of their open leads so
// the reminder is actionable.
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    // Consultants = sales reps (role 'user')
    const reps = await base44.asServiceRole.entities.User.filter({ role: 'user' });
    if (!reps || reps.length === 0) {
      return Response.json({ message: 'No consultants found', sent: 0 });
    }

    // Respect notification rules if a 'lead_cleanup_reminder' rule exists; otherwise send to all.
    let eligibleReps;
    try {
      eligibleReps = await filterRecipientsByNotificationRule(base44, 'lead_cleanup_reminder', reps);
    } catch {
      eligibleReps = reps;
    }
    if (!eligibleReps || eligibleReps.length === 0) {
      eligibleReps = reps; // rule not configured / disabled — still send
    }

    const OPEN_STATUSES = ['New', 'In Progress', 'On Hold', 'Pending'];
    const monthName = new Date().toLocaleDateString('en-CA', { month: 'long', year: 'numeric' });
    const results = [];

    for (const rep of eligibleReps) {
      if (!rep.email) continue;

      // Pull this rep's leads
      const leads = await base44.asServiceRole.entities.Lead.filter({ assigned_to_email: rep.email });
      const openLeads = (leads || []).filter(l => OPEN_STATUSES.includes(l.status));

      if (openLeads.length === 0) continue; // nothing to clean up — skip

      const counts = OPEN_STATUSES.reduce((acc, s) => { acc[s] = 0; return acc; }, {});
      openLeads.forEach(l => { counts[l.status] = (counts[l.status] || 0) + 1; });

      const body = buildEmail(rep.full_name || rep.email, counts, openLeads.length, monthName);

      try {
        await base44.integrations.Core.SendEmail({
          to: normalizeEmail(rep.email),
          subject: `Monthly Reminder: Clean Up Your Lead Flow (${openLeads.length} open leads)`,
          body,
          from_name: 'Tri Coast OS',
        });
        results.push({ rep: rep.email, status: 'sent', openLeads: openLeads.length });
      } catch (emailError) {
        results.push({ rep: rep.email, status: 'failed', error: emailError.message });
      }
    }

    return Response.json({ sent: results.filter(r => r.status === 'sent').length, results });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});

function buildEmail(name, counts, total, monthName) {
  const rows = Object.entries(counts)
    .filter(([, n]) => n > 0)
    .map(([status, n]) => `<tr><td style="padding:6px 10px;border-bottom:1px solid #eee;">${status}</td><td style="padding:6px 10px;border-bottom:1px solid #eee;text-align:right;font-weight:600;">${n}</td></tr>`)
    .join('');

  return `<!DOCTYPE html>
<html><body style="font-family:Arial,sans-serif;color:#111;font-size:14px;line-height:1.5;">
  <p>Hi ${name},</p>
  <p>It's the 10th of ${monthName} — time for your monthly lead-flow cleanup.</p>
  <p>You currently have <strong>${total} open lead${total !== 1 ? 's' : ''}</strong> in your pipeline. Please review and update their statuses, follow up with customers, and move any stale leads to the correct stage.</p>
  <table style="border-collapse:collapse;margin:14px 0;min-width:240px;border:1px solid #ddd;">
    <thead><tr style="background:#1B2A4A;color:#fff;"><th style="padding:6px 10px;text-align:left;">Status</th><th style="padding:6px 10px;text-align:right;">Count</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <p><a href="https://tricoast-os.base44.app/leads" style="display:inline-block;padding:10px 20px;background:#F26522;color:#fff;text-decoration:none;border-radius:6px;font-weight:700;">Open Lead Flow</a></p>
  <p style="margin-top:24px;color:#666;font-size:12px;">This is an automated monthly reminder from Tri Coast OS.</p>
</body></html>`;
}