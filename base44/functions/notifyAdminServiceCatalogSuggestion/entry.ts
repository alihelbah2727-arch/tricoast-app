import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';

// Notifies admins/finance/contract_admin when a consultant submits a new
// Service Catalog line item suggestion. Invoked from the SuggestLineItemDialog
// after the suggestion record is created.
export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);

    const { suggestion_id } = await req.json();
    if (!suggestion_id) {
      return Response.json({ error: 'suggestion_id required' }, { status: 400 });
    }

    const suggestion = await base44.asServiceRole.entities.ServiceCatalogSuggestion.get(suggestion_id);
    if (!suggestion) {
      return Response.json({ error: 'Suggestion not found' }, { status: 404 });
    }

    // Roles that can review suggestions (mirrors ServiceCatalogSuggestion RLS)
    const reviewRoles = ['admin', 'finance', 'contract_admin'];
    const allUsers = await base44.asServiceRole.entities.User.list();
    const recipients = allUsers.filter(u => reviewRoles.includes(u.role) && u.email);
    const recipientEmails = recipients.map(u => u.email);

    if (recipientEmails.length === 0) {
      return Response.json({ success: true, notified: 0 });
    }

    const subject = `New Service Catalog Suggestion — "${suggestion.line_item}"`;
    const body = `
      <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;color:#1a1a1a;">
        <div style="background:#1B2A4A;padding:20px 28px;border-radius:8px 8px 0 0;">
          <h2 style="color:white;margin:0;font-size:18px;">New Service Catalog Suggestion</h2>
          <p style="color:#ccc;margin:4px 0 0;font-size:13px;">Tri Coast Renovations — Review Required</p>
        </div>
        <div style="background:white;padding:24px 28px;border:1px solid #e5e7eb;border-top:none;">
          <p style="margin:0 0 16px;font-size:14px;color:#374151;">A consultant has suggested a new line item for the Service Catalog:</p>
          <table style="width:100%;border-collapse:collapse;font-size:13px;border:1px solid #e5e7eb;border-radius:6px;overflow:hidden;">
            <tr style="background:#f9fafb;"><td style="padding:8px 12px;color:#6b7280;font-weight:600;width:40%;">Line Item</td><td style="padding:8px 12px;font-weight:700;color:#ea580c;">${suggestion.line_item || '—'}</td></tr>
            ${suggestion.description ? `<tr><td style="padding:8px 12px;color:#6b7280;font-weight:600;">Description</td><td style="padding:8px 12px;">${suggestion.description}</td></tr>` : ''}
            ${suggestion.note ? `<tr style="background:#f9fafb;"><td style="padding:8px 12px;color:#6b7280;font-weight:600;">Note to Admin</td><td style="padding:8px 12px;">${suggestion.note}</td></tr>` : ''}
            <tr><td style="padding:8px 12px;color:#6b7280;font-weight:600;">Submitted By</td><td style="padding:8px 12px;">${suggestion.submitted_by_name || '—'} (${suggestion.submitted_by_email || '—'})</td></tr>
            <tr style="background:#f9fafb;"><td style="padding:8px 12px;color:#6b7280;font-weight:600;">Renovation Type</td><td style="padding:8px 12px;">${suggestion.renovation_type || '—'}</td></tr>
            <tr><td style="padding:8px 12px;color:#6b7280;font-weight:600;">Region</td><td style="padding:8px 12px;">${suggestion.region || '—'}</td></tr>
            ${suggestion.quote_number ? `<tr style="background:#f9fafb;"><td style="padding:8px 12px;color:#6b7280;font-weight:600;">From Quote</td><td style="padding:8px 12px;">${suggestion.quote_number}</td></tr>` : ''}
          </table>
          <p style="margin:20px 0 0;font-size:13px;color:#6b7280;"><a href="https://tricoast-os.base44.app/approvals" style="color:#ea580c;font-weight:600;text-decoration:none;">Go to Approvals → Catalog Suggestions →</a></p>
        </div>
        <div style="background:#f8f9fa;padding:12px 28px;border-radius:0 0 8px 8px;border:1px solid #e5e7eb;border-top:none;font-size:11px;color:#9ca3af;text-align:center;">
          Tri Coast Renovations • Automated Notification
        </div>
      </div>
    `;

    // In-app notifications + emails (best-effort, never block)
    await Promise.all(recipients.map(u =>
      base44.asServiceRole.entities.Notification.create({
        user_email: u.email,
        type: 'approval',
        message: `New Service Catalog suggestion from ${suggestion.submitted_by_name || suggestion.submitted_by_email || 'a consultant'}: "${suggestion.line_item}".`,
        quote_id: suggestion.quote_id || '',
        quote_number: suggestion.quote_number || '',
        read: false,
      }).catch(e => console.error('notifyAdminServiceCatalogSuggestion: in-app error:', e.message))
    ));

    await Promise.all(recipientEmails.map(email =>
      base44.asServiceRole.integrations.Core.SendEmail({
        from_name: 'Tri Coast Renovations',
        to: email,
        subject,
        body,
      }).catch(e => console.error('notifyAdminServiceCatalogSuggestion: email error:', e.message))
    ));

    return Response.json({ success: true, notified: recipientEmails.length });
  } catch (error) {
    console.error('notifyAdminServiceCatalogSuggestion error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}