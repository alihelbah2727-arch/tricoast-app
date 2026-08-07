import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';
import { autoAssignRep } from '../../shared/autoAssignRep.ts';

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

// Use LLM to extract lead fields from email body
async function extractLeadFromEmail(base44, subject, body, fromName, fromEmail) {
  const prompt = `You are a lead extraction assistant for a home renovation company (Tri Coast).
Extract customer lead information from the following email. 

Email Subject: ${subject}
From: ${fromName} <${fromEmail}>
Body:
${body}

Extract the following fields if present. Return ONLY a JSON object with these fields (use null if not found):
- customer_name: full name of the potential customer
- email: customer email address
- phone: customer phone number
- address: customer address
- city: customer city
- postal_code: customer postal code
- renovation_type: one of ["3PC Bathroom","4 Piece Bathroom","Powder Room","Basement Bath New Build","Full Kitchen Renovation","Miscellaneous Fees","Tub to Shower Conversion","Tile Install"] or null. Map service names like "Bathroom Renovation Services" to "3PC Bathroom", "Tub to Shower Conversion" to "Tub to Shower Conversion", "Basement Renovation Services" to "Basement Bath New Build", etc.
- service_name: the raw service/project type text exactly as it appears in the email (e.g. "Bathroom Renovation Services", "Supply & Install", "Labour Only") — look for "Service" or "Project Type" fields
- booking_id: the Booking ID number from the email (e.g. "701747282") — look for "Booking ID No" or "Booking ID No:"
- store_number: the store number from the email (e.g. "7026") — look for "Store" followed by a number
- region: the full Canadian province name derived from the province abbreviation in the address (e.g. "ON" → "Ontario", "BC" → "British Columbia", "AB" → "Alberta", "QC" → "Quebec", "MB" → "Manitoba", "SK" → "Saskatchewan", "NS" → "Nova Scotia", "NB" → "New Brunswick", "NL" → "Newfoundland and Labrador", "PE" → "Prince Edward Island", "YT" → "Yukon", "NT" → "Northwest Territories", "NU" → "Nunavut") — look for the province abbreviation in the address field
- notes: any other relevant details from the email including service details and additional information
- source: always "Home Depot" if the email mentions Home Depot, otherwise "Outlook Email"

If this email does not appear to be a customer lead inquiry (e.g. it's spam, internal, or unrelated), set a field "is_lead": false. Otherwise set "is_lead": true.`;

  const result = await base44.asServiceRole.integrations.Core.InvokeLLM({
    prompt,
    response_json_schema: {
      type: 'object',
      properties: {
        is_lead: { type: 'boolean' },
        customer_name: { type: 'string' },
        email: { type: 'string' },
        phone: { type: 'string' },
        address: { type: 'string' },
        city: { type: 'string' },
        postal_code: { type: 'string' },
        renovation_type: { type: 'string' },
        service_name: { type: 'string' },
        booking_id: { type: 'string' },
        store_number: { type: 'string' },
        region: { type: 'string' },
        notes: { type: 'string' },
        source: { type: 'string' },
      },
    },
  });
  return result;
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const payload = await req.json();

    // Handle webhook validation (Microsoft sends a validation token on first setup)
    const url = new URL(req.url);
    const validationToken = url.searchParams.get('validationToken');
    if (validationToken) {
      return new Response(validationToken, { status: 200, headers: { 'Content-Type': 'text/plain' } });
    }

    const notifications = payload?.data?.value || [];
    console.log(`Received ${notifications.length} Outlook notification(s)`);

    const { accessToken } = await base44.asServiceRole.connectors.getConnection('outlook');

    const results = [];

    for (const notification of notifications) {
      try {
        if (notification.changeType !== 'created') continue;

        const messageId = notification.resourceData?.id;
        if (!messageId) {
          console.log('No messageId in notification, skipping');
          continue;
        }

        // Fetch full message from Graph API
        const message = await graphRequest(accessToken, `/me/messages/${messageId}?$select=subject,body,from,receivedDateTime,isRead`);
        if (!message) {
          console.log(`Could not fetch message ${messageId}`);
          continue;
        }

        const subject = message.subject || '';
        const bodyContent = message.body?.content || '';
        // Strip HTML tags for cleaner LLM input
        const plainBody = bodyContent.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().substring(0, 3000);
        const fromName = message.from?.emailAddress?.name || '';
        const fromEmail = message.from?.emailAddress?.address || '';

        console.log(`Processing email from ${fromEmail}: "${subject}"`);

        // Extract lead info using LLM
        const extracted = await extractLeadFromEmail(base44, subject, plainBody, fromName, fromEmail);

        if (!extracted?.is_lead) {
          console.log(`Email "${subject}" does not appear to be a lead, skipping`);
          results.push({ messageId, skipped: true, reason: 'not_a_lead' });
          continue;
        }

        // De-duplicate narrowly so returning customers with a new job/store still flow through.
        let existingLead: any = null;
        if (extracted.booking_id) {
          const byBooking = await base44.asServiceRole.entities.Lead.filter({ booking_id: extracted.booking_id });
          if (byBooking.length > 0) existingLead = byBooking[0];
        }
        if (!existingLead && extracted.email && extracted.store_number) {
          const byEmailStore = await base44.asServiceRole.entities.Lead.filter({ email: extracted.email, store_number: extracted.store_number });
          if (byEmailStore.length > 0) existingLead = byEmailStore[0];
        }
        if (!existingLead && extracted.email) {
          // Only skip when the same customer emailed very recently and we have no booking/store to disambiguate
          const byEmail = await base44.asServiceRole.entities.Lead.filter({ email: extracted.email }, '-created_date', 20);
          const cutoff = Date.now() - 1000 * 60 * 60 * 24 * 45;
          existingLead = byEmail.find((l: any) => l.created_date && new Date(l.created_date).getTime() > cutoff) || null;
        }
        if (existingLead) {
          console.log(`Duplicate lead detected (email=${extracted.email}, booking=${extracted.booking_id}, store=${extracted.store_number}), skipping`);
          results.push({ messageId, skipped: true, reason: 'duplicate_email', existing_lead_id: existingLead.id });
          continue;
        }

        // Generate lead number
        let leadNumber = null;
        try {
          const genRes = await base44.asServiceRole.functions.invoke('generateLeadNumber', {});
          leadNumber = genRes?.lead_number || null;
        } catch (e) {
          console.log('Could not generate lead number:', e.message);
        }

        // Assign rep via the lead-automation system: LeadTypeAssignment -> StoreAssignment -> RepCapacityConfig -> fallback.
        let assignedEmail: string | null = null;
        let assignedName: string | null = null;
        let matchedRule = 'none';
        try {
          const assignment = await autoAssignRep(base44, {
            renovation_type: extracted.renovation_type || null,
            store_number: extracted.store_number || null,
            store_name: null,
            region: extracted.region || null,
          });
          assignedEmail = assignment.rep_email || null;
          assignedName = assignment.rep_name || null;
          matchedRule = assignment.matched_rule;
          console.log(`Auto-assigned to ${assignedName} (${assignedEmail}) via rule=${matchedRule}`);
        } catch (e) {
          console.log('Auto-assignment failed:', (e as Error).message);
        }

        // Create the lead
        const leadData = {
          lead_number: leadNumber,
          customer_name: extracted.customer_name || fromName || 'Unknown',
          email: extracted.email || fromEmail || null,
          phone: extracted.phone || null,
          address: extracted.address || null,
          city: extracted.city || null,
          postal_code: extracted.postal_code || null,
          renovation_type: extracted.renovation_type || null,
          project_type: extracted.service_name || null,
          booking_id: extracted.booking_id || null,
          store_number: extracted.store_number || null,
          region: extracted.region || null,
          notes: extracted.notes || null,
          source: extracted.source || 'Home Depot',
          status: 'New',
          date_lead_captured: new Date().toISOString().split('T')[0],
          assigned_to_email: assignedEmail,
          assigned_to_name: assignedName,
        };

        const newLead = await base44.asServiceRole.entities.Lead.create(leadData);
        console.log(`Created lead ${newLead.id} for ${leadData.customer_name}`);

        // Send assignment email to the assigned rep
        if (assignedEmail) {
          try {
            await base44.asServiceRole.integrations.Core.SendEmail({
              to: assignedEmail,
              subject: `New Lead Assigned: ${leadData.customer_name}`,
              body: `
<p>Hi ${assignedName || assignedEmail},</p>

<p>A new lead has been assigned to you from <strong>${leadData.source || 'Home Depot'}</strong>.</p>

<table style="border-collapse: collapse; width: 100%; max-width: 600px;">
  <tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold; width: 160px;">Customer Name</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${leadData.customer_name}</td></tr>
  ${leadData.booking_id ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Booking ID</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${leadData.booking_id}</td></tr>` : ''}
  ${leadData.email ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Email</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${leadData.email}</td></tr>` : ''}
  ${leadData.phone ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Phone</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${leadData.phone}</td></tr>` : ''}
  ${leadData.address ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Address</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${leadData.address}${leadData.city ? ', ' + leadData.city : ''}${leadData.postal_code ? ' ' + leadData.postal_code : ''}</td></tr>` : ''}
  ${leadData.region ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Region</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${leadData.region}</td></tr>` : ''}
  ${leadData.store_number ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Store</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">#${leadData.store_number}</td></tr>` : ''}
  ${leadData.renovation_type ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Renovation Type</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${leadData.renovation_type}</td></tr>` : ''}
  ${leadData.project_type ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Service</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${leadData.project_type}</td></tr>` : ''}
  ${leadData.notes ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Notes</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${leadData.notes}</td></tr>` : ''}
</table>

<p style="margin-top: 16px;">Please follow up with this customer as soon as possible.</p>
<p><a href="https://tricoast-os.base44.app/leads" style="display: inline-block; margin-top: 8px; padding: 10px 20px; background-color: #ea580c; color: white; text-decoration: none; border-radius: 6px; font-weight: bold;">View Lead in Tri Coast OS →</a></p>
<p>— Tri Coast OS</p>
              `.trim(),
            });
            console.log(`Assignment email sent to ${assignedEmail}`);
          } catch (e) {
            console.log('Failed to send assignment email:', e.message);
          }
        }

        results.push({ messageId, created: true, lead_id: newLead.id, customer_name: leadData.customer_name });
      } catch (err) {
        console.error(`Error processing notification:`, err.message);
        results.push({ error: err.message });
      }
    }

    return Response.json({ success: true, processed: results.length, results });
  } catch (error) {
    console.error('parseOutlookLeadEmail error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});