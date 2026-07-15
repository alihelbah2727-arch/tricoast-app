import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';

const CONNECTOR_ID = '69fe47d47271a0db3c7ddfda';

async function graphRequest(accessToken, path, options = {}) {
  const res = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
    ...options,
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  if (!res.ok) throw new Error(`Graph API error: ${res.status} ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const body = await req.json();

    const notifications = body?.data?.value;
    if (!notifications || !Array.isArray(notifications)) {
      return Response.json({ skipped: true, reason: 'No notifications array' });
    }

    const results = [];

    for (const notification of notifications) {
      if (notification.changeType !== 'created') continue;

      const messageId = notification.resourceData?.id;
      if (!messageId) continue;

      // We need to identify which app user (rep) this notification belongs to.
      // The automation fires per-user; we use their stored connection.
      // Try to get the connection for this app user by finding users who have connected Outlook.
      // Since this is a connector automation, we query users via service role.

      // Find the user whose subscription triggered this
      // The notification comes from a specific user's subscription — we identify by listing app users with connections
      // and trying each until we get the message (or use the subscription owner).
      // Simpler approach: fetch the message using the service role connection if available,
      // or iterate users with connections. We'll use asServiceRole to list users then try their connection.

      let messageData = null;
      let repEmail = null;
      let repName = null;

      // Get all users and try to find who owns this subscription
      const allUsers = await base44.asServiceRole.entities.User.list();

      for (const u of allUsers) {
        try {
          const { accessToken } = await base44.asServiceRole.connectors.getCurrentAppUserConnection(CONNECTOR_ID, u.id);
          const msg = await graphRequest(accessToken, `/me/messages/${messageId}`);
          if (msg) {
            messageData = msg;
            repEmail = u.email;
            repName = u.full_name;
            break;
          }
        } catch {
          // This user doesn't have the message or isn't connected — try next
          continue;
        }
      }

      if (!messageData) {
        console.log('Could not fetch message for notification', messageId);
        results.push({ messageId, status: 'skipped', reason: 'Could not fetch message' });
        continue;
      }

      const subject = messageData.subject || '';
      const body_text = messageData.body?.content || '';
      const sender_name = messageData.from?.emailAddress?.name || '';
      const sender_email = messageData.from?.emailAddress?.address || '';

      // Use AI to extract lead info from the email
      let extracted = null;
      try {
        extracted = await base44.asServiceRole.integrations.Core.InvokeLLM({
          prompt: `You are a lead extraction assistant. Given this email, extract the customer's contact info and renovation interest.
Return ONLY valid JSON with these fields (use null if not found):
{
  "customer_name": string,
  "phone": string,
  "email": string,
  "address": string,
  "city": string,
  "postal_code": string,
  "renovation_type": one of ["3PC Bathroom","4 Piece Bathroom","Powder Room","Basement Bath New Build","Full Kitchen Renovation","Miscellaneous Fees","Tub to Shower Conversion","Tile Install"] or null,
  "notes": string (brief summary of the request),
  "is_lead_email": boolean (true if this is a genuine customer inquiry, false if it's spam/marketing/internal)
}

Email Subject: ${subject}
From: ${sender_name} <${sender_email}>
Body:
${body_text.replace(/<[^>]*>/g, ' ').substring(0, 3000)}`,
          response_json_schema: {
            type: 'object',
            properties: {
              customer_name: { type: 'string' },
              phone: { type: 'string' },
              email: { type: 'string' },
              address: { type: 'string' },
              city: { type: 'string' },
              postal_code: { type: 'string' },
              renovation_type: { type: 'string' },
              notes: { type: 'string' },
              is_lead_email: { type: 'boolean' },
            },
          },
        });
      } catch (aiErr) {
        console.error('AI extraction failed:', aiErr.message);
        results.push({ messageId, status: 'failed', reason: 'AI extraction failed' });
        continue;
      }

      if (!extracted?.is_lead_email) {
        console.log('Email is not a lead inquiry, skipping');
        results.push({ messageId, status: 'skipped', reason: 'Not a lead email' });
        continue;
      }

      // Check for duplicate by email or phone
      if (extracted.email) {
        const existing = await base44.asServiceRole.entities.Lead.filter({ email: extracted.email });
        if (existing.length > 0) {
          console.log('Duplicate lead by email:', extracted.email);
          results.push({ messageId, status: 'duplicate', leadId: existing[0].id });
          continue;
        }
      }

      // Generate lead number
      let leadNumber = null;
      try {
        const numRes = await base44.asServiceRole.functions.invoke('generateLeadNumber', {});
        leadNumber = numRes?.lead_number || null;
      } catch {
        // non-critical
      }

      // Create the lead
      const lead = await base44.asServiceRole.entities.Lead.create({
        lead_number: leadNumber,
        customer_name: extracted.customer_name || sender_name || 'Unknown',
        email: extracted.email || sender_email || null,
        phone: extracted.phone || null,
        address: extracted.address || null,
        city: extracted.city || null,
        postal_code: extracted.postal_code || null,
        renovation_type: extracted.renovation_type || null,
        notes: extracted.notes || `Email subject: ${subject}`,
        source: 'Email',
        status: 'New',
        assigned_to_email: repEmail,
        assigned_to_name: repName,
        date_lead_captured: new Date().toISOString().split('T')[0],
      });

      console.log('Lead created:', lead.id, 'for rep:', repEmail);
      results.push({ messageId, status: 'created', leadId: lead.id });
    }

    return Response.json({ success: true, results });
  } catch (error) {
    console.error('parseOutlookLeadEmail error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});