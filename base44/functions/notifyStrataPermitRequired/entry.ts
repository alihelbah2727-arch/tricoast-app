import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { quote_number, customer_name, sales_rep_name, quote_id } = await req.json();

    const allUsers = await base44.asServiceRole.entities.User.list();
    const admins = allUsers.filter(u => u.role === 'admin' && u.email);

    const subject = `⚠️ Strata Permit Required — Quote ${quote_number}`;
    const body = `
      <p><strong>A strata permit has been flagged as required for the following quote:</strong></p>
      <ul>
        <li><strong>Quote #:</strong> ${quote_number}</li>
        <li><strong>Customer:</strong> ${customer_name || 'N/A'}</li>
        <li><strong>Sales Rep:</strong> ${sales_rep_name || 'N/A'}</li>
        <li><strong>Region:</strong> British Columbia</li>
      </ul>
      <p>A <strong>General Permit</strong> line item ($400) has been automatically added to the quote. Please review and process the permit requirement.</p>
      <p>Please log into the app to review this quote.</p>
    `;

    await Promise.all(admins.map(u =>
      base44.asServiceRole.integrations.Core.SendEmail({ to: u.email, subject, body })
    ));

    return Response.json({ success: true, notified: admins.length });
  } catch (error) {
    console.error('notifyStrataPermitRequired error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});