import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { quote_number, customer_name, sales_rep_name, sales_rep_email, region } = await req.json();

    const subject = `⚠️ Permits Required — ${customer_name} (${quote_number})`;
    const body = `
      <p><strong>Permit alert from ${sales_rep_name || sales_rep_email}:</strong></p>
      <p>A condo/strata job in <strong>${region}</strong> requires permits.</p>
      <ul>
        <li><strong>Quote #:</strong> ${quote_number}</li>
        <li><strong>Customer:</strong> ${customer_name}</li>
        <li><strong>Sales Rep:</strong> ${sales_rep_name} (${sales_rep_email})</li>
        <li><strong>Region:</strong> ${region}</li>
      </ul>
      <p>A "General Permit" line item ($400) has been added to the quote automatically. Please review and follow up.</p>
    `;

    const allUsers = await base44.asServiceRole.entities.User.list();
    const admins = allUsers.filter(u => u.role === 'admin' && u.email);

    if (admins.length > 0) {
      await Promise.all(admins.map(u =>
        base44.asServiceRole.integrations.Core.SendEmail({ to: u.email, subject, body })
      ));
    }

    return Response.json({ success: true, notified: admins.length });
  } catch (error) {
    console.error('notifyPermitRequired error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});