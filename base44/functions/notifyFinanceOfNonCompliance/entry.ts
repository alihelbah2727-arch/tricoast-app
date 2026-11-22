import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    
    // Get the trigger data (entity automation or scheduled)
    const { event, data, old_data } = await req.json();
    
    if (!data) {
      return Response.json({ error: 'No data provided' }, { status: 400 });
    }

    // Determine if this is an installer or vendor credential
    const isInstaller = data.owner_type === 'installer';
    const entityType = isInstaller ? 'Installer' : 'Vendor';
    const entity = isInstaller 
      ? (await base44.asServiceRole.entities.Installer.filter({ id: data.owner_id }))[0]
      : (await base44.asServiceRole.entities.Vendor.filter({ id: data.owner_id }))[0];

    if (!entity) {
      // The referenced vendor/installer was deleted before this notification fired
      // (expected race condition with the daily cron) — nothing to flag, skip cleanly.
      console.log(`${entityType} ${data.owner_id} no longer exists (likely deleted) — skipping notification`);
      return Response.json({ skipped: true, reason: `${entityType} not found (likely deleted)` });
    }

    // Get finance users
    const financeUsers = await base44.asServiceRole.entities.User.filter({ role: 'finance' });
    
    if (financeUsers.length === 0) {
      console.log('No finance users found');
      return Response.json({ message: 'No finance users to notify' });
    }

    const eligibleFinanceUsers = await filterRecipientsByNotificationRule(base44, 'finance_non_compliance', financeUsers);
    if (eligibleFinanceUsers.length === 0) {
      return Response.json({ message: 'Finance non-compliance notification disabled by notification rules.' });
    }

    // Build notification details
    const credentialType = data.credential_type || 'Unknown';
    const expiryDate = data.expiry_date ? new Date(data.expiry_date).toLocaleDateString('en-CA') : 'N/A';
    const status = data.status || 'Unknown';
    
    const subject = `⚠️ Payment Hold: ${entity.name} - ${credentialType} ${status}`;
    
    const htmlBody = `
      <div style="font-family:Arial,sans-serif;font-size:14px;color:#333;max-width:600px;margin:0 auto;padding:24px;">
        <div style="margin-bottom:20px;padding-bottom:16px;border-bottom:3px solid #F26522;">
          <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png" alt="Tri Coast Renovations" style="max-width:160px;height:auto;display:block;"/>
        </div>
        
        <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:16px;margin-bottom:20px;">
          <p style="font-weight:700;color:#dc2626;margin:0 0 8px 0;">⚠️ Payment Hold Notification</p>
          <p style="margin:0;font-size:13px;color:#7f1d1d;">
            A contractor/vendor has been flagged as non-compliant. <strong>All payments should be stopped immediately.</strong>
          </p>
        </div>

        <div style="background:#f8f9fa;border-radius:8px;padding:16px;margin-bottom:20px;">
          <h2 style="font-size:16px;font-weight:700;color:#1B2A4A;margin:0 0 12px 0;">Contractor Details</h2>
          <table style="width:100%;font-size:13px;">
            <tr><td style="padding:4px 0;color:#666;font-weight:600;">Name:</td><td style="padding:4px 0;color:#333;">${entity.name}</td></tr>
            ${entity.email ? `<tr><td style="padding:4px 0;color:#666;font-weight:600;">Email:</td><td style="padding:4px 0;color:#333;">${entity.email}</td></tr>` : ''}
            ${entity.phone ? `<tr><td style="padding:4px 0;color:#666;font-weight:600;">Phone:</td><td style="padding:4px 0;color:#333;">${entity.phone}</td></tr>` : ''}
            <tr><td style="padding:4px 0;color:#666;font-weight:600;">Trade:</td><td style="padding:4px 0;color:#333;">${entity.trade || 'N/A'}</td></tr>
            <tr><td style="padding:4px 0;color:#666;font-weight:600;">Credential Type:</td><td style="padding:4px 0;color:#333;">${credentialType}</td></tr>
            <tr><td style="padding:4px 0;color:#666;font-weight:600;">Status:</td><td style="padding:4px 0;color:#333;"><strong style="color:#dc2626;">${status}</strong></td></tr>
            <tr><td style="padding:4px 0;color:#666;font-weight:600;">Expiry Date:</td><td style="padding:4px 0;color:#333;">${expiryDate}</td></tr>
            ${data.restriction_reason ? `<tr><td style="padding:4px 0;color:#666;font-weight:600;">Reason:</td><td style="padding:4px 0;color:#333;">${data.restriction_reason}</td></tr>` : ''}
          </table>
        </div>

        <div style="margin-top:24px;padding:16px;background:#fff3cd;border:1px solid #ffe69c;border-radius:8px;">
          <p style="font-weight:700;color:#856404;margin:0 0 8px 0;">Required Actions:</p>
          <ul style="margin:0;padding-left:20px;color:#856404;font-size:13px;">
            <li>Stop all pending payments to ${entity.name}</li>
            <li>Review contractor compliance status in the portal</li>
            <li>Contact the contractor to resolve compliance issues</li>
            <li>Do not resume payments until credentials are renewed</li>
          </ul>
        </div>

        <div style="margin-top:24px;text-align:center;">
          <a href="${Deno.env.get('BASE44_APP_URL') || 'https://app.base44.com'}/operations" 
             style="display:inline-block;padding:12px 24px;background:#F26522;color:white;text-decoration:none;border-radius:6px;font-weight:600;font-size:14px;">
            View in Operations Dashboard
          </a>
        </div>

        <hr style="margin:24px 0;border:none;border-top:1px solid #eee;"/>
        <p style="font-size:12px;color:#999;text-align:center;">
          Tri Coast Renovations • Automated Compliance Notification
        </p>
      </div>
    `;

    // Send email to all finance users
    const financeEmails = eligibleFinanceUsers.map(u => u.email);
    
    const resendPayload = {
      from: 'Tri Coast OS <noreply@tricoast-os.com>',
      to: financeEmails,
      subject,
      html: htmlBody,
    };

    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 
        'Authorization': `Bearer ${RESEND_API_KEY}`, 
        'Content-Type': 'application/json' 
      },
      body: JSON.stringify(resendPayload),
    });

    if (!resendRes.ok) {
      const errorText = await resendRes.text();
      console.error('Resend error:', errorText);
      return Response.json({ error: 'Failed to send email', details: errorText }, { status: 500 });
    }

    console.log(`Finance notification sent for ${entity.name} (${credentialType} - ${status})`);
    return Response.json({ 
      success: true, 
      message: `Notified ${financeEmails.length} finance user(s) about ${entity.name}` 
    });

  } catch (error) {
    console.error('Error notifying finance of non-compliance:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});