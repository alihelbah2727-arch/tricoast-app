import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { Resend } from 'npm:resend@4.0.0';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';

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