import { createClientFromRequest } from 'npm:@base44/sdk@0.8.38';
import { autoAssignRep } from '../../shared/autoAssignRep.ts';
import { getNotificationCCEmails } from '../../shared/getNotificationCCEmails.ts';
import { getTriCoastLogoImg } from '../../shared/triCoastLogo.ts';
import { getLeadAssignmentWatchers } from '../../shared/leadAssignmentWatchers.ts';
import { findDuplicateClient } from '../../shared/duplicateClientMatch.ts';
import { customerMatchEmail } from '../../shared/genericEmail.ts';
import { deriveLeadTypes, canonicalRenovationType } from '../../shared/leadTypeMapper.ts';
import { isLeadTypeAllowed } from '../../shared/leadTypeIntake.ts';
import { checkLeadEmailExclusion } from '../../shared/leadEmailExclusion.ts';
import { recordLeadAssignment } from '../../shared/leadAssignmentAudit.ts';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');

// Branded direct send via Resend using the verified tricoast-os.com domain.
// SendEmail integration defaults to a non-branded sender that tricoastrenos.com
// mailboxes filter out; the brand-verified domain reaches them reliably.
async function sendBrandedEmail({ to, cc, subject, bodyHtml, replyTo }: { to: string; cc?: string[]; subject: string; bodyHtml: string; replyTo?: string; }): Promise<void> {
  const fullHtml = `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"/></head>
<body style="font-family:Arial,sans-serif;font-size:15px;color:#333;max-width:600px;margin:0 auto;padding:24px;">
  <div style="margin-bottom:24px;padding-bottom:16px;border-bottom:3px solid #F26522;">
    ${getTriCoastLogoImg('max-width:180px;height:auto;display:block;')}
    <div style="font-size:11px;color:#F26522;font-weight:700;margin-top:6px;">The Home Depot's Trusted National Renovator</div>
    <div style="font-size:11px;color:#555;">1-888-510-RENO (7366)</div>
  </div>
  <div>${bodyHtml}</div>
</body>
</html>`;
  const payload: Record<string, any> = {
    from: `Tri Coast OS <noreply@tricoast-os.com>`,
    to,
    subject,
    html: fullHtml,
  };
  if (cc && cc.length) payload.cc = cc;
  if (replyTo) payload.reply_to = replyTo;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Resend error: ${err}`);
  }
}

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
- service_name: the raw service/project type text exactly as it appears in the email (e.g. "Bathroom Renovation Services", "Tub to Shower Conversion", "Supply & Install", "Labour Only") — look for "Service" or "Project Type" fields. Copy this verbatim from the email's Service/Project Type field.
- renovation_type: Derive this ONLY from the service_name field above. Return "Tub to Shower Conversion" ONLY if the service_name itself explicitly contains the words "tub to shower" (or "tub-to-shower"). Do NOT infer it from the notes, customer comments, body text, or any other part of the email — if the service_name does not literally mention converting a tub to a shower, return null. Generic service names like "Bathroom Renovation Services" must map to null.
- booking_id: the Booking ID / Purchase Order / Measure number from the email (e.g. "701747282" or "539806113") — look for "Booking ID No", "Purchase Order", "PO Number" or "Measure Number". This is the number that identifies the measure/job itself. NEVER put the "Order Number" or "Sales Order" number here.
- order_number: the separate Home Depot order / sales order number (e.g. "618368810"), ONLY when the email shows one that is different from the booking/PO/measure number above — otherwise null.
- store_number: the store number from the email (e.g. "7026") — look for "Store" followed by a number
- region: the full Canadian province name derived from the province abbreviation in the address (e.g. "ON" → "Ontario", "BC" → "British Columbia", "AB" → "Alberta", "QC" → "Quebec", "MB" → "Manitoba", "SK" → "Saskatchewan", "NS" → "Nova Scotia", "NB" → "New Brunswick", "NL" → "Newfoundland and Labrador", "PE" → "Prince Edward Island", "YT" → "Yukon", "NT" → "Northwest Territories", "NU" → "Nunavut") — look for the province abbreviation in the address field
- notes: any other relevant context from the email (e.g. scheduling preferences, access notes, special requests, budget, photos availability). Do NOT include the renovation type or service/project type here — those are captured in renovation_type and service_name. Specifically, do not mention "Tub to Shower Conversion", "tub to shower", or any generic service label in the notes field; only include concrete customer-provided details beyond the service type.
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
        order_number: { type: 'string' },
        store_number: { type: 'string' },
        region: { type: 'string' },
        notes: { type: 'string' },
        source: { type: 'string' },
      },
    },
  });
  return result;
}

// Pull all clickable URLs out of an email (href/src in HTML + bare URLs in text)
function extractLinksFromEmail(bodyHtml: string, bodyText: string): string[] {
  const links = new Set<string>();
  const re = /(?:href|src)\s*=\s*["']([^"']+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(bodyHtml || '')) !== null) {
    if (/^https?:\/\//i.test(m[1])) links.add(m[1]);
  }
  const tx = /\b(https?:\/\/[^\s<>"'\)\]]+)/gi;
  let t: RegExpExecArray | null;
  while ((t = tx.exec(bodyText || '')) !== null) {
    links.add(t[1].replace(/[.,;:]+$/g, ''));
  }
  return [...links];
}

// Home Depot "Purchase Order" / "Revised Purchase Order" emails carry no customer
// details in the body — every field lives in the attached PO PDF. A MEASURE PO is
// the customer buying a measure, so it becomes a Measure lead (booking id = PO
// number). Material POs are purchasing documents and are deliberately left alone.
const PROVINCE_NAMES: Record<string, string> = {
  ON: 'Ontario', BC: 'British Columbia', AB: 'Alberta', QC: 'Quebec', MB: 'Manitoba',
  SK: 'Saskatchewan', NS: 'Nova Scotia', NB: 'New Brunswick', NL: 'Newfoundland and Labrador',
  PE: 'Prince Edward Island', YT: 'Yukon', NT: 'Northwest Territories', NU: 'Nunavut',
};

// Home Depot measure emails name the measure as "Measure po 539806113" (or
// "Measure #539806113") alongside a separate order number, e.g.
// "ON 7003 JAMES AUGUSTINE 618368810  Measure po 539806113". The measure number
// is the lead's identity: the order number must never become the booking id,
// or a single measure ends up as two leads.
function measureNumberFromText(subject: string, body: string): string | null {
  const text = `${subject || ''}\n${body || ''}`;
  const m = text.match(/measure\s*(?:po|purchase\s*order|#|no\.?|number)?\s*[:#]?\s*(\d{6,})/i);
  return m ? m[1].trim() : null;
}

async function extractMeasurePoLead(base44: any, accessToken: string, messageId: string, message: any) {
  const subject = String(message.subject || '');
  if (!/purchase order/i.test(subject)) return null;
  if (!message.hasAttachments) return null;

  let attachments: any[] = [];
  try {
    const attachRes = await graphRequest(accessToken, `/me/messages/${messageId}/attachments`);
    attachments = (attachRes?.value || []) as any[];
  } catch (e) {
    console.log('PO attachment list failed:', (e as Error).message);
    return null;
  }
  const pdf = attachments.find((a) => String(a.contentType || '').toLowerCase() === 'application/pdf' || /\.pdf$/i.test(String(a.name || '')));
  if (!pdf) return null;

  let pdfUrl = await uploadAttachment(base44, pdf);
  if (!pdfUrl) pdfUrl = await fetchAttachmentBinaryUpload(base44, accessToken, messageId, pdf);
  if (!pdfUrl) return null;
  // Keep the uploaded PO so the lead always carries it, even when the later
  // Graph attachment read comes back empty.
  const pdfAttachment = {
    url: pdfUrl,
    name: pdf.name || 'purchase-order.pdf',
    content_type: pdf.contentType || 'application/pdf',
  };

  // A single transient extraction failure used to drop the whole measure PO
  // silently, leaving the lead with no PO on file. Retry once before giving up.
  let out: any = null;
  for (let attempt = 0; attempt < 2 && !out; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 2000));
    try {
      const res = await base44.asServiceRole.integrations.Core.ExtractDataFromUploadedFile({
        file_url: pdfUrl,
        json_schema: {
          type: 'object',
          properties: {
            po_number: { type: 'string' },
            sales_order_number: { type: 'string' },
            store_number: { type: 'string' },
            order_date: { type: 'string' },
            customer_name: { type: 'string' },
            address: { type: 'string' },
            city: { type: 'string' },
            province: { type: 'string' },
            postal_code: { type: 'string' },
            phone: { type: 'string' },
            service_or_project_type: { type: 'string' },
            line_items: { type: 'array', items: { type: 'string' } },
          },
        },
      });
      out = res?.output || null;
    } catch (e) {
      console.log(`PO PDF extraction failed (attempt ${attempt + 1}):`, (e as Error).message);
    }
  }
  if (!out) return null;

  // Only a MEASURE order is a lead. Anything else on a PO (materials) is a
  // purchasing document and must not create a lead.
  if (!String(out.service_or_project_type || '').toUpperCase().includes('MEASURE')) return null;

  const province = String(out.province || '').trim().toUpperCase();
  // The Purchase Order number in the subject is the measure number and is the
  // reliable key. The PDF also carries a separate Sales Order number, which must
  // never become the lead's booking id — that would split one measure in two.
  const subjectPo = (subject.match(/#\s*(\d+)/) || [])[1] || null;
  const poNumber = subjectPo || String(out.po_number || '').trim() || null;
  const salesOrder = String(out.sales_order_number || '').trim() || null;
  const orderNumber = salesOrder && salesOrder !== poNumber ? salesOrder : null;
  const lineItems = Array.isArray(out.line_items) ? out.line_items.filter(Boolean) : [];
  const isRevised = /revised/i.test(subject);

  return {
    is_lead: true,
    customer_name: out.customer_name ? String(out.customer_name).replace(/\s*,\s*/g, ', ').trim() : null,
    email: null,
    phone: out.phone || null,
    address: out.address || null,
    city: out.city || null,
    postal_code: out.postal_code || null,
    service_name: 'MEASURE',
    lead_type: 'Measure',
    renovation_type: null,
    booking_id: poNumber,
    order_number: orderNumber,
    store_number: out.store_number ? String(out.store_number).trim() : null,
    region: PROVINCE_NAMES[province] || null,
    notes: [
      `Home Depot ${isRevised ? 'REVISED ' : ''}MEASURE purchase order #${poNumber || 'unknown'} (store ${out.store_number || 'unknown'}).`,
      out.order_date ? `Order date: ${out.order_date}.` : '',
      orderNumber ? `Sales order: ${orderNumber}.` : '',
      lineItems.length ? `PO lines:\n${lineItems.map((l: string) => '- ' + l).join('\n')}` : '',
    ].filter(Boolean).join('\n') || null,
    _po_attachment: pdfAttachment,
  };
}

