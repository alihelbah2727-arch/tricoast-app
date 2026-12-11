import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { secrets } from 'base44:runtime';
import { Resend } from 'npm:resend@4.0.0';

function formatDate(dateStr) {
  if (!dateStr) return 'TBD';
  const d = new Date(dateStr + 'T12:00:00');
  return d.toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });
}

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { quoteId, trade, startDate, contractorName } = await req.json();
    if (!quoteId || !trade || !contractorName) {
      return Response.json({ error: 'Missing required fields: quoteId, trade, contractorName' }, { status: 400 });
    }

    const quote = await base44.asServiceRole.entities.Quote.get(quoteId);
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });

    // Find the subcontractor by name to get their email
    const allSubs = await base44.asServiceRole.entities.Subcontractor.list('name', 500);
    const sub = allSubs.find(s => s.name?.toLowerCase() === contractorName?.toLowerCase());

    // Collect all emails to notify for this contractor
    const emailsToNotify = new Set<string>();
    if (sub) {
      if (sub.email) emailsToNotify.add(sub.email);
      if (sub.installer_email) emailsToNotify.add(sub.installer_email);
      (sub.contacts || []).forEach(c => { if (c.email) emailsToNotify.add(c.email); });
      (sub.installers || []).forEach(i => { if (i.email) emailsToNotify.add(i.email); });
    }

    // Also notify any app user with role=contractor matching this name/email.
    // Both matches are expressed in the read: an anchored, case-insensitive
    // name pattern and the subcontractor's own email addresses.
    const subEmails = [sub?.email, sub?.installer_email].filter(Boolean);
    const namePattern = `^${String(contractorName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`;
    const contractorMatch: any = {
      role: 'contractor',
      $or: [
        { full_name: { $regex: namePattern, $options: 'i' } },
        ...(subEmails.length ? [{ email: { $in: subEmails } }] : []),
      ],
    };
    const contractorUsers = await base44.asServiceRole.entities.User.filter(contractorMatch);
    contractorUsers.forEach(u => { if (u.email) emailsToNotify.add(u.email); });

    if (emailsToNotify.size === 0) {
      return Response.json({ success: false, message: 'No email addresses found for this contractor', contractor: contractorName });
    }

    const startDateFormatted = formatDate(startDate);
    const tradeEntry = quote.trade_start_dates?.[trade];
    const tradeDateStr = typeof tradeEntry === 'object' ? tradeEntry?.date : tradeEntry;
    const displayDate = tradeDateStr ? formatDate(tradeDateStr) : startDateFormatted;

    const resend = new Resend(secrets.get('RESEND_API_KEY'));

    const emailHtml = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="background: #1e3a5f; padding: 20px; border-radius: 8px 8px 0 0; text-align: center;">
          <h1 style="color: white; margin: 0; font-size: 22px;">New Job Assignment</h1>
          <p style="color: #a0b8d8; margin: 6px 0 0; font-size: 14px;">Tri Coast Renovations</p>
        </div>
        <div style="background: #f8fafc; padding: 24px; border: 1px solid #e2e8f0; border-top: none;">
          <p style="color: #1e293b; font-size: 16px; margin: 0 0 16px;">Hello <strong>${contractorName}</strong>,</p>
          <p style="color: #475569; font-size: 14px; margin: 0 0 20px;">You have been assigned to a new job. Please log into the Tri Coast OS portal to review the full scope of work and accept the job.</p>

          <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin-bottom: 20px;">
            <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
              <tr>
                <td style="padding: 8px 0; color: #64748b; width: 140px; font-weight: 600;">Customer:</td>
                <td style="padding: 8px 0; color: #1e293b;">${quote.customer_name}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color: #64748b; font-weight: 600;">Quote #:</td>
                <td style="padding: 8px 0; color: #1e293b;">${quote.quote_number || '—'}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color: #64748b; font-weight: 600;">Address:</td>
                <td style="padding: 8px 0; color: #1e293b;">${quote.customer_address || '—'}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color: #64748b; font-weight: 600;">Trade:</td>
                <td style="padding: 8px 0;">
                  <span style="background: #eff6ff; color: #1d4ed8; padding: 3px 10px; border-radius: 12px; font-weight: 600;">${trade}</span>
                </td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color: #64748b; font-weight: 600;">Reno Type:</td>
                <td style="padding: 8px 0; color: #1e293b;">${quote.renovation_type || '—'}</td>
              </tr>
              <tr>
                <td style="padding: 8px 0; color: #64748b; font-weight: 600;">Start Date:</td>
                <td style="padding: 8px 0; color: #1e293b; font-weight: 700;">${displayDate}</td>
              </tr>
            </table>
          </div>

          <div style="background: #fff7ed; border: 1px solid #fed7aa; border-radius: 8px; padding: 14px; margin-bottom: 20px;">
            <p style="margin: 0; color: #92400e; font-size: 13px;">
              <strong>⚠️ Action Required:</strong> Please log into the Tri Coast OS portal and click <strong>"Accept Job"</strong> on this assignment to confirm you have received and acknowledged this job.
            </p>
          </div>

          <div style="text-align: center; margin-bottom: 20px;">
            <a href="https://tricoast-os.com/contractor-dashboard" style="background: #ea580c; color: white; padding: 12px 28px; border-radius: 6px; text-decoration: none; font-weight: 700; font-size: 15px;">
              View My Jobs →
            </a>
          </div>

          <p style="color: #94a3b8; font-size: 12px; text-align: center; margin: 0;">
            This is an automated notification from Tri Coast OS. If you have questions, contact your scheduling coordinator.
          </p>
        </div>
      </div>
    `;

    const emailList = Array.from(emailsToNotify);
    const results = await Promise.allSettled(
      emailList.map(email =>
        resend.emails.send({
          from: 'notifications@tricoastrenovations.ca',
          to: email,
          subject: `New Job Assignment — ${quote.customer_name} (${trade})`,
          html: emailHtml,
        })
      )
    );

    const successCount = results.filter(r => r.status === 'fulfilled').length;
    const failCount = results.filter(r => r.status === 'rejected').length;

    console.log(`notifyContractorJobAssigned: sent to ${emailList.join(', ')} — ${successCount} success, ${failCount} failed`);

    return Response.json({
      success: true,
      sent_to: emailList,
      success_count: successCount,
      fail_count: failCount,
    });
  } catch (error) {
    console.error('notifyContractorJobAssigned error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
}