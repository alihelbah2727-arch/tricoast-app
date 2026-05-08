import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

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
      return Response.json({ ok: true, message: 'No notifications' });
    }

    const { accessToken } = await base44.asServiceRole.connectors.getConnection('outlook');

    for (const notification of notifications) {
      if (notification.changeType !== 'created') continue;

      const messageId = notification.resourceData?.id;
      if (!messageId) continue;

      // Fetch the full email from techadmin mailbox
      let message = null;
      try {
        message = await graphRequest(accessToken, `/users/techadmin@tricoastrenos.com/messages/${messageId}`);
      } catch {
        message = await graphRequest(accessToken, `/me/messages/${messageId}`);
      }
      if (!message) continue;

      const subject = message.subject || '';
      const bodyContent = message.body?.content || '';
      const bodyText = bodyContent.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

      // Fetch email attachments
      let emailAttachments = [];
      try {
        let attachmentsData = null;
        try {
          attachmentsData = await graphRequest(accessToken, `/users/techadmin@tricoastrenos.com/messages/${messageId}/attachments`);
        } catch {
          attachmentsData = await graphRequest(accessToken, `/me/messages/${messageId}/attachments`);
        }
        const attachments = attachmentsData?.value || [];
        for (const att of attachments) {
          if (!att.contentBytes) continue;
          // Decode base64 to binary
          const binaryStr = atob(att.contentBytes);
          const bytes = new Uint8Array(binaryStr.length);
          for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);
          const blob = new Blob([bytes], { type: att.contentType || 'application/octet-stream' });
          const { file_url } = await base44.asServiceRole.integrations.Core.UploadFile({ file: blob });
          emailAttachments.push({ url: file_url, name: att.name, content_type: att.contentType || 'application/octet-stream' });
        }
      } catch (attErr) {
        console.log('Could not fetch attachments:', attErr.message);
      }

      // Use AI to parse lead info from the email
      const parsed = await base44.asServiceRole.integrations.Core.InvokeLLM({
        prompt: `You are parsing a lead email from a Home Depot store for a renovation company.
Extract the following fields from the email and return them as JSON.
If a field is not found, return null for that field.

Email Subject: ${subject}
Email Body: ${bodyText}

Sections to look for in the email:
- "Booking ID No": This is the external booking/lead ID number.
- "Store": This is the store_number.
- "Your Customer Information": Contains customer name, phone, and email.
- "Project Location": Contains street address, city, province (region), and postal code.
- "Service Details": Contains the type of bathroom/kitchen renovation and the service name (e.g. "Supply & Install", "Labour Only").
- "Additional Information": Specific customer requests or notes.

Fields to extract:
- booking_id: The Booking ID No (digits only, e.g. "701697076")
- customer_name: Full name of the customer
- email: Customer email address
- phone: Customer phone number
- address: Street address only (no city/province/postal)
- city: City name
- postal_code: Postal code (e.g. "K0E 1T0")
- renovation_type: Type of renovation (pick the closest match from: "3PC Bathroom", "4 Piece Bathroom", "Powder Room", "Basement Bath New Build", "Full Kitchen Renovation", "Miscellaneous Fees", "Tub to Shower Conversion", "Tile Install"). "3 Piece Bathroom" maps to "3PC Bathroom", "4 Piece Bathroom" stays as is.
- project_type: The service name/type from Service Details (e.g. "Supply & Install", "Labour Only"). Extract the exact text as it appears.
- store_number: The Home Depot store number (digits only, e.g. "7085")
- store_name: The Home Depot store name or location if available
- region: Canadian province full name (e.g. "Ontario", "British Columbia", "Alberta")
- notes: Combine the Additional Information text and any emergency status
- project_photo_urls: Array of any URLs in the email that link to project photos or a photo gallery (e.g. links containing "photo", "image", "gallery", "picture", or similar). Return as an array of strings. If none, return an empty array.`,
        response_json_schema: {
          type: 'object',
          properties: {
            booking_id: { type: 'string' },
            customer_name: { type: 'string' },
            email: { type: 'string' },
            phone: { type: 'string' },
            address: { type: 'string' },
            city: { type: 'string' },
            postal_code: { type: 'string' },
            renovation_type: { type: 'string' },
            project_type: { type: 'string' },
            store_number: { type: 'string' },
            store_name: { type: 'string' },
            region: { type: 'string' },
            notes: { type: 'string' },
            project_photo_urls: { type: 'array', items: { type: 'string' } },
          },
        },
      });

      if (!parsed?.customer_name) {
        console.log('Could not parse customer name from email, skipping.');
        continue;
      }

      // --- 50/50 Store-Based Assignment ---
      // Find all sales reps assigned to this store
      const allUsers = await base44.asServiceRole.entities.User.list();
      const storeReps = allUsers.filter(u =>
        (u.role === 'user') &&
        u.assigned_stores &&
        u.assigned_stores.includes(parsed.store_number)
      );

      // Fallback: reps matching region
      const eligibleReps = storeReps.length > 0
        ? storeReps
        : allUsers.filter(u => u.role === 'user' && u.region === parsed.region);

      let assignedRep = null;

      if (eligibleReps.length > 0) {
        if (eligibleReps.length === 1) {
          assignedRep = eligibleReps[0];
        } else {
          // 50/50 round-robin: check AppSettings for last assigned rep for this store
          const settingKey = `last_lead_rep_store_${parsed.store_number || 'default'}`;
          const settings = await base44.asServiceRole.entities.AppSettings.filter({ key: settingKey });
          const lastAssignedEmail = settings.length > 0 ? settings[0].value : null;

          // Find the rep who is NOT the last one assigned (round-robin)
          const lastIdx = eligibleReps.findIndex(r => r.email === lastAssignedEmail);
          const nextIdx = (lastIdx + 1) % eligibleReps.length;
          assignedRep = eligibleReps[nextIdx];

          // Save who was just assigned
          if (settings.length > 0) {
            await base44.asServiceRole.entities.AppSettings.update(settings[0].id, { value: assignedRep.email });
          } else {
            await base44.asServiceRole.entities.AppSettings.create({ key: settingKey, value: assignedRep.email });
          }
        }
      }

      // Create the lead
      const lead = await base44.asServiceRole.entities.Lead.create({
        booking_id: parsed.booking_id || '',
        customer_name: parsed.customer_name,
        email: parsed.email || '',
        phone: parsed.phone || '',
        address: parsed.address || '',
        city: parsed.city || '',
        postal_code: parsed.postal_code || '',
        renovation_type: parsed.renovation_type || '',
        project_type: parsed.project_type || '',
        store_number: parsed.store_number || '',
        store_name: parsed.store_name || '',
        region: parsed.region || '',
        notes: parsed.notes || `Parsed from email: "${subject}"`,
        project_photo_urls: parsed.project_photo_urls || [],
        email_attachments: emailAttachments,
        source: 'Online',
        status: 'New',
        assigned_to_email: assignedRep?.email || '',
        assigned_to_name: assignedRep?.full_name || '',
      });

      console.log(`Lead created: ${lead.id} for ${parsed.customer_name}, assigned to ${assignedRep?.full_name || 'unassigned'}`);

      // Notify the assigned rep by email if we have one
      if (assignedRep?.email) {
        await base44.asServiceRole.integrations.Core.SendEmail({
          to: assignedRep.email,
          subject: `New Lead Assigned: ${parsed.customer_name}`,
          body: `Hi ${assignedRep.full_name},\n\nA new lead has been assigned to you from ${parsed.store_name || 'Store ' + parsed.store_number}.\n\nCustomer: ${parsed.customer_name}\nPhone: ${parsed.phone || 'N/A'}\nEmail: ${parsed.email || 'N/A'}\nAddress: ${parsed.address || 'N/A'}\nRenovation Type: ${parsed.renovation_type || 'N/A'}\n\nPlease follow up as soon as possible.\n\nThanks!`,
        });
      }
    }

    return Response.json({ ok: true });
  } catch (error) {
    console.error('Error processing lead email:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});