// Upload a single email attachment to project storage, returning its file URL
async function uploadAttachment(base44: any, attachment: any): Promise<string | null> {
  const maxBytes = 8 * 1024 * 1024;
  if (!attachment || (attachment.size || 0) > maxBytes) return null;
  const b64 = attachment.contentBytes || '';
  if (!b64) return null;
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const name = attachment.name || 'attachment';
    const ct = attachment.contentType || 'application/octet-stream';
    const file = new File([bytes], name, { type: ct });
    const res = await base44.asServiceRole.integrations.Core.UploadFile({ file });
    return res?.file_url || null;
  } catch {
    return null;
  }
}

// Fallback for attachments whose contentBytes are not returned inline (large
// attachments): stream the raw bytes from Graph and upload those directly.
async function fetchAttachmentBinaryUpload(
  base44: any,
  accessToken: string,
  messageId: string,
  att: any
): Promise<string | null> {
  const maxBytes = 8 * 1024 * 1024;
  try {
    const attId = encodeURIComponent(att.id || '');
    if (!attId) return null;
    const r = await fetch(
      `https://graph.microsoft.com/v1.0/me/messages/${messageId}/attachments/${attId}/$value`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!r.ok) return null;
    const blob = await r.blob();
    if (!blob || blob.size > maxBytes) return null;
    const file = new File([blob], att.name || 'attachment', {
      type: att.contentType || 'application/octet-stream',
    });
    const res = await base44.asServiceRole.integrations.Core.UploadFile({ file });
    return res?.file_url || null;
  } catch {
    return null;
  }
}

