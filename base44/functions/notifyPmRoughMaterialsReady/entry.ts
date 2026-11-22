import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

// Triggered when a Quote is updated and project_manager_email is newly set.
// If P1 is already verified, send the PM the rough materials notification immediately.

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { event, data, old_data } = await req.json();

    if (event?.type !== 'update' || event?.entity_name !== 'Quote') {
      return Response.json({ skipped: 'Not a Quote update' });
    }

    const newPmEmail = data?.project_manager_email;
    const oldPmEmail = old_data?.project_manager_email;

    // Only proceed if a PM was just assigned (was blank before)
    if (!newPmEmail || newPmEmail === oldPmEmail) {
      return Response.json({ skipped: 'PM not newly assigned' });
    }

    const quoteId = data?.id || event?.entity_id;
    if (!quoteId) {
      return Response.json({ error: 'Missing quote ID' }, { status: 400 });
    }

    // Check if P1 is already verified for this quote
    const reports = await base44.asServiceRole.entities.QuoteReport.filter({ quote_id: quoteId });
    const report = reports[0];

    if (!report?.payment_1_verified) {
      return Response.json({ skipped: 'P1 not yet verified — no notification needed yet' });
    }

    // Check if a rough materials list already exists for this quote
    const roughLists = await base44.asServiceRole.entities.RoughMaterialList.filter({ quote_id: quoteId });
    if (roughLists.length === 0) {
      return Response.json({ skipped: 'No rough materials list found yet for this quote' });
    }

    const quoteNumber = data?.quote_number || '';
    const customerName = data?.customer_name || 'Customer';
    const pmName = data?.project_manager_name || 'Project Manager';
    const renovationType = data?.renovation_type || '';

    const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
    if (!RESEND_API_KEY) {
      console.warn('RESEND_API_KEY not set — skipping PM notification');
      return Response.json({ skipped: 'No RESEND_API_KEY' });
    }

    const appUrl = `https://tricoast-os.com`;
    const roughMaterialsUrl = `${appUrl}/rough-materials-advisor`;

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="background: #1B2A4A; padding: 20px; border-radius: 8px 8px 0 0;">
          <h1 style="color: white; margin: 0; font-size: 20px;">Rough Materials List — Action Required</h1>
          <p style="color: #93c5fd; margin: 5px 0 0 0; font-size: 14px;">Payment 1 Already Verified · ${quoteNumber}</p>
        </div>
        <div style="background: #f8fafc; padding: 24px; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 8px 8px;">
          <p style="color: #374151; font-size: 15px;">Hi ${pmName},</p>
          <p style="color: #374151; font-size: 15px;">
            You have been assigned as Project Manager for <strong>${customerName}</strong> (${quoteNumber} — ${renovationType}).
            Payment 1 was already verified for this job, and the Rough Materials Advisor has previously generated a rough materials list that is waiting for your review.
          </p>
          <div style="background: #fff7ed; border: 1px solid #fed7aa; border-radius: 8px; padding: 16px; margin: 20px 0;">
            <p style="color: #9a3412; font-size: 14px; margin: 0; font-weight: 600;">⚠️ This list is ready and pending PM review.</p>
          </div>
          <div style="background: white; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;">
            <table style="width: 100%; border-collapse: collapse;">
              <tr><td style="padding: 6px 0; color: #6b7280; font-size: 14px;"><strong>Customer:</strong></td><td style="padding: 6px 0; font-size: 14px;">${customerName}</td></tr>
              <tr><td style="padding: 6px 0; color: #6b7280; font-size: 14px;"><strong>Quote #:</strong></td><td style="padding: 6px 0; font-size: 14px; font-family: monospace;">${quoteNumber}</td></tr>
              <tr><td style="padding: 6px 0; color: #6b7280; font-size: 14px;"><strong>Renovation Type:</strong></td><td style="padding: 6px 0; font-size: 14px;">${renovationType}</td></tr>
            </table>
          </div>
          <p style="color: #374151; font-size: 15px;">Please review the generated list, verify quantities and SKUs, and confirm it is ready for purchasing.</p>
          <div style="text-align: center; margin: 24px 0;">
            <a href="${roughMaterialsUrl}" style="display: inline-block; padding: 12px 28px; background: #F26522; color: white; text-decoration: none; border-radius: 6px; font-weight: 700; font-size: 14px;">
              Review Rough Materials List
            </a>
          </div>
          <p style="color: #6b7280; font-size: 13px; margin-top: 20px;">
            This notification was sent because you were assigned as PM after Payment 1 was already verified.
          </p>
        </div>
      </div>
    `;

    // Gate internal PM recipient by notification rule (external/unlisted PMs still receive)
    const pmUserRecord = (await base44.asServiceRole.entities.User.filter({ email: newPmEmail }))[0];
    if (pmUserRecord) {
      const eligiblePm = await filterRecipientsByNotificationRule(base44, 'pm_rough_materials_ready', [pmUserRecord]);
      if (eligiblePm.length === 0) {
        return Response.json({ skipped: 'pm_rough_materials_ready disabled by notification rules' });
      }
    }

    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'Tri Coast Renovations <noreply@tricoast-os.com>',
        to: [newPmEmail],
        subject: `Action Required: Rough Materials Awaiting Your Review — ${quoteNumber} (${customerName})`,
        html,
      }),
    });

    if (!resendRes.ok) {
      const errText = await resendRes.text();
      console.error('Failed to send PM rough materials ready email:', errText);
      return Response.json({ error: 'Email send failed', details: errText }, { status: 500 });
    }

    // Send to global CC emails
    const ccEmails = await getNotificationCCEmails(base44);
    for (const ccEmail of ccEmails) {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: 'Tri Coast Renovations <noreply@tricoast-os.com>',
          to: ccEmail,
          subject: `[CC] Action Required: Rough Materials Awaiting PM Review — ${quoteNumber} (${customerName})`,
          html,
        }),
      }).catch(e => console.error('CC email error:', e.message));
    }

    console.log(`Decoupled PM rough materials notification sent to ${newPmEmail} for quote ${quoteNumber}`);

    await base44.asServiceRole.entities.EmailLog.create({
      type: 'general',
      quote_id: quoteId,
      quote_number: quoteNumber,
      customer_name: customerName,
      recipient_email: newPmEmail,
      recipients: newPmEmail,
      subject: `Action Required: Rough Materials Awaiting Your Review — ${quoteNumber} (${customerName})`,
      sent_by_email: 'system',
      status: 'success',
      details: 'PM assigned after P1 verification — decoupled rough materials notification sent',
    });

    return Response.json({ success: true, pm_notified: newPmEmail, quote_number: quoteNumber });
  } catch (error) {
    console.error('notifyPmRoughMaterialsReady error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});