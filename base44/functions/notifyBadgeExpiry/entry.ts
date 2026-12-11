import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { sendEmailToEach } from '../../shared/sendEmailToEach.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user || user.role !== 'admin') {
      return Response.json({ error: 'Unauthorized - admin access required' }, { status: 403 });
    }

    const today = new Date();
    const thirtyDaysFromNow = new Date(today);
    thirtyDaysFromNow.setDate(today.getDate() + 30);

    // Walk the whole roster page by page so no badge is missed past the first page.
    const subcontractors: any[] = [];
    let cursor: string | undefined;
    for (;;) {
      const page: any = await base44.asServiceRole.entities.Subcontractor.list({
        limit: 500,
        ...(cursor ? { cursor } : {}),
      });
      const items = page?.items || [];
      subcontractors.push(...items);
      cursor = page?.next_cursor || undefined;
      if (!cursor || items.length === 0) break;
    }
    
    // Fetch all installers
    const allInstallers = [];
    subcontractors.forEach(sub => {
      if (sub.installers && sub.installers.length > 0) {
        sub.installers.forEach(inst => {
          allInstallers.push({ ...inst, subcontractor_name: sub.name, subcontractor_email: sub.email });
        });
      }
    });

    const alerts = [];

    // Check subcontractor Home Depot badges
    for (const sub of subcontractors) {
      if (sub.home_depot_badge_expiry) {
        const expiryDate = new Date(sub.home_depot_badge_expiry);
        const daysUntilExpiry = Math.ceil((expiryDate - today) / (1000 * 60 * 60 * 24));
        
        if (daysUntilExpiry <= 30 && daysUntilExpiry >= 0) {
          const email = sub.email || 'admin@tricoast.com';
          await base44.integrations.Core.SendEmail({
            to: email,
            subject: `⚠️ Home Depot Badge Expiring Soon - ${sub.name}`,
            body: `
              <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h2 style="color: #d97706;">Home Depot Badge Expiration Alert</h2>
                <p>Dear ${sub.contact_person || sub.name || 'Team'},</p>
                <p>This is a reminder that the <strong>Home Depot Badge</strong> for <strong>${sub.name}</strong> will expire in <strong>${daysUntilExpiry} day${daysUntilExpiry === 1 ? '' : 's'}</strong> on <strong>${expiryDate.toLocaleDateString('en-CA', { month: 'long', day: 'numeric', year: 'numeric' })}</strong>.</p>
                <p>Please renew the badge before the expiry date to maintain compliance.</p>
                <p style="margin-top: 20px;">
                  <strong>Next Steps:</strong><br/>
                  1. Contact Home Depot to renew the badge<br/>
                  2. Upload the new badge document to the system<br/>
                  3. Update the expiry date in the subcontractor profile
                </p>
                <p style="margin-top: 20px; color: #6b7280; font-size: 14px;">
                  This is an automated notification from Tri Coast OS.
                </p>
              </div>
            `
          });
          
          alerts.push({
            type: 'subcontractor',
            name: sub.name,
            email: email,
            expiry_date: sub.home_depot_badge_expiry,
            days_until_expiry: daysUntilExpiry
          });
        }
      }
    }

    // Check installer Home Depot badges
    for (const inst of allInstallers) {
      if (inst.home_depot_badge_expiry) {
        const expiryDate = new Date(inst.home_depot_badge_expiry);
        const daysUntilExpiry = Math.ceil((expiryDate - today) / (1000 * 60 * 60 * 24));
        
        if (daysUntilExpiry <= 30 && daysUntilExpiry >= 0) {
          const email = inst.subcontractor_email || 'admin@tricoast.com';
          await base44.integrations.Core.SendEmail({
            to: email,
            subject: `⚠️ Home Depot Badge Expiring Soon - ${inst.name} (${inst.subcontractor_name})`,
            body: `
              <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                <h2 style="color: #d97706;">Home Depot Badge Expiration Alert</h2>
                <p>Dear ${inst.subcontractor_name || 'Team'},</p>
                <p>This is a reminder that the <strong>Home Depot Badge</strong> for installer <strong>${inst.name}</strong> will expire in <strong>${daysUntilExpiry} day${daysUntilExpiry === 1 ? '' : 's'}</strong> on <strong>${expiryDate.toLocaleDateString('en-CA', { month: 'long', day: 'numeric', year: 'numeric' })}</strong>.</p>
                <p>Please renew the badge before the expiry date to maintain compliance.</p>
                <p style="margin-top: 20px;">
                  <strong>Next Steps:</strong><br/>
                  1. Contact Home Depot to renew the badge<br/>
                  2. Upload the new badge document to the system<br/>
                  3. Update the expiry date in the installer profile
                </p>
                <p style="margin-top: 20px; color: #6b7280; font-size: 14px;">
                  This is an automated notification from Tri Coast OS.
                </p>
              </div>
            `
          });
          
          alerts.push({
            type: 'installer',
            name: inst.name,
            subcontractor_name: inst.subcontractor_name,
            email: email,
            expiry_date: inst.home_depot_badge_expiry,
            days_until_expiry: daysUntilExpiry
          });
        }
      }
    }

    // Send summary email to admin, finance, and data admin
    if (alerts.length > 0) {
      const adminEmails = ['admin@tricoast.com', 'finance@tricoast.com', 'dataadmin@tricoast.com'];
      
      const subcontractorAlerts = alerts.filter(a => a.type === 'subcontractor');
      const installerAlerts = alerts.filter(a => a.type === 'installer');
      
      // One address per send — the email service refuses a combined recipient list.
      await sendEmailToEach(base44, {
        to: adminEmails,
        subject: `📊 Daily Badge Expiry Summary - ${alerts.length} Alert${alerts.length === 1 ? '' : 's'}`,
        body: `
          <div style="font-family: Arial, sans-serif; max-width: 800px; margin: 0 auto;">
            <h2 style="color: #dc2626;">Home Depot Badge Expiry Summary</h2>
            <p><strong>Date:</strong> ${today.toLocaleDateString('en-CA', { month: 'long', day: 'numeric', year: 'numeric' })}</p>
            <p><strong>Total Alerts:</strong> ${alerts.length}</p>
            
            ${subcontractorAlerts.length > 0 ? `
              <h3 style="color: #2563eb; margin-top: 30px;">Subcontractor Badges (${subcontractorAlerts.length})</h3>
              <table style="width: 100%; border-collapse: collapse; margin-top: 10px;">
                <thead>
                  <tr style="background-color: #f3f4f6;">
                    <th style="padding: 8px; text-align: left; border: 1px solid #e5e7eb;">Company</th>
                    <th style="padding: 8px; text-align: left; border: 1px solid #e5e7eb;">Email</th>
                    <th style="padding: 8px; text-align: left; border: 1px solid #e5e7eb;">Expiry Date</th>
                    <th style="padding: 8px; text-align: left; border: 1px solid #e5e7eb;">Days Left</th>
                  </tr>
                </thead>
                <tbody>
                  ${subcontractorAlerts.map(a => `
                    <tr>
                      <td style="padding: 8px; border: 1px solid #e5e7eb;">${a.name}</td>
                      <td style="padding: 8px; border: 1px solid #e5e7eb;">${a.email}</td>
                      <td style="padding: 8px; border: 1px solid #e5e7eb;">${new Date(a.expiry_date).toLocaleDateString('en-CA')}</td>
                      <td style="padding: 8px; border: 1px solid #e5e7eb; color: ${a.days_until_expiry <= 7 ? '#dc2626' : '#d97706'}; font-weight: bold;">${a.days_until_expiry}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            ` : ''}
            
            ${installerAlerts.length > 0 ? `
              <h3 style="color: #2563eb; margin-top: 30px;">Installer Badges (${installerAlerts.length})</h3>
              <table style="width: 100%; border-collapse: collapse; margin-top: 10px;">
                <thead>
                  <tr style="background-color: #f3f4f6;">
                    <th style="padding: 8px; text-align: left; border: 1px solid #e5e7eb;">Installer</th>
                    <th style="padding: 8px; text-align: left; border: 1px solid #e5e7eb;">Company</th>
                    <th style="padding: 8px; text-align: left; border: 1px solid #e5e7eb;">Expiry Date</th>
                    <th style="padding: 8px; text-align: left; border: 1px solid #e5e7eb;">Days Left</th>
                  </tr>
                </thead>
                <tbody>
                  ${installerAlerts.map(a => `
                    <tr>
                      <td style="padding: 8px; border: 1px solid #e5e7eb;">${a.name}</td>
                      <td style="padding: 8px; border: 1px solid #e5e7eb;">${a.subcontractor_name}</td>
                      <td style="padding: 8px; border: 1px solid #e5e7eb;">${new Date(a.expiry_date).toLocaleDateString('en-CA')}</td>
                      <td style="padding: 8px; border: 1px solid #e5e7eb; color: ${a.days_until_expiry <= 7 ? '#dc2626' : '#d97706'}; font-weight: bold;">${a.days_until_expiry}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            ` : ''}
            
            <p style="margin-top: 30px; color: #6b7280; font-size: 14px;">
              This is an automated daily summary from Tri Coast OS.
            </p>
          </div>
        `
      });
    }

    return Response.json({
      success: true,
      message: `Processed ${subcontractors.length} subcontractors and ${allInstallers.length} installers`,
      alerts_sent: alerts.length,
      alerts: alerts
    });
  } catch (error) {
    console.error('Error in notifyBadgeExpiry:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});