import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { Resend } from 'npm:resend@4.0.0';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);

    // This function is called by a scheduled automation — use service role
    const credentials = await base44.asServiceRole.entities.VendorCredential.list('-expiry_date', 1000);

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const tenDaysFromNow = new Date(today);
    tenDaysFromNow.setDate(tenDaysFromNow.getDate() + 30);

    const expiringSoon = [];
    const expired = [];

    for (const cred of credentials) {
      if (!cred.expiry_date || cred.status === 'No Expiry' || cred.status === 'Home Depot Badged') continue;

      const expiry = new Date(cred.expiry_date);
      expiry.setHours(0, 0, 0, 0);

      const newStatus = expiry < today ? 'Expired' : expiry <= tenDaysFromNow ? 'Expiring Soon' : 'Active';

      // Update status if it changed
      if (cred.status !== newStatus) {
        await base44.asServiceRole.entities.VendorCredential.update(cred.id, { status: newStatus });
      }

      // Collect for alert email
      if (newStatus === 'Expiring Soon' && !cred.alert_sent) {
        expiringSoon.push(cred);
      } else if (newStatus === 'Expired' && !cred.alert_sent) {
        expired.push(cred);
      }
    }

    const alertItems = [...expiringSoon, ...expired];

    if (alertItems.length > 0) {
      // Fetch users with data_admin or finance role
      const allUsers = await base44.asServiceRole.entities.User.list(null, 500);
      let recipients = allUsers
        .filter(u => u.role === 'data_admin' || u.role === 'finance')
        .map(u => u.email)
        .filter(Boolean);

      if (recipients.length === 0) {
        console.warn('No data_admin or finance users found, falling back to admin role');
        recipients = allUsers.filter(u => u.role === 'admin').map(u => u.email).filter(Boolean);
      }

      // Fetch vendor/installer names for context
      const rows = alertItems.map(c => {
        const expiryStr = c.expiry_date ? new Date(c.expiry_date).toLocaleDateString('en-CA') : 'N/A';
        const statusLabel = c.status === 'Expired' ? '🔴 EXPIRED' : '🟡 Expiring in ≤30 days';
        return `<tr style="border-bottom:1px solid #eee;">
          <td style="padding:8px 12px;">${c.owner_name || c.owner_id}</td>
          <td style="padding:8px 12px;">${c.credential_type}${c.credential_label ? ' – ' + c.credential_label : ''}</td>
          <td style="padding:8px 12px;">${expiryStr}</td>
          <td style="padding:8px 12px;font-weight:600;">${statusLabel.replace('≤10 days', '≤30 days')}</td>
        </tr>`;
      }).join('');

      const body = `
        <div style="font-family:Arial,sans-serif;max-width:700px;margin:0 auto;">
          <h2 style="color:#1B2A4A;">⚠️ Vendor Credential Expiry Alert</h2>
          <p>The following vendor credentials require immediate attention:</p>
          <table style="width:100%;border-collapse:collapse;margin-top:16px;">
            <thead>
              <tr style="background:#1B2A4A;color:white;">
                <th style="padding:10px 12px;text-align:left;">Vendor / Installer</th>
                <th style="padding:10px 12px;text-align:left;">Credential</th>
                <th style="padding:10px 12px;text-align:left;">Expiry Date</th>
                <th style="padding:10px 12px;text-align:left;">Status</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
          <p style="margin-top:24px;font-size:13px;color:#666;">Please log in to the Vendors dashboard to upload renewed documents.</p>
        </div>
      `;

      const resend = new Resend(Deno.env.get('RESEND_API_KEY'));
      const toList = recipients.length > 0 ? recipients : ['operations@tricoastrenovations.com'];
      for (const to of toList) {
        const { error: sendError } = await resend.emails.send({
          from: 'Tri Coast OS <onboarding@resend.dev>',
          to,
          subject: `⚠️ ${alertItems.length} Vendor Credential(s) Expiring or Expired`,
          html: body,
        });
        if (sendError) {
          console.error(`Resend error sending to ${to}:`, sendError);
        }
      }

      // Mark alerts as sent
      for (const cred of alertItems) {
        await base44.asServiceRole.entities.VendorCredential.update(cred.id, { alert_sent: true });
      }
    }

    return Response.json({
      success: true,
      checked: credentials.length,
      expiringSoon: expiringSoon.length,
      expired: expired.length,
      alertsSent: alertItems.length,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});