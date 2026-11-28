import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { buildReplyTo } from '../../shared/replyToAddress.ts';
import { escapeHtml, toBase64, htmlToPdfBase64 } from '../../shared/pdfEmail.ts';
import { buildSenderCc } from '../../shared/ccHelpers.ts';
import { getUserSignatureHtml } from '../../shared/userSignature.ts';
import { normalizeEmail } from '../../shared/normalizeEmail.ts';
import { resolveDeferredSender, applyPostSendMarks } from '../../shared/postSendMarks.ts';
import { queueDeferredSend } from '../../shared/queuedSender.ts';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const request = await req.json();
    const { quoteId, trade, toEmail, attachQuotePdf = false, photoAttachments = [], versionLabel, message = '', ccEmails = '' } = request;

    // Undo Send: the scope waits out the window and is sent by the queue's replay of
    // this same request, so an undo stops the email and the per-trade "scope sent"
    // stamp together — nothing below runs until the window has closed.
    const deferred = await resolveDeferredSender(base44, request, 'sendScopePDF');
    let user = await base44.auth.me().catch(() => null);
    if (deferred) user = { email: deferred.email, full_name: deferred.name, role: 'system' };
    if (!user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }
    // The replay runs with no session, so its entity reads go through the service role.
    const db = deferred ? base44.asServiceRole : base44;

    // A queued send keeps the scope document in private storage instead of in the
    // queue record — the full scope HTML for a big job is far larger than an entity
    // field allows. Read it back here so the replay builds the identical PDF.
    let scopeRestoreError = '';
    if (!request.htmlContent && request.scope_html_uri) {
      try {
        const { signed_url } = await base44.asServiceRole.integrations.Core.CreateFileSignedUrl({
          file_uri: request.scope_html_uri,
          expires_in: 300,
        });
        const contentRes = await fetch(signed_url);
        const restored = contentRes.ok ? await contentRes.text() : '';
        if (restored) request.htmlContent = restored;
        else scopeRestoreError = `stored scope file came back empty (HTTP ${contentRes.status})`;
      } catch (error) {
        scopeRestoreError = error?.message || String(error);
        console.error('Scope content could not be restored:', scopeRestoreError);
      }
    }

    // Read AFTER the restore: the queued replay carries no scope HTML of its own, so
    // this is the only place the document becomes available to the send below.
    const htmlContent = request.htmlContent;

    if (!quoteId || !trade || !toEmail || !htmlContent) {
      // Name what is actually missing — a bare "Missing required fields" left the
      // sender with no idea whether the job, recipient or generated scope failed.
      const missing = [];
      if (!quoteId) missing.push('job');
      if (!trade) missing.push('trade');
      if (!toEmail) missing.push('recipient email');
      if (!htmlContent) {
        missing.push(scopeRestoreError
          ? `scope content (the saved scope document could not be read back: ${scopeRestoreError})`
          : 'scope content (nothing was selected to send)');
      }
      return Response.json({ error: `Missing ${missing.join(', ')}` }, { status: 400 });
    }

    // Parse the "to" field: the scheduling UI and manual email input can pass
    // multiple comma- or semicolon-separated addresses in a single string.
    // Resend's `to` field expects an array of valid addresses — passing the
    // raw comma-separated string as a single array entry causes a 422
    // "Invalid `to` field" validation error.
    const toList = String(toEmail || '')
      .split(/[,;]/)
      .map(e => e.trim())
      .filter(e => e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
      .map(e => normalizeEmail(e));

    // A rejected send must leave a trace: the caller only sees a short reason, so
    // the raw attempt is recorded here rather than vanishing with the response.
    const logRejectedAttempt = async (reason, extra = {}) => {
      try {
        await base44.asServiceRole.entities.EmailLog.create({
          type: 'scope',
          status: 'failed',
          quote_id: quoteId || '',
          recipient_email: String(toEmail || ''),
          recipients: String(toEmail || ''),
          subject: `${trade || ''} scope`,
          sent_by_email: user.email,
          error_details: reason,
          details: JSON.stringify({ trade, versionLabel, ccEmails, ...extra }),
        });
      } catch (logError) {
        console.error('Scope attempt log failed:', logError?.message || logError);
      }
    };

    if (toList.length === 0) {
      await logRejectedAttempt(`No valid recipient email address (got: ${String(toEmail || '')})`);
      return Response.json({ error: 'No valid recipient email address' }, { status: 400 });
    }

    // Parse optional user-supplied CC list (comma- or semicolon-separated),
    // trimmed and filtered for valid addresses. Merged with the sender CC by
    // buildSenderCc below, de-duped against the "to" recipients.
    const ccList = String(ccEmails || '')
      .split(/[,;]/)
      .map(e => e.trim())
      .filter(e => e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));

    // Stamp the actual send date on the scope document (relabels "Issued:" → "Sent:")
    const sentDateStr = new Date().toLocaleDateString('en-CA', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
    const sentHtmlContent = htmlContent.replace(/<div class="meta-value">Issued:\s*[^<]*<\/div>/,
      `<div class="meta-value">Sent: ${sentDateStr}</div>`);

    const quotes = await db.entities.Quote.filter({ id: quoteId });
    const quote = quotes[0];
    const fullAddress = [quote?.customer_address, quote?.customer_city, quote?.customer_postal_code]
      .map((v) => (v || '').toString().trim())
      .filter(Boolean)
      .join(', ');
    if (!quote) {
      await logRejectedAttempt(`Quote ${quoteId} could not be read for this user`);
      return Response.json({ error: 'Quote not found' }, { status: 404 });
    }

    const signatureHtml = await getUserSignatureHtml(db, user.email, message);
    const tradeTitle = trade === 'Plumbing' ? 'Plumbing Scope'
      : trade === 'Electrical' ? 'Electrical Scope'
      : trade === 'HVAC' ? 'HVAC Scope'
      : trade === 'Hidden Items' ? 'Hidden Line Items Scope'
      : 'Labour Scope of Work';

    // Use the customer's last name in the subject so contractors can quickly
    // identify the job among their emails.
    const customerLastName = (quote.customer_name || '').trim().split(/\s+/).pop() || '';
    const subjectLine = customerLastName
      ? `${tradeTitle} – ${quote.quote_number || quoteId} – ${customerLastName}`
      : `${tradeTitle} – ${quote.quote_number || quoteId}`;

    if (!deferred) {
      // The scope HTML is often too large for the queued record's replay payload,
      // so it is uploaded once and the replay rebuilds the PDF from that file.
      const scopeFile = new File([htmlContent], `scope-${trade}-${quote.quote_number || quoteId}.html`, { type: 'text/html' });
      const { file_uri } = await base44.asServiceRole.integrations.Core.UploadPrivateFile({ file: scopeFile });
      const queueBody = { ...request, scope_html_uri: file_uri };
      delete queueBody.htmlContent;

      const queued = await queueDeferredSend(base44, {
        functionName: 'sendScopePDF',
        kind: 'scope',
        logType: 'scope',
        body: queueBody,
        user,
        toEmails: toList.join(', '),
        ccEmails: (buildSenderCc(user.email, toList, ccList) || []).join(', '),
        subject: subjectLine,
        bodyText: message || '',
        replyTo: buildReplyTo('quote', quoteId, user.email) || user.email,
        fromName: user.full_name ? user.full_name.replace(/[._]/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim() : 'Tri Coast Renovations',
        quoteId,
        quoteNumber: quote.quote_number || '',
        customerName: quote.customer_name || '',
        logDetails: JSON.stringify({ trade, versionLabel, scope_uri: file_uri }),
      });
      return Response.json(queued.body, { status: queued.status });
    }

    // Build attachments list for Resend
    const attachments = [];

    // Main scope PDF attachment via DocRaptor
    const scopePdfBase64 = await htmlToPdfBase64(sentHtmlContent);
    attachments.push({
      filename: `scope-${trade}-${quote.quote_number || quoteId}.pdf`,
      content: scopePdfBase64,
    });

    // Resend refuses a send whose message, attachments included, exceeds 40 MB, and
    // it measures every attached file AFTER base64-encoding it — about a third larger
    // than the file on disk. So each attachment, both PDFs included, is counted at its
    // encoded size against one budget that keeps a margin under that ceiling; anything
    // that does not fit is linked in the email body instead of being dropped.
    const MAX_ENCODED_BYTES = 30 * 1024 * 1024;
    const encodedBytes = (rawBytes: number) => Math.ceil(Math.max(0, rawBytes) / 3) * 4;
    // Reads a file's real size. A CDN link often reports no size on a HEAD request and
    // some redirect, so a one-byte range request (whose Content-Range carries the
    // total) is tried next, then the file itself. A file whose size still cannot be
    // read is linked rather than attached — guessing a small size is what let a send
    // reach the provider over its limit and lose the whole scope.
    const readFileBytes = async (url: string): Promise<number> => {
      try {
        const head = await fetch(url, { method: 'HEAD' });
        const size = Number(head.headers.get('content-length') || 0);
        if (size > 0) return size;
      } catch (_) { /* fall through to the range probe */ }
      try {
        const ranged = await fetch(url, { headers: { Range: 'bytes=0-0' } });
        const total = /\/(\d+)\s*$/.exec(ranged.headers.get('content-range') || '');
        const size = total ? Number(total[1]) : Number(ranged.headers.get('content-length') || 0);
        if (size > 0) return size;
      } catch (_) { /* fall through to downloading the file */ }
      try {
        const full = await fetch(url);
        if (!full.ok) return 0;
        return (await full.arrayBuffer()).byteLength;
      } catch (_) {
        return 0;
      }
    };
    const linkedPhotos: Array<{ name?: string; url: string }> = [];
    let attachedBytes = String(scopePdfBase64).length;

    // Optional quote PDF attachment
    if (attachQuotePdf) {
      const allServices = await db.entities.ServiceLineItem.filter({ quote_id: quoteId });
      const allMaterials = await db.entities.MaterialLineItem.filter({ quote_id: quoteId });
      const validServices = allServices.filter(s => s.service_type && s.line_item_name && !s.is_optional && !s.is_hidden_from_subcontractor);
      const formattedDate = quote.quote_date
        ? new Date(quote.quote_date).toLocaleDateString('en-CA', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase()
        : '';

      const groupedServices = {};
      validServices.forEach(s => {
        const key = s.service_type || s.category;
        if (!groupedServices[key]) groupedServices[key] = [];
        groupedServices[key].push(s);
      });

      const CONSTRUCTION_ORDER = ['Labour', 'Plumbing', 'Electrical', 'HVAC', 'Custom'];
      const scopeGroupsHtml = [...new Set([...CONSTRUCTION_ORDER, ...Object.keys(groupedServices)])]
        .filter(key => groupedServices[key])
        .map(key => {
          const items = groupedServices[key];
          const bullets = items.map(s => {
            const d = s.description || s.labour_description || s.plumbing_description || s.electrical_description || s.hvac_description || '';
            const desc = d ? ` – <span style="color:#555;font-weight:400">${escapeHtml(d)}</span>` : '';
            const qty = s.quantity > 1 ? ` (×${s.quantity})` : '';
            return `<li><strong>${escapeHtml(s.line_item_name)}${qty}</strong>${desc}</li>`;
          }).join('');
          return `<div class="scope-group"><div class="scope-heading">${escapeHtml(key)}</div><ul class="scope-list">${bullets}</ul></div>`;
        }).join('');

      const validMaterials = allMaterials.filter(m => m.material && (m.unit_price > 0 || m.material_allowance > 0));
      const materialsHtml = validMaterials.length > 0 ? `
        <div class="section-title">Material Allowances</div>
        <table style="width:100%;border-collapse:collapse;margin-bottom:16px;">
          <thead><tr>
            <th style="background:#1B2A4A;color:white;text-align:left;padding:7px 10px;font-size:10px;">Material</th>
            <th style="background:#1B2A4A;color:white;text-align:left;padding:7px 10px;font-size:10px;">Description</th>
            <th style="background:#1B2A4A;color:white;text-align:right;padding:7px 10px;font-size:10px;">Price / Allowance</th>
          </tr></thead>
          <tbody>${validMaterials.map((m, i) => `
            <tr style="background:${i % 2 === 0 ? 'white' : '#f8f9fa'}">
              <td style="padding:7px 10px;border-bottom:1px solid #eee;">${escapeHtml(m.material)}</td>
              <td style="padding:7px 10px;border-bottom:1px solid #eee;color:#666;font-size:11px;">${escapeHtml(m.description || '')}</td>
              <td style="padding:7px 10px;border-bottom:1px solid #eee;text-align:right;">${m.unit_price > 0 ? `$${Number(m.unit_price).toFixed(2)}` : `$${Number(m.material_allowance).toFixed(2)}`}</td>
            </tr>`).join('')}</tbody>
        </table>` : '';

      const quotePdfHtml = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Quote – ${escapeHtml(quote.quote_number || '')}</title>
<style>* { margin:0;padding:0;box-sizing:border-box; } body { font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#1a1a1a;padding:36px 44px; }
.header { display:flex;align-items:flex-start;justify-content:space-between;border-bottom:3px solid #F47920;padding-bottom:14px;margin-bottom:18px; }
.brand { font-size:20px;font-weight:900;color:#1B2A4A; } .brand span { color:#F47920; }
.meta-grid { display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px; }
.meta-box { background:#f6f7f8;border:1px solid #e5e7eb;border-radius:6px;padding:12px 14px; }
.scope-group { margin-bottom:16px; }
.scope-heading { display:inline-block;background:#1B2A4A;color:white;font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:1px;padding:3px 10px;border-radius:20px;margin-bottom:8px; }
.scope-list { list-style:none;padding:0; } .scope-list li { padding:8px 12px 8px 14px;font-size:11px;line-height:1.5;border:1px solid #eef0f3;margin-bottom:4px;border-radius:6px; }
.section-title { font-size:12px;font-weight:700;color:#1B2A4A;margin-bottom:8px;margin-top:16px; }
.footer { margin-top:32px;padding-top:12px;border-top:1px solid #e5e7eb;text-align:center;font-size:10px;color:#999; }
</style></head><body>
<div class="header"><div><div class="brand"><span>TriCoast</span> Renovations</div></div></div>
<div class="meta-grid">
  <div class="meta-box"><p style="font-weight:700">${escapeHtml(quote.customer_name || '')}</p>${fullAddress ? `<p>${escapeHtml(fullAddress)}</p>` : ''}</div>
  <div class="meta-box"><p style="font-weight:700">${escapeHtml(quote.sales_rep_name || '')}</p><p>Quote: ${escapeHtml(quote.quote_number || '')}</p><p>${escapeHtml(formattedDate)}</p></div>
</div>
${scopeGroupsHtml}${materialsHtml}
<div class="footer">Prices valid for 30 days • Tri Coast Renovations</div>
</body></html>`;

      const quotePdfBase64 = await htmlToPdfBase64(quotePdfHtml);
      attachments.push({
        filename: `quote-${quote.quote_number || quoteId}.pdf`,
        content: quotePdfBase64,
      });
      attachedBytes += String(quotePdfBase64).length;
    }

    // Optional photo/drawing attachments — use Resend's URL `path` so the file is
    // fetched directly by Resend instead of being re-encoded here. Each one is
    // counted against what is left of the budget, and the ones that do not fit are
    // linked in the email body rather than dropped.
    for (const photo of photoAttachments) {
      if (!photo.url) continue;
      const size = encodedBytes(await readFileBytes(photo.url));
      if (!size || attachedBytes + size > MAX_ENCODED_BYTES) {
        linkedPhotos.push(photo);
        continue;
      }
      attachments.push({
        filename: photo.name || 'attachment',
        path: photo.url,
      });
      attachedBytes += size;
    }

    // Send via Resend
    const emailBody = `
      <div style="font-family:Arial,sans-serif;font-size:14px;color:#333;max-width:600px;margin:0 auto;padding:24px;">
        <div style="margin-bottom:20px;padding-bottom:16px;border-bottom:3px solid #F26522;">
          <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png" alt="Tri Coast Renovations" style="max-width:160px;height:auto;display:block;"/>
        </div>
        <p>Please find the <strong>${tradeTitle}</strong> for quote <strong>${escapeHtml(quote.quote_number || quoteId)}</strong> attached.</p>
        <p style="margin-top:12px;color:#555;">Customer: ${escapeHtml(quote.customer_name || '')}</p>
        ${fullAddress ? `<p style="color:#555;">Address: ${escapeHtml(fullAddress)}</p>` : ''}
        ${message ? (
          /<[a-z][\s\S]*>/i.test(message)
            ? `<div style="margin-top:16px;padding:12px 16px;background:#f9f9f9;border-left:3px solid #F26522;border-radius:4px;font-size:13px;color:#333;line-height:1.5;">${message}</div>`
            : `<div style="margin-top:16px;padding:12px 16px;background:#f9f9f9;border-left:3px solid #F26522;border-radius:4px;font-size:13px;color:#333;white-space:pre-wrap;">${escapeHtml(message)}</div>`
        ) : ''}
        ${linkedPhotos.length ? `<div style="margin-top:16px;padding:12px 16px;background:#fff8ed;border-left:3px solid #F26522;border-radius:4px;font-size:13px;color:#333;">
          <p style="margin:0 0 6px;font-weight:700;">${linkedPhotos.length} file${linkedPhotos.length === 1 ? '' : 's'} too large to attach</p>
          <ul style="margin:0;padding-left:18px;">${linkedPhotos.map(p => `<li><a href="${p.url}">${escapeHtml(p.name || 'Photo')}</a></li>`).join('')}</ul>
        </div>` : ''}
        ${signatureHtml || `<hr style="margin:24px 0;border:none;border-top:1px solid #eee;"/>
        <p style="font-size:12px;color:#999;">Tri Coast Renovations &bull; 1-888-510-RENO (7366)</p>`}
      </div>`;

    const resendPayload = {
      from: `${user.full_name ? user.full_name.replace(/[._]/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim() : 'Tri Coast Renovations'} <noreply@tricoast-os.com>`,
      to: toList,
      cc: buildSenderCc(user.email, toList, ccList),
      reply_to: buildReplyTo('quote', quoteId, user.email) || user.email,
      // Resend requires each `to` address to be a valid email — the first
      // recipient is the primary; extras are already in the array.
      subject: subjectLine,
      html: emailBody,
      attachments,
    };

    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(resendPayload),
    });

    if (!resendRes.ok) {
      const errorText = await resendRes.text();
      console.error('Resend error:', errorText);
      // Hand the provider's own reason back to the sender — a bare
      // "Failed to send email" gave them nothing to act on.
      let providerMessage = '';
      try { providerMessage = JSON.parse(errorText)?.message || ''; } catch (_) { providerMessage = ''; }

      await base44.asServiceRole.entities.EmailLog.create({
        type: 'scope',
        quote_id: quoteId,
        quote_number: quote.quote_number || '',
        customer_name: quote.customer_name || '',
        recipient_email: toList.join(', '),
        recipients: toList.join(', '),
        subject: subjectLine,
        sent_by_email: user.email,
        status: 'failed',
        error_details: errorText,
      });
      return Response.json({
        error: providerMessage ? `Failed to send email: ${providerMessage}` : 'Failed to send email',
        details: errorText,
      }, { status: 500 });
    }

    // The queue already opened this send's row in the Email Delivery Log and keeps it
    // in step (it is marked Sent right here), so no second entry is written. The trade
    // is stamped as sent only now that the scope has genuinely reached the contractor.
    // Undo Send contract: this same request is replayed by the queue once the window
    // has closed, and the queue treats the response below as proof the email really
    // went out. It must always carry the provider's message id and the number of
    // trades stamped — a body without the id is recorded as an unfinished send.
    const sent = await resendRes.json().catch(() => ({}));
    const marked = await applyPostSendMarks(base44.asServiceRole, request.post_send);

    console.log(`Scope email sent to ${toList.join(', ')} for quote ${quote.quote_number}, trade: ${trade}`);

    // Auto-send of the rough materials list alongside the scope is intentionally
    // disabled for now. The rough materials list can still be sent on its own via
    // the dedicated sendRoughMaterialsEmail function.

    return Response.json({
      success: true,
      resend_email_id: sent?.id || '',
      marked_scopes: marked.scopes,
      linked_attachments: linkedPhotos.length,
      message: `Scope sent to ${toList.join(', ')}${linkedPhotos.length ? ` — ${linkedPhotos.length} large file${linkedPhotos.length === 1 ? '' : 's'} linked in the email instead of attached` : ''}`,
    });
  } catch (error) {
    console.error('Error sending scope PDF:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
});