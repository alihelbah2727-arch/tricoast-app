import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { Resend } from 'npm:resend@4.0.0';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';
import { getTriCoastLogoImg } from '../../shared/triCoastLogo.ts';
import { getLeadAssignmentWatchers } from '../../shared/leadAssignmentWatchers.ts';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { event, data } = await req.json();

    const resend = new Resend(Deno.env.get('RESEND_API_KEY'));
    const notifyEmail = 'tricoastos@tricoastrenos.com';
    const ccEmails = await getNotificationCCEmails(base44);

    if (event.type === 'create' && event.entity_name === 'Lead') {
      // New lead notification
      const leadRecipients = [notifyEmail, ...ccEmails.filter(e => e !== notifyEmail)];
      await resend.emails.send({
        from: 'Tri Coast Renovations <noreply@tricoastrenovations.com>',
        to: leadRecipients,
        subject: `New Lead Added: ${data.customer_name}`,
        html: `
          <p>A new lead has been added to your system.</p>
          <p><strong>Customer Name:</strong> ${data.customer_name}<br/>
          <strong>Renovation Type:</strong> ${data.renovation_type}<br/>
          <strong>Email:</strong> ${data.email || '—'}<br/>
          <strong>Phone:</strong> ${data.phone || '—'}<br/>
          <strong>Address:</strong> ${data.address || '—'}<br/>
          <strong>Region:</strong> ${data.region || '—'}<br/>
          <strong>Status:</strong> ${data.status || 'New'}</p>
          <p>Log in to your admin panel to view and manage this lead.</p>
        `,
      });

      // ----- Rep direct assignment notification -----
      // Send a dedicated "lead assigned to you" email to the assigned sales rep
      // for leads that DIDN'T already send their own (the Outlook-intake and
      // HD-API intake paths already email the rep directly). Covers UI-created,
      // hdLeadCreate, store-pulled, and any other path that relies on this
      // workflow instead of sending inline.
      try {
        const assignedToEmail = (data.assigned_to_email || '').trim();
        const isHandledIngestion =
          (Array.isArray(data.email_attachments) && data.email_attachments.length > 0) ||
          ['Home Depot', 'Home Depot API', 'Outlook Email', 'Repeat Customer'].includes(data.source);
        if (assignedToEmail && !isHandledIngestion) {
          const watchers = getLeadAssignmentWatchers(assignedToEmail, {
            city: data.city,
            region: data.region,
            address: data.address,
            store_name: data.store_name,
            store_number: data.store_number,
            renovation_type: data.renovation_type,
            lead_type: data.lead_type,
          });
          const repCc = Array.from(new Set([
            notifyEmail,
            ...watchers,
            ...ccEmails.filter((e: string) => e !== assignedToEmail && e !== notifyEmail && !watchers.includes(e.toLowerCase())),
          ]));
          const leadLink = data.id
            ? `https://tricoast-os.base44.app/leads?leadId=${data.id}`
            : 'https://tricoast-os.base44.app/leads';
          const repHtml = `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"/></head>
<body style="font-family:Arial,sans-serif;font-size:15px;color:#333;max-width:600px;margin:0 auto;padding:24px;">
  <div style="margin-bottom:24px;padding-bottom:16px;border-bottom:3px solid #F26522;">
    ${getTriCoastLogoImg('max-width:180px;height:auto;display:block;')}
    <div style="font-size:11px;color:#F26522;font-weight:700;margin-top:6px;">The Home Depot's Trusted National Renovator</div>
    <div style="font-size:11px;color:#555;">1-888-510-RENO (7366)</div>
  </div>
  <p>Hi ${data.assigned_to_name || assignedToEmail},</p>
  <p>A new lead has been assigned to you from <strong>${data.source || 'the Tri Coast OS'}</strong>.</p>
  <table style="border-collapse:collapse;width:100%;max-width:600px;">
    <tr><td style="padding:6px 12px;background:#f3f4f6;font-weight:bold;width:160px;">Customer Name</td><td style="padding:6px 12px;border-bottom:1px solid #e5e7eb;">${data.customer_name ?? '—'}</td></tr>
    ${data.renovation_type ? `<tr><td style="padding:6px 12px;background:#f3f4f6;font-weight:bold;">Renovation Type</td><td style="padding:6px 12px;border-bottom:1px solid #e5e7eb;">${data.renovation_type}</td></tr>` : ''}
    ${data.email ? `<tr><td style="padding:6px 12px;background:#f3f4f6;font-weight:bold;">Email</td><td style="padding:6px 12px;border-bottom:1px solid #e5e7eb;">${data.email}</td></tr>` : ''}
    ${data.phone ? `<tr><td style="padding:6px 12px;background:#f3f4f6;font-weight:bold;">Phone</td><td style="padding:6px 12px;border-bottom:1px solid #e5e7eb;">${data.phone}</td></tr>` : ''}
    ${data.address ? `<tr><td style="padding:6px 12px;background:#f3f4f6;font-weight:bold;">Address</td><td style="padding:6px 12px;border-bottom:1px solid #e5e7eb;">${data.address}${data.city ? ', ' + data.city : ''}${data.postal_code ? ' ' + data.postal_code : ''}</td></tr>` : ''}
    ${data.region ? `<tr><td style="padding:6px 12px;background:#f3f4f6;font-weight:bold;">Region</td><td style="padding:6px 12px;border-bottom:1px solid #e5e7eb;">${data.region}</td></tr>` : ''}
    ${data.store_number ? `<tr><td style="padding:6px 12px;background:#f3f4f6;font-weight:bold;">Store</td><td style="padding:6px 12px;border-bottom:1px solid #e5e7eb;">#${data.store_number}</td></tr>` : ''}
  </table>
  <p style="margin-top:16px;">Please follow up with this customer as soon as possible.</p>
  <p><a href="${leadLink}" style="display:inline-block;margin-top:8px;padding:10px 20px;background-color:#ea580c;color:white;text-decoration:none;border-radius:6px;font-weight:bold;">View Lead in Tri Coast OS →</a></p>
  <p>— Tri Coast OS</p>
</body>
</html>`;
          await resend.emails.send({
            from: `Tri Coast OS <noreply@tricoast-os.com>`,
            to: assignedToEmail,
            cc: repCc,
            reply_to: notifyEmail,
            subject: `New Lead Assigned: ${data.customer_name}`,
            html: repHtml,
          });
          try {
            await base44.asServiceRole.entities.EmailLog.create({
              type: 'general',
              recipient_email: assignedToEmail,
              recipients: assignedToEmail,
              subject: `New Lead Assigned: ${data.customer_name}`,
              customer_name: data.customer_name,
              sent_by_email: 'system',
              status: 'success',
              details: `lead_assignment_email|lead_create|source=${data.source || 'unknown'}`,
            });
          } catch (logErr) {
            console.log('Failed to log lead-assignment rep email:', logErr.message);
          }
        }
      } catch (repErr) {
        console.log('Lead-assignment rep email failed:', (repErr as Error).message);
        try {
          await base44.asServiceRole.entities.EmailLog.create({
            type: 'general',
            recipient_email: (data.assigned_to_email || '').trim(),
            recipients: (data.assigned_to_email || '').trim(),
            subject: `New Lead Assigned: ${data.customer_name}`,
            customer_name: data.customer_name,
            sent_by_email: 'system',
            status: 'failed',
            error_details: (repErr as Error).message || String(repErr),
            details: `lead_assignment_email|lead_create|source=${data.source || 'unknown'}`,
          });
        } catch (logErr) {
          console.log('Failed to log lead-assignment rep email failure:', logErr.message);
        }
      }
    } else if (event.type === 'update' && event.entity_name === 'Quote' && (data.status === 'Sold' || data.status === 'Sold Paid in Full')) {
      // Sold quote notification
      const admins = await base44.asServiceRole.entities.User.filter({ role: 'admin' });
      const financeUsers = await base44.asServiceRole.entities.User.filter({ role: 'finance' });
      const recipients = [...new Set([...admins, ...financeUsers].map(u => u.email).filter(Boolean))];

      if (recipients.length > 0) {
        const allRecipients = [...new Set([...recipients, ...ccEmails])];
        const soldDate = data.sold_date
          ? new Date(data.sold_date).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
          : 'Just now';
        await resend.emails.send({
          from: 'Tri Coast Renovations <noreply@tricoastrenovations.com>',
          to: allRecipients,
          subject: `Quote Sold: ${data.quote_number}`,
          html: `
            <p>A quote has been marked as sold.</p>
            <p><strong>Quote Number:</strong> ${data.quote_number}<br/>
            <strong>Customer:</strong> ${data.customer_name}<br/>
            <strong>Sales Rep:</strong> ${data.sales_rep_name || '—'}<br/>
            <strong>Sold Date:</strong> ${soldDate}<br/>
            <strong>Total Amount:</strong> $${(data.total || 0).toFixed(2)}<br/>
            <strong>Renovation Type:</strong> ${data.renovation_type}</p>
            <p>Congratulations on the sale!</p>
          `,
        });
      }
    }

    return Response.json({ success: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});