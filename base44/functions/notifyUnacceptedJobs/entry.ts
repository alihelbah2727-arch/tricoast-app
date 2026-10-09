import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { secrets } from 'base44:runtime';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';
import { schedulingUserCoversDistrict } from '../../shared/districtRecipients.ts';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const isAuth = await base44.auth.isAuthenticated();
    if (!isAuth) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const Resend = (await import('npm:resend@4.0.0')).Resend;
    const resend = new Resend(secrets.get('RESEND_API_KEY'));

    // Get CC emails from AppSettings
    let ccEmails = [];
    try {
      const ccSetting = await base44.asServiceRole.entities.AppSettings.filter({ key: 'notification_cc_emails' });
      if (ccSetting[0]?.value) {
        ccEmails = JSON.parse(ccSetting[0].value).filter(Boolean);
      }
    } catch (e) {
      console.log('No CC emails configured');
    }

    // Find all sold quotes where job_accepted_by_contractor is false or missing
    const soldQuotes = await base44.asServiceRole.entities.Quote.filter({
      status: { $in: ['Sold', 'Sold Paid in Full'] },
      job_accepted_by_contractor: { $ne: true }
    }, '-updated_date', 500);

    // Only quotes that have a trade_contractors assignment
    const unacceptedQuotes = soldQuotes.filter(q => {
      const tc = q.trade_contractors || {};
      return Object.values(tc).some(name => name && name.trim() !== '');
    });

    if (unacceptedQuotes.length === 0) {
      return Response.json({ message: 'No unaccepted jobs found', count: 0 });
    }

    // Get all subcontractors to find their emails
    const allSubcontractors = await base44.asServiceRole.entities.Subcontractor.list('name', 500);
    const subByName = {};
    allSubcontractors.forEach(s => {
      if (s.name) subByName[s.name.toLowerCase()] = s;
    });

    // Get scheduling users
    const allUsers = await base44.asServiceRole.entities.User.list();
    const schedulingUsers = allUsers.filter(u => u.role === 'scheduling' || u.role === 'admin');
    const eligibleSchedulingUsers = await filterRecipientsByNotificationRule(base44, 'unaccepted_job', schedulingUsers);

    // Build per-contractor grouping
    const byContractor = {};
    for (const q of unacceptedQuotes) {
      const tc = q.trade_contractors || {};
      const contractorNames = [...new Set(Object.values(tc).filter(n => n && n.trim()))];
      for (const name of contractorNames) {
        if (!byContractor[name]) byContractor[name] = [];
        byContractor[name].push(q);
      }
    }

    let emailsSent = 0;

    // Notify each contractor about their unaccepted jobs
    for (const [contractorName, jobs] of Object.entries(byContractor)) {
      const sub = subByName[contractorName.toLowerCase()];
      const contractorEmail = sub?.email || sub?.contacts?.[0]?.email || sub?.installer_email;

      if (!contractorEmail) {
        console.log(`No email found for contractor: ${contractorName}`);
        continue;
      }

      const jobRows = jobs.map(j => `
        <tr>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#1e293b;">${j.quote_number || '—'}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${j.customer_name || '—'}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${j.customer_address || '—'}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${j.renovation_type || '—'}</td>
          <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${j.job_start_date || 'TBD'}</td>
        </tr>
      `).join('');

      const contractorHtml = `
        <div style="font-family:Inter,sans-serif;max-width:700px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
          <div style="background:#f97316;padding:24px 32px;">
            <h1 style="color:#fff;font-size:22px;margin:0;font-weight:700;">⚠️ Action Required: Unaccepted Jobs</h1>
            <p style="color:#fff;opacity:0.9;margin:6px 0 0;font-size:14px;">Please log in and accept the following assigned jobs</p>
          </div>
          <div style="padding:28px 32px;">
            <p style="color:#475569;font-size:15px;margin-bottom:20px;">Hi <strong>${contractorName}</strong>,</p>
            <p style="color:#475569;font-size:14px;margin-bottom:20px;">You have <strong>${jobs.length} job${jobs.length > 1 ? 's' : ''}</strong> assigned to you that ${jobs.length > 1 ? 'have' : 'has'} not yet been accepted. Please log in to the Contractor Dashboard and accept ${jobs.length > 1 ? 'them' : 'it'} as soon as possible.</p>
            <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:24px;">
              <thead>
                <tr style="background:#f8fafc;">
                  <th style="padding:10px 12px;text-align:left;font-size:11px;text-transform:uppercase;color:#64748b;border-bottom:2px solid #e2e8f0;">Quote #</th>
                  <th style="padding:10px 12px;text-align:left;font-size:11px;text-transform:uppercase;color:#64748b;border-bottom:2px solid #e2e8f0;">Customer</th>
                  <th style="padding:10px 12px;text-align:left;font-size:11px;text-transform:uppercase;color:#64748b;border-bottom:2px solid #e2e8f0;">Address</th>
                  <th style="padding:10px 12px;text-align:left;font-size:11px;text-transform:uppercase;color:#64748b;border-bottom:2px solid #e2e8f0;">Type</th>
                  <th style="padding:10px 12px;text-align:left;font-size:11px;text-transform:uppercase;color:#64748b;border-bottom:2px solid #e2e8f0;">Start Date</th>
                </tr>
              </thead>
              <tbody>${jobRows}</tbody>
            </table>
            <p style="color:#64748b;font-size:13px;">Please accept each job from your Contractor Dashboard. If you have questions, contact your scheduling coordinator.</p>
          </div>
          <div style="background:#f8fafc;padding:16px 32px;border-top:1px solid #e2e8f0;">
            <p style="color:#94a3b8;font-size:12px;margin:0;">Tri Coast OS — Automated Weekly Reminder</p>
          </div>
        </div>
      `;

      const allToEmails = [contractorEmail, ...ccEmails].filter(Boolean);
      await resend.emails.send({
        from: 'Tri Coast OS <no-reply@tricoastos.com>',
        to: allToEmails,
        subject: `⚠️ Action Required: ${jobs.length} Unaccepted Job${jobs.length > 1 ? 's' : ''} — ${contractorName}`,
        html: contractorHtml,
      });
      emailsSent++;
    }

    // Notify scheduling with a full summary
    // Scheduling users receive only jobs in their own districts; admins and CC
    // recipients receive the full list.
    const buildDigest = (jobs) => {
      const summaryRows = jobs.map(j => {
        const tc = j.trade_contractors || {};
        const contractors = [...new Set(Object.values(tc).filter(n => n))].join(', ');
        return `
          <tr>
            <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:600;color:#1e293b;">${j.quote_number || '—'}</td>
            <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${j.customer_name || '—'}</td>
            <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${j.renovation_type || '—'}</td>
            <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${contractors || '—'}</td>
            <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${j.job_start_date || 'TBD'}</td>
          </tr>
        `;
      }).join('');

      const schedulingHtml = `
        <div style="font-family:Inter,sans-serif;max-width:700px;margin:0 auto;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
          <div style="background:#1e3a5f;padding:24px 32px;">
            <h1 style="color:#fff;font-size:22px;margin:0;font-weight:700;">📋 Weekly: Unaccepted Job Report</h1>
            <p style="color:#fff;opacity:0.9;margin:6px 0 0;font-size:14px;">${jobs.length} assigned job${jobs.length > 1 ? 's' : ''} pending contractor acceptance</p>
          </div>
          <div style="padding:28px 32px;">
            <p style="color:#475569;font-size:14px;margin-bottom:20px;">The following sold jobs have been assigned to contractors but have not been accepted yet. Contractors have been notified via email.</p>
            <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:24px;">
              <thead>
                <tr style="background:#f8fafc;">
                  <th style="padding:10px 12px;text-align:left;font-size:11px;text-transform:uppercase;color:#64748b;border-bottom:2px solid #e2e8f0;">Quote #</th>
                  <th style="padding:10px 12px;text-align:left;font-size:11px;text-transform:uppercase;color:#64748b;border-bottom:2px solid #e2e8f0;">Customer</th>
                  <th style="padding:10px 12px;text-align:left;font-size:11px;text-transform:uppercase;color:#64748b;border-bottom:2px solid #e2e8f0;">Reno Type</th>
                  <th style="padding:10px 12px;text-align:left;font-size:11px;text-transform:uppercase;color:#64748b;border-bottom:2px solid #e2e8f0;">Assigned Contractors</th>
                  <th style="padding:10px 12px;text-align:left;font-size:11px;text-transform:uppercase;color:#64748b;border-bottom:2px solid #e2e8f0;">Start Date</th>
                </tr>
              </thead>
              <tbody>${summaryRows}</tbody>
            </table>
          </div>
          <div style="background:#f8fafc;padding:16px 32px;border-top:1px solid #e2e8f0;">
            <p style="color:#94a3b8;font-size:12px;margin:0;">Tri Coast OS — Automated Weekly Reminder</p>
          </div>
        </div>
      `;

      return {
        html: schedulingHtml,
        subject: `📋 Weekly Report: ${jobs.length} Unaccepted Job${jobs.length > 1 ? 's' : ''} Need Attention`,
      };
    };

    if (unacceptedQuotes.length > 0) {
      const sentTo = new Set();
      // Per-user digests
      for (const u of eligibleSchedulingUsers) {
        if (!u.email) continue;
        const jobs = u.role === 'scheduling'
          ? unacceptedQuotes.filter(q => schedulingUserCoversDistrict(u, q.district))
          : unacceptedQuotes;
        if (jobs.length === 0) continue;
        const { html, subject } = buildDigest(jobs);
        await resend.emails.send({ from: 'Tri Coast OS <no-reply@tricoastos.com>', to: [u.email], subject, html });
        sentTo.add(u.email);
        emailsSent++;
      }
      // CC recipients receive the full list
      const ccOnly = [...new Set(ccEmails)].filter(e => e && !sentTo.has(e));
      if (ccOnly.length > 0) {
        const { html, subject } = buildDigest(unacceptedQuotes);
        await resend.emails.send({ from: 'Tri Coast OS <no-reply@tricoastos.com>', to: ccOnly, subject, html });
        emailsSent++;
      }
    }

    return Response.json({ message: `Notified ${emailsSent} parties about ${unacceptedQuotes.length} unaccepted jobs`, count: unacceptedQuotes.length, emailsSent });
  } catch (error) {
    console.error('notifyUnacceptedJobs error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}