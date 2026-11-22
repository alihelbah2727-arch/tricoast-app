import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { quoteId } = await req.json();
    if (!quoteId) {
      return Response.json({ error: 'Missing quoteId' }, { status: 400 });
    }

    const quote = await base44.asServiceRole.entities.Quote.get(quoteId);
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });

    const pmEmail = quote.project_manager_email;
    const pmName = quote.project_manager_name || 'Project Manager';
    if (!pmEmail) {
      return Response.json({ success: true, message: 'No project manager assigned to this quote.', notified: 0 });
    }

    const subject = `🏗️ New Job Assigned — ${quote.customer_name || '—'} (${quote.quote_number || quoteId})`;
    const emailBody = `
    <div style="font-family:Arial,sans-serif;max-width:650px;margin:0 auto;color:#1a1a1a;">
      <div style="background:#1B2A4A;padding:20px 28px;border-radius:8px 8px 0 0;">
        <h2 style="color:white;margin:0;font-size:18px;">🏗️ New Job Assigned to You</h2>
        <p style="color:#ccc;margin:4px 0 0;font-size:13px;">Project Manager assignment — Tri Coast Renovations</p>
      </div>
      <div style="background:#eff6ff;padding:14px 28px;border-bottom:2px solid #2563eb;">
        <p style="margin:0;font-size:14px;color:#1e40af;">
          <strong>Hello ${pmName},</strong> you have been assigned as the Project Manager for the job below.
          Please review the full scope of work and job details in the Tri Coast OS portal.
        </p>
      </div>
      <div style="background:white;padding:20px 28px;">
        <table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;font-size:13px;">
          <tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;width:40%;">Quote #</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;font-weight:600;">${quote.quote_number || quoteId}</td></tr>
          <tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Customer</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${quote.customer_name || '—'}</td></tr>
          <tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Address</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${quote.customer_address || '—'}</td></tr>
          <tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Reno Type</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${quote.renovation_type || '—'}</td></tr>
          <tr><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Sales Rep</td><td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${quote.sales_rep_name || '—'}</td></tr>
          <tr><td style="padding:8px 12px;background:#f1f5f9;color:#555;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;">Job Start Date</td><td style="padding:8px 12px;font-weight:600;">${quote.job_start_date || 'TBD'}</td></tr>
        </table>
      </div>
      <div style="text-align:center;margin:20px 28px;">
        <a href="https://tricoast-os.base44.app/project-manager" style="background:#ea580c;color:white;padding:12px 28px;border-radius:6px;text-decoration:none;font-weight:700;font-size:15px;display:inline-block;">
          View My Jobs →
        </a>
      </div>
      <div style="background:#f8f9fa;padding:14px 28px;border-radius:0 0 8px 8px;border-top:1px solid #e5e7eb;font-size:11px;color:#999;text-align:center;">
        Tri Coast Renovations • Automated Project Manager Notification
      </div>
    </div>`;

    const message = `🏗️ You have been assigned as Project Manager for ${quote.customer_name || '—'} (${quote.quote_number || quoteId}).`;

    await Promise.all([
      base44.asServiceRole.entities.Notification.create({
        user_email: pmEmail,
        quote_id: quoteId,
        quote_number: quote.quote_number,
        type: 'scheduling',
        message,
        read: false,
      }),
      base44.asServiceRole.integrations.Core.SendEmail({
        from_name: 'Tri Coast Renovations',
        to: pmEmail,
        subject,
        body: emailBody,
      }),
    ]);

    return Response.json({
      success: true,
      message: `Project Manager notified: ${pmName} (${pmEmail})`,
      notified: 1,
    });
  } catch (error) {
    console.error('notifyProjectManagerAssigned error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}