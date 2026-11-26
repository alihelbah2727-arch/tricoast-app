import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { buildReplyTo } from '../../shared/replyToAddress.ts';
import { buildSenderCc, getPurchasingRoleCCEmails } from '../../shared/ccHelpers.ts';
import { getUserSignatureHtml } from '../../shared/userSignature.ts';
import { normalizeEmailList, normalizeEmail } from '../../shared/normalizeEmail.ts';
import { resolveDeferredSender, applyPostSendMarks } from '../../shared/postSendMarks.ts';
import { queueDeferredSend } from '../../shared/queuedSender.ts';
import { htmlToPdfBase64 } from '../../shared/pdfEmail.ts';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
const DOCRAPTOR_API_KEY = Deno.env.get('DOCRAPTOR_API_KEY');

// Brand identity for the email wrapper, mirroring src/lib/poBrands.js. The PO
// attachment itself is branded client-side; this keeps the covering email
// header in the same brand the purchasing user picked for the send.
const EMAIL_BRANDS: Record<string, { name: string; accent: string; logo: string; tagline: string }> = {
  TriCoast: {
    name: 'Tri Coast Renovations',
    accent: '#F26522',
    logo: 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png',
    tagline: "The Home Depot's Trusted National Renovator",
  },
  Cerastone: {
    name: 'Cera Stone',
    accent: '#8A6D3B',
    logo: 'https://media.base44.com/images/public/69ebcaa8425be0da00726f40/a90bb64ed_image.png',
    tagline: '',
  },
};

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const request = await req.json();
    const { to, subject, body, po_html, po_filename, reply_to, from_name, quote_id, quote_number, customer_name } = request;
    const brand = EMAIL_BRANDS[request.brand] || EMAIL_BRANDS.TriCoast;

    // Undo Send: the PO waits out the window and is sent by the queue's replay of
    // this same request, so an undo stops the email and the "PO sent" stamps together.
    const deferred = await resolveDeferredSender(base44, request, 'sendPOEmail');
    let user = await base44.auth.me().catch(() => null);
    if (deferred) user = { email: deferred.email, full_name: deferred.name, role: 'system' };
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    if (!to || !subject || !body) {
      return Response.json({ error: 'Missing required fields: to, subject, body' }, { status: 400 });
    }

    const recipients = normalizeEmailList(to);
    if (recipients.length === 0) {
      return Response.json({ error: 'No valid recipients' }, { status: 400 });
    }

    if (!deferred) {
      const queued = await queueDeferredSend(base44, {
        functionName: 'sendPOEmail',
        kind: 'purchase_order',
        logType: 'purchase_order',
        body: request,
        user,
        toEmails: recipients.join(', '),
        subject,
        bodyText: body || '',
        replyTo: reply_to || buildReplyTo('po', quote_id || '', user.email) || user.email,
        fromName: from_name || user.full_name || brand.name,
        quoteId: quote_id || '',
        quoteNumber: quote_number || '',
        customerName: customer_name || '',
        logDetails: `Purchase order${quote_number ? ` ${quote_number}` : ''} — waiting out its Undo Send window`,
      });
      return Response.json(queued.body, { status: queued.status });
    }

    // Auto-CC every purchasing (po_orderer) role user on POs sent to vendors.
    const purchasingEmails = await getPurchasingRoleCCEmails(deferred ? base44.asServiceRole : base44);
    const recipientSet = new Set(recipients);
    const purchasingCc = purchasingEmails.filter((e) => !recipientSet.has(normalizeEmail(e)));

    // A Tile Install purchase order also copies Tamara so tile purchasing stays
    // visible. The request carries the job's quote id or number; anything that is
    // not a Tile Install job (or a standalone PO with no quote) adds nobody.
    const tilePoCc: string[] = [];
    if (quote_id || quote_number) {
      const db = deferred ? base44.asServiceRole : base44;
      try {
        const quote = quote_id
          ? await db.entities.Quote.get(quote_id)
          : (await db.entities.Quote.filter({ quote_number }, '-created_date', 1))[0];
        if (quote?.renovation_type === 'Tile Install') tilePoCc.push('tamara@tricoastrenos.com');
      } catch {
        /* no matching quote — send the PO without the extra copy */
      }
    }

    const signatureHtml = await getUserSignatureHtml(deferred ? base44.asServiceRole : base44, user.email, body);
    const emailHtml = `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"/></head>
<body style="font-family:Arial,sans-serif;font-size:14px;color:#333;max-width:680px;margin:0 auto;padding:24px;">
  <div style="margin-bottom:20px;padding-bottom:16px;border-bottom:3px solid ${brand.accent};">
    <img src="${brand.logo}" alt="${brand.name}" style="max-width:160px;height:auto;display:block;"/>
    ${brand.tagline ? `<div style="font-size:11px;color:${brand.accent};font-weight:700;margin-top:4px;">${brand.tagline}</div>` : ''}
  </div>
  <div>${body}</div>
  ${signatureHtml || `<hr style="border:none;border-top:1px solid #eee;margin:32px 0;"/>
  <p style="font-size:12px;color:#999;">${brand.name} &bull; 1-888-510-RENO (7366)</p>`}
</body>
</html>`;

    const payload: Record<string, unknown> = {
      from: `${from_name || user.full_name || brand.name} <noreply@tricoast-os.com>`,
      to: recipients,
      cc: buildSenderCc(user.email, recipients, [...purchasingCc, ...tilePoCc]),
      reply_to: buildReplyTo('po', quote_id || '', user.email) || reply_to || user.email,
      subject,
      html: emailHtml,
    };

    // Generate PDF via DocRaptor and attach it. The shared helper encodes the
    // PDF in small chunks — encoding the whole file in one call overflowed on
    // larger POs and took the entire send down with it. A single temporary
    // failure from DocRaptor is retried once rather than losing the send.
    if (po_html && DOCRAPTOR_API_KEY) {
      const renderPdf = () => htmlToPdfBase64(po_html);
      let pdfBase64 = '';
      try {
        pdfBase64 = await renderPdf();
      } catch (firstError) {
        console.error('DocRaptor first attempt failed:', (firstError as Error).message);
        await new Promise((r) => setTimeout(r, 1500));
        pdfBase64 = await renderPdf();
      }

      payload.attachments = [
        {
          filename: po_filename ? po_filename.replace('.html', '.pdf') : `PO-${quote_number || 'order'}.pdf`,
          content: pdfBase64,
          content_type: 'application/pdf',
        },
      ];
    }

    const postEmail = () => fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    let res = await postEmail();
    // A 5xx from Resend means it did not take the message, so one retry is safe.
    // A dropped connection is never retried — that could send the same PO twice.
    if (res.status >= 500) {
      console.error('Resend unavailable, retrying once:', res.status);
      await new Promise((r) => setTimeout(r, 1500));
      res = await postEmail();
    }

    if (!res.ok) {
      const err = await res.text();
      console.error('Resend error sending PO email:', err);
      throw new Error(`Resend error: ${err}`);
    }

    // The email is out — only now may the job's lines and order be stamped as sent.
    // The queue replays this same request once the undo window has closed and reads
    // the response below as proof: it must carry the provider's message id, or the
    // hand-over is recorded as an unfinished send.
    const sent = await res.json().catch(() => ({}));
    const marked = await applyPostSendMarks(base44.asServiceRole, request.post_send);
    return Response.json({
      success: true,
      resend_email_id: sent?.id || '',
      marked_materials: marked.materials,
      marked_orders: marked.orders,
    });
  } catch (error) {
    console.error('sendPOEmail error:', error.message);
    return Response.json({ error: error.message }, { status: 500 });
  }
});