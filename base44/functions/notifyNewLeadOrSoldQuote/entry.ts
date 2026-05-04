import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { event, data } = await req.json();

    const notifyEmail = 'tricoastos@tricoastrenos.com';

    if (event.type === 'create' && event.entity_name === 'Lead') {
      // New lead notification
      await base44.integrations.Core.SendEmail({
        from_name: 'Tri Coast Renovations',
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
      // Sold quote notification — send to admin via Teams and email
      const admins = await base44.asServiceRole.entities.User.filter({ role: 'admin' });
      
      if (admins.length > 0) {
        const adminEmail = admins[0].email;
        
        // Send email to admin
        await base44.integrations.Core.SendEmail({
          from_name: 'Tri Coast Renovations',
          to: adminEmail,
          subject: `Quote Sold: ${data.quote_number}`,
          body: `
            <p>A quote has been marked as sold.</p>
            <p><strong>Quote Number:</strong> ${data.quote_number}<br/>
            <strong>Customer:</strong> ${data.customer_name}<br/>
            <strong>Sales Rep:</strong> ${data.sales_rep_name || '—'}<br/>
            <strong>Total Amount:</strong> $${(data.total || 0).toFixed(2)}<br/>
            <strong>Renovation Type:</strong> ${data.renovation_type}</p>
            <p>Congratulations on the sale!</p>
          `,
        });
        
        // Send Teams notification to admins
        const { accessToken } = await base44.asServiceRole.connectors.getConnection('microsoft_teams');
        const teamsMessage = {
          body: JSON.stringify({
            contentType: 'html',
            contentUrl: null,
            content: `<div><p><strong>Quote Sold: ${data.quote_number}</strong></p><p>Customer: ${data.customer_name}<br/>Sales Rep: ${data.sales_rep_name || '—'}<br/>Total: $${(data.total || 0).toFixed(2)}<br/>Renovation Type: ${data.renovation_type}</p></div>`
          })
        };
        
        // Get user's Teams chat ID (requires User.Read scope)
        const userRes = await fetch('https://graph.microsoft.com/v1.0/me', {
          headers: { 'Authorization': `Bearer ${accessToken}` }
        });
        const user = await userRes.json();
        
        if (user.id) {
          // Send to admin's chat
          await fetch(`https://graph.microsoft.com/v1.0/chats/${user.id}/messages`, {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${accessToken}`,
              'Content-Type': 'application/json'
            },
            body: teamsMessage.body
          });
        }
      }
    }

    return Response.json({ success: true });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});