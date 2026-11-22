import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { secrets } from 'base44:runtime';
import { getUserSignatureHtml } from '../../shared/userSignature.ts';

const DOCRAPTOR_API_KEY = () => secrets.get('DOCRAPTOR_API_KEY');

async function graphRequest(accessToken: string, path: string, options: RequestInit = {}) {
  const res = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
    ...options,
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Graph API error ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

// Render the PO document to PDF via DocRaptor and return base64-encoded bytes.
async function renderPoPdfBase64(poHtml: string): Promise<string> {
  const key = DOCRAPTOR_API_KEY();
  if (!key) throw new Error('DOCRAPTOR_API_KEY is not set');
  const docRes = await fetch('https://docraptor.com/docs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      user_credentials: key,
      doc: {
        document_content: poHtml,
        type: 'pdf',
        test: false,
        prince_options: { media: 'print' },
      },
    }),
  });
  if (!docRes.ok) {
    const err = await docRes.text();
    throw new Error(`DocRaptor error: ${err}`);
  }
  const pdfBuffer = await docRes.arrayBuffer();
  const bytes = new Uint8Array(pdfBuffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export default async function(req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const {
      to, cc, subject, body, po_html, po_filename, quote_id, quote_number, customer_name,
    } = await req.json();

    if (!to || !subject || !body) {
      return Response.json({ error: 'Missing required fields: to, subject, body' }, { status: 400 });
    }
    const toArray = Array.isArray(to) ? to.filter(Boolean) : [to].filter(Boolean);
    if (toArray.length === 0) {
      return Response.json({ error: 'No valid recipients' }, { status: 400 });
    }

    const signatureHtml = await getUserSignatureHtml(base44, user.email, body);
    const emailHtml = `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"/></head>
<body style="font-family:Arial,sans-serif;font-size:14px;color:#333;max-width:680px;margin:0 auto;padding:24px;">
  <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png" alt="Tri Coast Renovations" style="max-width:160px;height:auto;display:block;margin-bottom:8px;"/>
  <div style="font-size:11px;color:#F26522;font-weight:700;margin-bottom:16px;padding-bottom:12px;border-bottom:3px solid #F26522;">The Home Depot's Trusted National Renovator</div>
  <div>${body}</div>
  ${signatureHtml || `<hr style="border:none;border-top:1px solid #eee;margin:32px 0;"/>
  <p style="font-size:12px;color:#999;">Tri Coast Renovations &bull; 1-888-510-RENO (7366)</p>`}
</body>
</html>`;

    // Resolve the authorization token for the app-user Outlook connector — the draft
    // lands in the calling user's own mailbox so they can review/send from Outlook.
    const { accessToken } = await base44.asServiceRole.connectors.getCurrentAppUserConnection('69fe47d47271a0db3c7ddfda');
    if (!accessToken) {
      return Response.json({ error: 'Outlook not connected. Connect your Outlook account in your Profile settings.' }, { status: 500 });
    }

    // 1) Create the draft message
    const draftPayload: Record<string, unknown> = {
      subject,
      body: { contentType: 'HTML', content: emailHtml },
      toRecipients: toArray.map((addr: string) => ({ emailAddress: { address: addr } })),
    };
    const ccArr = (Array.isArray(cc) ? cc : cc ? [cc] : []).filter((e: string) => e && e.trim());
    if (ccArr.length > 0) {
      draftPayload.ccRecipients = ccArr.map((addr: string) => ({ emailAddress: { address: addr } }));
    }

    const draft = await graphRequest(accessToken, '/me/messages', {
      method: 'POST',
      body: JSON.stringify(draftPayload),
    });
    const draftId = draft?.id;
    if (!draftId) throw new Error('Graph did not return a draft id');

    // 2) Attach the DocRaptor-rendered PO PDF
    if (po_html) {
      const pdfBase64 = await renderPoPdfBase64(po_html);
      const attachmentName = (po_filename || `PO-${quote_number || 'order'}`).replace(/\.html?$/i, '') + '.pdf';
      await graphRequest(accessToken, `/me/messages/${draftId}/attachments`, {
        method: 'POST',
        body: JSON.stringify({
          '@odata.type': '#microsoft.graph.fileAttachment',
          name: attachmentName,
          contentType: 'application/pdf',
          contentBytes: pdfBase64,
        }),
      });
    }

    return Response.json({
      success: true,
      message_id: draftId,
      web_link: draft?.webLink || 'https://outlook.office.com/mail/',
    });
  } catch (error) {
    console.error('createOutlookDraftWithPO error:', (error as Error).message);
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}