// Fetch all attachments on an Outlook message, upload each to project storage,
// and classify them into images (project_photos) vs all files (email_attachments).
// Reused for both brand-new leads and inbound replies that map to an existing lead.
async function fetchEmailAttachments(
  base44: any,
  accessToken: string,
  message: any,
  messageId: string,
  skipNames?: Set<string>
): Promise<{ uploadedPhotos: any[]; uploadedAttachments: any[] }> {
  const uploadedPhotos: any[] = [];
  const uploadedAttachments: any[] = [];
  try {
    let attachments: any[] = [];
    if (message.hasAttachments) {
      // Outlook fires message-created before attachments have always synced,
      // so retry briefly when hasAttachments=true but the endpoint is empty.
      for (let attempt = 0; attempt < 3 && attachments.length === 0; attempt++) {
        if (attempt > 0) await new Promise((r) => setTimeout(r, 2000));
        const attachRes = await graphRequest(accessToken, `/me/messages/${messageId}/attachments`);
        attachments = (attachRes?.value || []) as any[];
        if (attachments.length === 0) console.log(`Attachments not ready yet (attempt ${attempt + 1})`);
      }
    }
    console.log(`Found ${attachments.length} attachment(s) for message ${messageId}`);
    for (const att of attachments) {
      // The polling fallback re-reads the same message on every pass, and each
      // upload produces a new URL — so a URL-based check can never recognise it
      // again and the lead collected many copies of one PDF. Skip by file name.
      if (skipNames?.has(String(att.name || '').trim().toLowerCase())) {
        console.log(`Skipping already-attached file "${att.name}"`);
        continue;
      }
      try {
        let url = await uploadAttachment(base44, att);
        if (!url && att.id) url = await fetchAttachmentBinaryUpload(base44, accessToken, messageId, att);
        if (!url) {
          console.log(`Could not upload attachment "${att.name}" (size=${att.size || '?'})`);
          continue;
        }
        uploadedAttachments.push({ url, name: att.name || 'attachment', content_type: att.contentType || '' });
        if (att.contentType && String(att.contentType).startsWith('image/')) {
          uploadedPhotos.push({ url, name: att.name || 'image' });
        }
      } catch (e) {
        console.log('Attachment upload failed:', (e as Error).message);
      }
    }
  } catch (e) {
    console.log('Could not fetch attachments:', (e as Error).message);
  }
  return { uploadedPhotos, uploadedAttachments };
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

    // Shared platform Outlook connector (builder's shared lead-intake mailbox).
    // Fires from both the connector webhook and the scheduled polling fallback,
    // neither of which has a calling app user, so the per-user connection can't be used here.
    const { accessToken } = await base44.asServiceRole.connectors.getConnection('outlook');
    if (!accessToken) {
      return Response.json({ error: 'Outlook shared connector not authorized — the builder must consent the Outlook connector.' }, { status: 500 });
    }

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
        const message = await graphRequest(accessToken, `/me/messages/${messageId}?$select=subject,body,from,receivedDateTime,isRead,hasAttachments`);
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

        // Home Depot customer-care / escalation / follow-up traffic reaches this
        // mailbox too. It carries a measure number but no customer lead, so it is
        // ignored here (before any LLM extraction) instead of becoming a lead.
        const exclusion = checkLeadEmailExclusion({ fromEmail, subject });
        if (exclusion.excluded) {
          console.log(`Ignoring non-lead email from ${fromEmail} ("${subject}"): ${exclusion.reason}`);
          results.push({ messageId, skipped: true, reason: 'customer_care_email', detail: exclusion.reason });
          continue;
        }

        // Pull clickable links out of the email body and classify them:
        // image URLs -> project photo links, document URLs -> lead documents,
        // everything else (maps, websites) -> appended to the lead notes.
        const emailLinks = extractLinksFromEmail(bodyContent, plainBody);
        const JUNK_LINK = ['unsubscribe', 'optout', 'preferences', 'privacy-policy', '/terms-of'];
        const photoUrls: string[] = [];
        const docLinks: { name: string; url: string }[] = [];
        const otherLinks: string[] = [];
        emailLinks.forEach((url) => {
          const low = url.toLowerCase();
          if (JUNK_LINK.some((j) => low.includes(j))) return;
          if (/\.(jpg|jpeg|png|gif|webp|bmp|svg)(\?|$)/i.test(url)) {
            photoUrls.push(url);
          } else if (/\.(pdf|doc|docx|xls|xlsx|txt)(\?|$)/i.test(url)) {
            const fname = url.split('/').pop()?.split('?')[0] || url;
            try { docLinks.push({ url, name: decodeURIComponent(fname) }); }
            catch { docLinks.push({ url, name: fname }); }
          } else {
            otherLinks.push(url);
          }
        });

        // A Home Depot MEASURE purchase order (including revised POs) keeps every
        // customer detail inside its attached PDF, so read those directly instead
        // of asking the LLM to guess from a body that carries none.
        const poLead = await extractMeasurePoLead(base44, accessToken, messageId, message);

        // Extract lead info using LLM
        const extracted = poLead || await extractLeadFromEmail(base44, subject, plainBody, fromName, fromEmail);

        // The LLM occasionally returns the literal string "null" (or "n/a") for
        // fields it was told to set to null — the JSON schema types every field as
        // string, so an actual JSON null can come back as "null". Normalize those
        // to real null so downstream routing checks (e.g. `!renovation_type`) work.
        const nullIfEmpty = (v: any) => {
          if (v == null) return null;
          const s = String(v).trim();
          if (!s || s.toLowerCase() === 'null' || s.toLowerCase() === 'n/a') return null;
          return v;
        };
        extracted.renovation_type = nullIfEmpty(extracted.renovation_type);
        extracted.service_name = nullIfEmpty(extracted.service_name);
        // Identity fields get the same treatment so a literal "Null" never
        // becomes a customer name on a measure lead.
        extracted.customer_name = nullIfEmpty(extracted.customer_name);
        extracted.email = nullIfEmpty(extracted.email);
        extracted.phone = nullIfEmpty(extracted.phone);
        extracted.address = nullIfEmpty(extracted.address);
        // Store the canonical enum value, never the LLM's free-text variant
        // ("3 Piece Bathroom" → "3PC Bathroom"): store and lead-type routing
        // allocations are matched on the canonical value.
        if (extracted.renovation_type) {
          extracted.renovation_type = canonicalRenovationType(extracted.renovation_type);
        }

        // Derive the canonical lead_type (top-level category) and, when not
        // already set, renovation_type (subcategory) from the Home Depot service
        // name. The LLM only confidently returns "Tub to Shower Conversion";
        // this keyword mapping covers the generic service names (Bathroom
        // Renovation Services, Tile Installation, …) so the Lead Intake "Lead
        // Type" column and lead-type routing are populated for every parsed lead.
        const derived = deriveLeadTypes(extracted.service_name);
        // Tub to Shower is its own Lead Type (separate from Bathroom, which is
        // paused at intake). When the service name clearly indicates a tub-to-
        // shower job, override the LLM's lead_type so the lead is never routed
        // back into the paused Bathroom bucket and held out of intake.
        if (derived.lead_type === 'Tub to Shower Conversion') {
          extracted.lead_type = 'Tub to Shower Conversion';
          if (derived.renovation_type) extracted.renovation_type = derived.renovation_type;
        } else {
          if (!extracted.lead_type && derived.lead_type) extracted.lead_type = derived.lead_type;
          if (!extracted.renovation_type && derived.renovation_type) extracted.renovation_type = derived.renovation_type;
        }

        // Pin the MEASURE number as the booking id whenever the email names one.
        // The order number that rides alongside it is kept separately so it can
        // be matched against, but it never becomes the lead's identity.
        const measureNo = measureNumberFromText(subject, plainBody);
        if (measureNo && String(extracted.booking_id || '').trim() !== measureNo) {
          if (!extracted.order_number && extracted.booking_id) {
            extracted.order_number = String(extracted.booking_id).trim();
          }
          extracted.booking_id = measureNo;
        }

        // Normalize contact + booking fields so the narrow dedupe matches the
        // HD API path, which stores email lowercased and booking_id trimmed.
        // Without this, a customer reply whose email comes back from the LLM
        // with different casing slips past the email-only safety net and spawns
        // a sparse duplicate lead.
        if (extracted.email) extracted.email = String(extracted.email).trim().toLowerCase();
        if (extracted.booking_id) extracted.booking_id = String(extracted.booking_id).trim();
        if (extracted.order_number) extracted.order_number = String(extracted.order_number).trim();
        if (extracted.store_number) extracted.store_number = String(extracted.store_number).trim();
        if (extracted.phone) extracted.phone = String(extracted.phone).trim();

        if (!extracted?.is_lead) {
          console.log(`Email "${subject}" does not appear to be a lead, skipping`);
          results.push({ messageId, skipped: true, reason: 'not_a_lead' });
          continue;
        }

        // No customer name means there is no lead to work: a measure/follow-up
        // thread with no customer detail is held out rather than saved as "Null".
        if (!extracted.customer_name) {
          console.log(`Email "${subject}" from ${fromEmail} carries no customer name — holding out of intake`);
          results.push({ messageId, skipped: true, reason: 'missing_customer_name' });
          continue;
        }

        // Lead Type intake gate (allow-list). Only Lead Types an admin has
        // explicitly enabled in Lead Type Intake Controls may enter intake.
        // Two hold-out conditions:
        //  1. No Lead Type could be derived at all (neither the LLM nor the
        //     service-name keyword map recognized this email) → skip.
        //  2. The derived Lead Type is not on the allow-list → skip.
        const lt = extracted.lead_type ? String(extracted.lead_type).trim() : '';
        if (!lt) {
          console.log(`No recognizable Lead Type — holding lead out of intake (email "${subject}")`);
          results.push({ messageId, skipped: true, reason: 'lead_type_unrecognized' });
          continue;
        }
        if (!(await isLeadTypeAllowed(base44, lt, extracted.store_number))) {
          console.log(`Lead Type "${lt}" is not enabled for store ${extracted.store_number || '(none)'} — holding lead out of intake (email "${subject}")`);
          results.push({ messageId, skipped: true, reason: 'lead_type_not_allowed', lead_type: lt, store_number: extracted.store_number || null });
          continue;
        }

        // De-duplicate narrowly so returning customers with a new job/store still flow through.
        // A Home Depot lead email carries a Booking ID — a DIFFERENT booking ID means
        // HD sent a genuinely new lead for the same customer (a new job), NOT a customer
        // reply. Such leads must NOT be swallowed by the email-based dedupe; they fall
        // through to the broader duplicate-client detection below and are created as a
        // linked child lead so they surface in Duplicate Client Review.
        // One lead per measure: a Home Depot measure email can show both the
        // measure/PO number and a separate order (sales order) number. Match on
        // EITHER, so the same measure never creates a second lead just because a
        // later email in the thread surfaced the other number.
        let existingLead: any = null;
        // Look each key up with a plain equality match and confirm the returned
        // record really carries that key. The previous single query used an $in
        // operator, which this function runtime does not apply — it answered with
        // the OLDEST lead in the database instead, so every new Home Depot lead
        // was skipped as a "duplicate" of that one record.
        const JUNK_KEYS = new Set(['', 'null', 'n/a', 'na', 'none', 'undefined']);
        const bookingKeys = Array.from(new Set(
          [extracted.booking_id, extracted.order_number]
            .filter(Boolean)
            .map((v: any) => String(v).trim())
            .filter((v: string) => !JUNK_KEYS.has(v.toLowerCase()))
        ));
        for (const key of bookingKeys) {
          // One record is enough: the read does the matching, and the check below
          // only confirms the returned record really carries this key.
          const byBooking = await base44.asServiceRole.entities.Lead.filter({ booking_id: key }, 'created_date', 1);
          const bookingHit = byBooking.find((l: any) => String(l.booking_id || '').trim() === key);
          if (bookingHit) { existingLead = bookingHit; break; }
        }
        // Email-based narrow dedupe only applies to emails WITHOUT a booking ID — i.e.
        // genuine customer replies/forwards, not new HD lead emails.
        // A generic inbox (info@homedepot.com, na@noname.com, 123@email.com) is
        // never used to match: it identifies no one, so it can only create
        // false duplicates. Those leads fall through to the duplicate-client
        // check, which still compares name, phone and address.
        const matchEmail = customerMatchEmail(extracted.email);
        if (!existingLead && !extracted.booking_id && matchEmail && extracted.store_number) {
          const byEmailStore = await base44.asServiceRole.entities.Lead.filter({ email: matchEmail, store_number: extracted.store_number });
          if (byEmailStore.length > 0) existingLead = byEmailStore[0];
        }
        if (!existingLead && !extracted.booking_id && matchEmail) {
          // Only skip when the same customer emailed very recently and we have no booking/store to disambiguate
          const byEmail = await base44.asServiceRole.entities.Lead.filter({ email: matchEmail }, '-created_date', 20);
          const cutoff = Date.now() - 1000 * 60 * 60 * 24 * 45;
          existingLead = byEmail.find((l: any) => l.created_date && new Date(l.created_date).getTime() > cutoff) || null;
        }
        // Even when the email maps to an existing lead (a customer reply), still
        // pull its attachments and link them to that lead profile — so PDFs and
        // photos incoming on replies are never lost.
        if (existingLead) {
          console.log(`Duplicate lead detected (email=${extracted.email}, booking=${extracted.booking_id}, store=${extracted.store_number}); linking attachments to existing lead ${existingLead.id}`);
          let linked = 0;
          try {
            const existingAtts = (existingLead.email_attachments as any[]) || [];
            const existingPhotos = (existingLead.project_photos as any[]) || [];
            // Identify a file by its name, not its URL: re-uploading the same
            // attachment always yields a new URL, so URL matching let the same
            // document pile up on the lead on every re-read of the email.
            const fileKey = (f: any) => String(f?.name || f?.url || '').trim().toLowerCase();
            const { uploadedPhotos: dupPhotos, uploadedAttachments: dupAttachments } =
              await fetchEmailAttachments(base44, accessToken, message, messageId, new Set(existingAtts.map(fileKey)));
            // Same reason as for new leads: the measure PO PDF was already
            // uploaded while its fields were read — never lose it.
            if (poLead?._po_attachment?.url && !existingAtts.some((f: any) => fileKey(f) === fileKey(poLead._po_attachment))) {
              dupAttachments.push(poLead._po_attachment);
            }
            if (dupAttachments.length > 0) {
              const seenAtts = new Set(existingAtts.map(fileKey));
              const seenPhotos = new Set(existingPhotos.map(fileKey));
              const keepOnce = (list: any[], seen: Set<string>) => list.filter((f) => {
                const k = fileKey(f);
                if (seen.has(k)) return false;
                seen.add(k);
                return true;
              });
              const mergedAtts = [...existingAtts, ...keepOnce(dupAttachments, seenAtts)];
              const mergedPhotos = [...existingPhotos, ...keepOnce(dupPhotos, seenPhotos)];
              await base44.asServiceRole.entities.Lead.update(existingLead.id, {
                email_attachments: mergedAtts,
                project_photos: mergedPhotos,
              });
              linked = dupAttachments.length;
              console.log(`Linked ${linked} attachment(s) (${dupPhotos.length} image/s) to existing lead ${existingLead.id}`);
            }
            results.push({ messageId, skipped: true, reason: 'duplicate_email_attachments_linked', existing_lead_id: existingLead.id, attachments_linked: linked });
          } catch (e) {
            console.log('Failed to link attachments to existing lead:', (e as Error).message);
            results.push({ messageId, skipped: true, reason: 'duplicate_email', existing_lead_id: existingLead.id });
          }
          continue;
        }

        // --- Duplicate CLIENT detection (broader than booking-id dedupe) ---
        // Catches DIFFERENT leads for the SAME client (same/similar address
        // incl. unit-number differences, same name + different phone/email, same
        // household with different contact details, same client from a
        // different store). When matched, the new lead is linked to the existing
        // client's lead family and KEPT with the original rep — no auto-reassign.
        let duplicateClient: any = null;
        let duplicateReason: string | null = null;
        let parentLeadId: string | null = null;
        try {
          const recentForDup = await base44.asServiceRole.entities.Lead.list('-created_date', 500);
          const cand = {
            customer_name: extracted.customer_name, email: extracted.email, phone: extracted.phone,
            address: extracted.address, city: extracted.city, postal_code: extracted.postal_code, region: extracted.region,
          };
          const m: any = findDuplicateClient(cand, recentForDup);
          if (m) {
            duplicateClient = m.lead;
            duplicateReason = m.reason;
            parentLeadId = m.lead.id;
            console.log(`Duplicate client detected (${duplicateReason}) → existing lead ${m.lead.id}`);
          }
        } catch (e) {
          console.log('Duplicate-client check failed:', (e as Error).message);
        }

        // Generate lead number
        let leadNumber = null;
        try {
          const genRes = await base44.asServiceRole.functions.invoke('generateLeadNumber', {});
          // invoke() answers with a response envelope — the number lives on .data.
          leadNumber = genRes?.data?.lead_number || genRes?.lead_number || null;
        } catch (e) {
          console.log('Could not generate lead number:', e.message);
        }

        // Detect high-value Repeat Customer: same customer (email) returning for a DIFFERENT project scope.
        let isRepeatCustomer = false;
        let previousRenovationType: string | null = null;
        if (!duplicateClient && matchEmail && extracted.renovation_type) {
          try {
            const priorLeads = await base44.asServiceRole.entities.Lead.filter({ email: matchEmail }, '-created_date', 20);
            const priorDifferent = priorLeads.find((l: any) =>
              l.renovation_type &&
              String(l.renovation_type).toLowerCase() !== String(extracted.renovation_type).toLowerCase()
            );
            if (priorDifferent) {
              isRepeatCustomer = true;
              previousRenovationType = priorDifferent.renovation_type;
              console.log(`Repeat customer detected: prior ${previousRenovationType}, now ${extracted.renovation_type}`);
            }
          } catch (e) {
            console.log('Repeat-customer check failed:', (e as Error).message);
          }
        }

        // Assign rep. Repeat-customer leads bypass the standard lead-automation routing and
        // are routed directly to the active Sales Manager with the lightest open-lead load.
        let assignedEmail: string | null = null;
        let assignedName: string | null = null;
        let matchedRule = 'none';
        if (duplicateClient) {
          // Duplicate client — link to the existing client family and KEEP the
          // original assigned rep (do not auto-assign a new rep).
          assignedEmail = duplicateClient.assigned_to_email || null;
          assignedName = duplicateClient.assigned_to_name || null;
          matchedRule = 'duplicate_client';
        } else if (isRepeatCustomer) {
          try {
            const salesManagers = await base44.asServiceRole.entities.User.filter({
              role: 'sales_manager',
              is_active: { $ne: false },
            });
            if (salesManagers.length > 0) {
              const recentLeads = await base44.asServiceRole.entities.Lead.list('-created_date', 200);
              const counts: Record<string, number> = {};
              salesManagers.forEach((u: any) => { counts[u.email] = 0; });
              recentLeads.forEach((l: any) => {
                if (l.assigned_to_email && counts[l.assigned_to_email] !== undefined) counts[l.assigned_to_email]++;
              });
              const min = salesManagers.reduce((p: any, c: any) => (counts[c.email] || 0) < (counts[p.email] || 0) ? c : p);
              assignedEmail = min.email;
              assignedName = min.full_name;
              matchedRule = 'repeat_customer_sales_manager';
              console.log(`Repeat-customer routed to Sales Manager ${assignedName} (${assignedEmail})`);
            } else {
              console.log('No active sales managers available for repeat-customer routing');
            }
          } catch (e) {
            console.log('Sales Manager routing failed:', (e as Error).message);
          }
        }

        let assignmentError: string | null = null;
        if (!assignedEmail) {
          try {
            const assignment = await autoAssignRep(base44, {
              lead_type: extracted.lead_type || null,
              renovation_type: extracted.renovation_type || null,
              project_type: extracted.service_name || null,
              store_number: extracted.store_number || null,
              store_name: null,
              region: extracted.region || null,
            });
            assignedEmail = assignment.rep_email || null;
            assignedName = assignment.rep_name || null;
            matchedRule = assignment.matched_rule;
            console.log(`Auto-assigned to ${assignedName} (${assignedEmail}) via rule=${matchedRule}`);
          } catch (e) {
            // Don't swallow silently — flag the lead so it surfaces in the
            // queue instead of sitting unassigned with no explanation.
            assignmentError = (e as Error).message || String(e);
            console.log('Auto-assignment failed:', assignmentError);
          }
        }

        // INSTALL leads from a parsed email always go to Tamara. This is applied
        // after the duplicate-client and repeat-customer checks so it overrides
        // "keep the original rep" and the sales-manager repeat routing, as well
        // as the general auto-assignment rules.
        if (String(extracted.lead_type || '').trim().toUpperCase() === 'INSTALL') {
          const INSTALL_ASSIGNEE_EMAIL = 'tamara@tricoastrenos.com';
          let installAssigneeName = 'Tamara';
          try {
            const installAssignees = await base44.asServiceRole.entities.User.filter({ email: INSTALL_ASSIGNEE_EMAIL });
            const tamara = installAssignees[0];
            if (tamara?.full_name) installAssigneeName = tamara.full_name;
          } catch (e) {
            console.log('INSTALL assignee lookup failed:', (e as Error).message);
          }
          assignedEmail = INSTALL_ASSIGNEE_EMAIL;
          assignedName = installAssigneeName;
          matchedRule = 'install_fixed_assignee';
          assignmentError = null;
          console.log(`INSTALL lead — routed to ${assignedName} (${assignedEmail})`);
        }

        // Fetch and upload any files attached to the email, then route them
        // into project_photos (images) and email_attachments (all files).
        const fetchedAttachments = await fetchEmailAttachments(base44, accessToken, message, messageId);
        // One record per file, even if a message carries the same attachment twice.
        const dedupeByName = (list: any[]) => {
          const seen = new Set<string>();
          return list.filter((f) => {
            const k = String(f?.name || f?.url || '').trim().toLowerCase();
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          });
        };
        const uploadedPhotos = dedupeByName(fetchedAttachments.uploadedPhotos);
        // The measure PO PDF is already uploaded while its fields are read; keep
        // it on the lead even when the follow-up Graph read returned nothing.
        const uploadedAttachments = dedupeByName([
          ...fetchedAttachments.uploadedAttachments,
          ...(poLead?._po_attachment?.url ? [poLead._po_attachment] : []),
        ]);

        // Create the lead
        const leadData = {
          lead_number: leadNumber,
          parent_lead_id: parentLeadId,
          customer_name: extracted.customer_name || fromName || 'Unknown',
          email: extracted.email || fromEmail || null,
          phone: extracted.phone || null,
          address: extracted.address || null,
          city: extracted.city || null,
          postal_code: extracted.postal_code || null,
          lead_type: extracted.lead_type || null,
          renovation_type: extracted.renovation_type || null,
          project_type: extracted.service_name || null,
          // Inherit the booking ID from the matched existing lead when the
          // incoming email didn't carry one, so linked child leads aren't
          // left blank — they reconcile to the same Home Depot booking as the
          // parent record they were linked to.
          booking_id: extracted.booking_id || duplicateClient?.booking_id || null,
          store_number: extracted.store_number || null,
          region: extracted.region || null,
          project_photo_urls: photoUrls,
          project_photos: uploadedPhotos,
          email_attachments: uploadedAttachments,
          lead_documents: docLinks.map((d) => ({ name: d.name, url: d.url, type: 'file' })),
          notes: [
            duplicateClient
              ? `🔁 DUPLICATE CLIENT — matched existing lead #${duplicateClient.lead_number || duplicateClient.id} (${duplicateClient.customer_name || 'unknown'}) by "${duplicateReason || 'client match'}". Linked to the existing client record and kept with the original assigned rep. Please verify the two records are linked in Tri Coast OS.`
              : '',
            isRepeatCustomer
              ? `🔥 HIGH-VALUE REPEAT CUSTOMER — previously completed ${previousRenovationType}, now requesting ${extracted.renovation_type}. Auto-routed to Sales Manager.`
              : '',
            assignmentError
              ? `⚠️ AUTO-ASSIGNMENT FAILED — routing engine threw an error ("${assignmentError}"). Lead created unassigned and needs manual assignment. Please assign a rep.`
              : '',
            extracted.notes || '',
            otherLinks.length ? `Links from email:\n${otherLinks.map((u) => '- ' + u).join('\n')}` : '',
          ].filter(Boolean).join('\n\n') || null,
          source: isRepeatCustomer ? 'Repeat Customer' : (extracted.source || 'Home Depot'),
          status: 'New',
          date_lead_captured: new Date().toISOString().split('T')[0],
          assigned_to_email: assignedEmail,
          assigned_to_name: assignedName,
          assigned_at: assignedEmail ? new Date().toISOString() : null,
        };

        const newLead = await base44.asServiceRole.entities.Lead.create(leadData);
        console.log(`Created lead ${newLead.id} for ${leadData.customer_name}`);

        // Record the first owner for accountability (no alert — this is intake, not a reassignment).
        if (assignedEmail) {
          try {
            await recordLeadAssignment(base44, {
              lead: newLead,
              newEmail: assignedEmail,
              newName: assignedName,
              actorEmail: 'system',
              actorName: 'Lead intake',
              actorRole: 'system',
              source: 'Auto intake',
              notify: false,
            });
          } catch (auditErr) {
            console.log('Assignment audit failed:', (auditErr as Error).message);
          }
        }

        // Send assignment / duplicate notification email to the assigned rep
        if (assignedEmail) {
          const assignmentSubject = duplicateClient
            ? `🔁 Duplicate Client Lead: ${leadData.customer_name}`
            : isRepeatCustomer
              ? `🔥 HIGH-VALUE REPEAT CUSTOMER Lead: ${leadData.customer_name}`
              : `New Lead Assigned: ${leadData.customer_name}`;
          const ccEmails = await getNotificationCCEmails(base44);
          const watchers = getLeadAssignmentWatchers(assignedEmail, {
            city: leadData.city,
            region: leadData.region,
            address: leadData.address,
            store_name: (leadData as any).store_name,
            store_number: (leadData as any).store_number,
            renovation_type: leadData.renovation_type,
            lead_type: (leadData as any).lead_type,
          });
          const repCc = Array.from(new Set([
            ...watchers,
            ...ccEmails.filter((e) => e.toLowerCase() !== (assignedEmail || '').toLowerCase() && !watchers.includes(e.toLowerCase())),
          ]));
          const duplicateNoticeHtml = duplicateClient
            ? `<p style="border-left: 4px solid #d97706; padding: 12px 16px; background: #fffbeb; color: #92400e; margin-bottom: 16px;"><strong>🔁 Duplicate client detected</strong><br />This new lead appears to be a duplicate of an existing client (<strong>${duplicateClient.customer_name || 'existing record'}</strong>, Lead #${duplicateClient.lead_number || (duplicateClient.id || '').slice(0, 8)}). Match reason: <strong>${duplicateReason || 'client match'}</strong>. The lead has been <strong>linked to the existing client record</strong> and <strong>kept with the original rep</strong> (${assignedName || assignedEmail}) — please verify the two records are linked in Tri Coast OS.</p>`
            : '';
          try {
            await sendBrandedEmail({
              to: assignedEmail,
              cc: repCc,
              subject: assignmentSubject,
              bodyHtml: `
<p>Hi ${assignedName || assignedEmail},</p>

${duplicateNoticeHtml}
${isRepeatCustomer ? `<p style="border-left: 4px solid #ea580c; padding: 12px 16px; background: #fff7ed; color: #9a3412; margin-bottom: 16px;"><strong>🔥 HIGH-VALUE REPEAT CUSTOMER</strong><br />This customer previously completed a <strong>${previousRenovationType}</strong> project with Tri Coast and is now requesting a <strong>${extracted.renovation_type || 'new'}</strong> renovation. Please give this lead priority personal attention.</p>` : ''}

<p>A new lead has been assigned to you from <strong>${leadData.source || 'Home Depot'}</strong>.</p>

<table style="border-collapse: collapse; width: 100%; max-width: 600px;">
  <tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold; width: 160px;">Customer Name</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${leadData.customer_name}</td></tr>
  ${leadData.booking_id ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Booking ID</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${leadData.booking_id}</td></tr>` : ''}
  ${leadData.email ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Email</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${leadData.email}</td></tr>` : ''}
  ${leadData.phone ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Phone</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${leadData.phone}</td></tr>` : ''}
  ${leadData.address ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Address</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${leadData.address}${leadData.city ? ', ' + leadData.city : ''}${leadData.postal_code ? ' ' + leadData.postal_code : ''}</td></tr>` : ''}
  ${leadData.region ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Region</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${leadData.region}</td></tr>` : ''}
  ${leadData.store_number ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Store</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">#${leadData.store_number}</td></tr>` : ''}
  ${leadData.project_type ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Service</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${leadData.project_type}</td></tr>` : ''}
  ${leadData.notes ? `<tr><td style="padding: 6px 12px; background: #f3f4f6; font-weight: bold;">Notes</td><td style="padding: 6px 12px; border-bottom: 1px solid #e5e7eb;">${leadData.notes}</td></tr>` : ''}
</table>

<p style="margin-top: 16px;">Please follow up with this customer as soon as possible.</p>
<p><a href="https://tricoast-os.base44.app/leads?leadId=${newLead.id}" style="display: inline-block; margin-top: 8px; padding: 10px 20px; background-color: #ea580c; color: white; text-decoration: none; border-radius: 6px; font-weight: bold;">View Lead in Tri Coast OS →</a></p>
<p>— Tri Coast OS</p>
              `.trim(),
            });
            console.log(`Assignment email sent to ${assignedEmail}`);
            try {
              await base44.asServiceRole.entities.Lead.update(newLead.id, {
                assignment_email_sent_at: new Date().toISOString(),
              });
            } catch (markErr) {
              console.log('Failed to mark assignment_email_sent_at:', markErr.message);
            }
            try {
              await base44.asServiceRole.entities.EmailLog.create({
                type: 'general',
                recipient_email: assignedEmail,
                recipients: assignedEmail,
                subject: assignmentSubject,
                customer_name: leadData.customer_name,
                sent_by_email: 'system',
                status: 'success',
                details: `lead_assignment_email|lead_id=${newLead.id}|rule=${matchedRule}`,
              });
            } catch (logErr) {
              console.log('Failed to log assignment email success:', logErr.message);
            }
          } catch (e) {
            console.log('Failed to send assignment email:', e.message);
            try {
              await base44.asServiceRole.entities.EmailLog.create({
                type: 'general',
                recipient_email: assignedEmail,
                recipients: assignedEmail,
                subject: assignmentSubject,
                customer_name: leadData.customer_name,
                sent_by_email: 'system',
                status: 'failed',
                error_details: (e && e.message) ? e.message : String(e),
                details: `lead_assignment_email|lead_id=${newLead.id}|rule=${matchedRule}`,
              });
            } catch (logErr) {
              console.log('Failed to log assignment email failure:', logErr.message);
            }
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