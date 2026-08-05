import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

const CONNECTOR_ID = '69fe47d47271a0db3c7ddfda'; // Outlook Sales Rep Connector (app-user)

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { recipients = [], ccRecipients = [], subject, bodyHtml } = await req.json();

    if (!subject || !bodyHtml) {
      return Response.json({ error: 'Missing subject or body' }, { status: 400 });
    }
    if (!Array.isArray(recipients) || recipients.length === 0) {
      return Response.json({ error: 'At least one recipient is required' }, { status: 400 });
    }

    const { accessToken } = await base44.asServiceRole.connectors.getCurrentAppUserConnection(CONNECTOR_ID);

    const toRecipients = recipients.map(address => ({ emailAddress: { address } }));
    const cc = (ccRecipients || []).map(address => ({ emailAddress: { address } }));

    const response = await fetch('https://graph.microsoft.com/v1.0/me/messages', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        subject,
        toRecipients,
        ccRecipients: cc,
        body: { contentType: 'HTML', content: bodyHtml },
        isRead: false,
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      return Response.json({ error: `Graph API error: ${response.status} ${text}` }, { status: 502 });
    }

    const created = await response.json();
    return Response.json({ draftId: created.id, connected: true });
  } catch (error) {
    // 403/404 from getCurrentAppUserConnection when the rep hasn't connected Outlook
    const msg = error?.message || String(error);
    if (/not connected|no .*connection|connection.*found|connector|403|401/i.test(msg)) {
      return Response.json({ connected: false, error: 'Outlook not connected' }, { status: 200 });
    }
    return Response.json({ error: msg }, { status: 500 });
  }
}