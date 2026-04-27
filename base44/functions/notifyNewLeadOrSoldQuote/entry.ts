import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { event, data } = await req.json();

    const notifyEmail = 'techadmin@tricoastrenos.com';

    if (event.type === 'create' && event.entity_name === 'Lead') {
      // New lead notification
      await base44.integrations.Core.SendEmail({
        to: notifyEmail,
        subject: `New Lead Added: ${data.customer_name}`,
        body: `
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
      // Sold quote notification — send to sales rep if they are an app user
      if (data.sales_rep_email) {
        await base44.integrations.Core.SendEmail({
          to: data.sales_rep_email,
          subject: `Quote Sold: ${data.quote_number}`,
          body: `
            <p>A quote has been marked as sold.</p>
            <p><strong>Quote Number:</strong> ${data.quote_number}<br/>
            <strong>Customer:</strong> ${data.customer_name}<br/>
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