import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { buildReplyTo } from '../../shared/replyToAddress.ts';
import { buildSenderCc, getPurchasingRoleCCEmails } from '../../shared/ccHelpers.ts';
import { getUserSignatureHtml } from '../../shared/userSignature.ts';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
const DOCRAPTOR_API_KEY = Deno.env.get('DOCRAPTOR_API_KEY');

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { to, subject, body, po_html, po_filename, reply_to, from_name, quote_id, quote_number, customer_name, attachments } = await req.json();

    if (!to || !subject || !body) {
      return Response.json({ error: 'Missing required fields: to, subject, body' }, { status: 400 });
    }

    const recipients = Array.isArray(to) ? to.filter(Boolean) : [to].filter(Boolean);
    if (recipients.length === 0) {
      return Response.json({ error: 'No valid recipients' }, { status: 400 });
    }

    // Auto-CC every purchasing (po_orderer) role user on POs sent to vendors.
    const purchasingEmails = await getPurchasingRoleCCEmails(base44);
    const recipientSet = new Set(recipients.map((r: string) => r.toLowerCase()));
    const purchasingCc = purchasingEmails.filter((e) => !recipientSet.has(e.toLowerCase()));

    const signatureHtml = await getUserSignatureHtml(base44, user.email, body);
    const emailHtml = `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"/></head>
<body style="font-family:Arial,sans-serif;font-size:14px;color:#333;max-width:680px;margin:0 auto;padding:24px;">
  <div style="margin-bottom:20px;padding-bottom:16px;border-bottom:3px solid #F26522;">
    <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png" alt="Tri Coast Renovations" style="max-width:160px;height:auto;display:block;"/>
    <div style="font-size:11px;color:#F26522;font-weight:700;margin-top:4px;">The Home Depot's Trusted National Renovator</div>
  </div>
  <div>${body}</div>
  ${signatureHtml || `<hr style="border:none;border-top:1px solid #eee;margin:32px 0;"/>
  <p style="font-size:12px;color:#999;">Tri Coast Renovations &bull; 1-888-510-RENO (7366)</p>`}
</body>
</html>`;

    const payload: Record<string, unknown> = {
      from: `${from_name || user.full_name || 'Tri Coast Renovations'} <noreply@tricoast-os.com>`,
      to: recipients,
      cc: buildSenderCc(user.email, recipients, purchasingCc),
      reply_to: buildReplyTo('po', quote_id || '', user.email) || reply_to || user.email,
      subject,
      html: emailHtml,
    };

    // Generate PDF via DocRaptor and attach it
    if (po_html && DOCRAPTOR_API_KEY) {
      const docRes = await fetch('https://docraptor.com/docs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_credentials: DOCRAPTOR_API_KEY,
          doc: {
            document_content: po_html,
            type: 'pdf',
            test: false,
            prince_options: { media: 'print' },
          },
        }),
      });

      if (!docRes.ok) {
        const err = await docRes.text();
        console.error('DocRaptor error:', err);
        throw new Error(`DocRaptor error: ${err}`);
      }

      const pdfBuffer = await docRes.arrayBuffer();
      const pdfBase64 = btoa(String.fromCharCode(...new Uint8Array(pdfBuffer)));

      payload.attachments = [
        {
          filename: po_filename ? po_filename.replace('.html', '.pdf') : `PO-${quote_number || 'order'}.pdf`,
          content: pdfBase64,
          content_type: 'application/pdf',
        },
      ];
    }

    // Attach user-uploaded files alongside the PO PDF
    if (Array.isArray(attachments) && attachments.length > 0) {
      if (!Array.isArray(payload.attachments)) payload.attachments = [];
      for (const att of attachments) {
        if (!att?.file_url) continue;
        try {
          const fileRes = await fetch(att.file_url);
          if (!fileRes.ok) continue;
          const buf = new Uint8Array(await fileRes.arrayBuffer());
          let content = '';
          const chunkSize = 0x8000;
          for (let i = 0; i < buf.length; i += chunkSize) {
            content += String.fromCharCode.apply(null, Array.from(buf.subarray(i, Math.min(i + chunkSize, buf.length))));
          }
          const base64 = btoa(content);
          let contentType = att.content_type;
          if (!contentType) {
            const ext = (att.filename || '').split('.').pop()?.toLowerCase() || '';
            const lookup: Record<string, string> = {
              pdf: 'application/pdf',
              jpg: 'image/jpeg', jpeg: 'image/jpeg',
              png: 'image/png', gif: 'image/gif',
              txt: 'text/plain', csv: 'text/csv',
              xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              xls: 'application/vnd.ms-excel',
              docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              doc: 'application/msword',
              zip: 'application/zip',
            };
            contentType = lookup[ext] || 'application/octet-stream';
          }
          payload.attachments.push({
            filename: att.filename || 'attachment',
            content: base64,
            content_type: contentType,
          });
        } catch (e) {
          console.warn('Attachment fetch failed:', att.filename, e);
        }
      }
    }

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const err = await res.text();
      console.error('Resend error sending PO email:', err);
      throw new Error(`Resend error: ${err}`);
    }

    return Response.json({ success: true });
  } catch (error) {
    console.error('sendPOEmail error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});