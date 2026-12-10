import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { buildReplyTo } from '../../shared/replyToAddress.ts';
import { buildSenderCc } from '../../shared/ccHelpers.ts';
import { getUserSignatureHtml } from '../../shared/userSignature.ts';
import { normalizeEmail } from '../../shared/normalizeEmail.ts';
import { isKillSwitchArmed } from '../../shared/killSwitch.ts';
import { escapeHtml, htmlToPdfBase64 } from '../../shared/pdfEmail.ts';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');

/**
 * Emails an installer their trade scope.
 *
 * The subcontractor's browser builds the document (the exact one the preview
 * shows, priced for that installer) and this function turns it into a PDF with
 * DocRaptor and attaches it to the email — the installer receives the document
 * itself, not a link. The PDF only ever exists in memory here: nothing is
 * uploaded, so no URL is created for it.
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user) {
      return Response.json({ error: 'Authentication required' }, { status: 401 });
    }

    if (await isKillSwitchArmed(base44)) {
      return Response.json({ error: 'Emergency kill switch is armed — outbound email halted', kill_switch: true }, { status: 423 });
    }

    const { quoteId, trade, toEmail, installerName = '', message = '', htmlContent } = await req.json();

    const missing = [];
    if (!quoteId) missing.push('job');
    if (!trade) missing.push('trade');
    if (!toEmail) missing.push('recipient email');
    if (!htmlContent) missing.push('scope content');
    if (missing.length) {
      return Response.json({ error: `Missing ${missing.join(', ')}` }, { status: 400 });
    }

    const toList = String(toEmail || '')
      .split(/[,;]/)
      .map(e => e.trim())
      .filter(e => e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
      .map(e => normalizeEmail(e));
    if (toList.length === 0) {
      return Response.json({ error: 'No valid recipient email address' }, { status: 400 });
    }

    if (!RESEND_API_KEY) {
      return Response.json({ error: 'RESEND_API_KEY not configured' }, { status: 500 });
    }

    const quotes = await base44.asServiceRole.entities.Quote.filter({ id: quoteId });
    const quote = quotes[0];
    if (!quote) return Response.json({ error: 'Quote not found' }, { status: 404 });

    const fullAddress = [quote.customer_address, quote.customer_city, quote.customer_postal_code]
      .map((v) => (v || '').toString().trim())
      .filter(Boolean)
      .join(', ');

    // The document becomes the attachment the installer opens.
    const pdfBase64 = await htmlToPdfBase64(htmlContent);
    const safeName = (str: string) => (str || '').replace(/[^a-zA-Z0-9]/g, '_');
    const pdfFileName = `scope-${safeName(trade)}-${safeName(quote.quote_number || quoteId)}.pdf`;

    const senderName = (user.full_name || '')
      .replace(/[._]/g, ' ')
      .replace(/\b\w/g, (c: string) => c.toUpperCase())
      .trim() || 'Tri Coast Renovations';
    const subject = `${trade} scope of work – ${quote.customer_name || quote.quote_number || 'Job'}`;
    const signatureHtml = await getUserSignatureHtml(base44, user.email, message);

    const emailBody = `
      <div style="font-family:Arial,sans-serif;font-size:14px;color:#333;max-width:600px;margin:0 auto;padding:24px;">
        <div style="margin-bottom:20px;padding-bottom:16px;border-bottom:3px solid #F26522;">
          <img src="https://media.base44.com/images/public/69ebcaa8425be0da00726f40/5b806bfdf_46ea91_10e569c1e9634be4a5d6ed39ca7d6266mv2.png" alt="Tri Coast Renovations" style="max-width:160px;height:auto;display:block;"/>
        </div>
        <p>Please find the <strong>${escapeHtml(trade)} scope of work</strong> for quote <strong>${escapeHtml(quote.quote_number || quoteId)}</strong> attached as a PDF.</p>
        <p style="margin-top:12px;color:#555;">Customer: ${escapeHtml(quote.customer_name || '')}</p>
        ${fullAddress ? `<p style="color:#555;">Address: ${escapeHtml(fullAddress)}</p>` : ''}
        ${message ? `<div style="margin-top:16px;padding:12px 16px;background:#f9f9f9;border-left:3px solid #F26522;border-radius:4px;font-size:13px;color:#333;white-space:pre-wrap;">${escapeHtml(message)}</div>` : ''}
        ${signatureHtml || `<hr style="margin:24px 0;border:none;border-top:1px solid #eee;"/>
        <p style="font-size:12px;color:#999;">Tri Coast Renovations &bull; 1-888-510-RENO (7366)</p>`}
      </div>`;

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: `${senderName} <noreply@tricoast-os.com>`,
        to: toList,
        cc: buildSenderCc(user.email, toList, []),
        reply_to: buildReplyTo('quote', quoteId, user.email) || user.email,
        subject,
        html: emailBody,
        attachments: [{ filename: pdfFileName, content: pdfBase64 }],
      }),
    });

    if (!res.ok) {
      const errorText = await res.text();
      console.error('Installer scope email failed:', errorText);
      let providerMessage = '';
      try { providerMessage = JSON.parse(errorText)?.message || ''; } catch (_) { providerMessage = ''; }
      await base44.asServiceRole.entities.EmailLog.create({
        type: 'scope',
        quote_id: quoteId,
        quote_number: quote.quote_number || '',
        customer_name: quote.customer_name || '',
        recipient_email: toList.join(', '),
        recipients: toList.join(', '),
        subject,
        sent_by_email: user.email,
        status: 'failed',
        error_details: errorText,
        details: JSON.stringify({ trade, installer_name: installerName, attachment: pdfFileName }),
      });
      return Response.json({
        error: providerMessage ? `Failed to send email: ${providerMessage}` : 'Failed to send email',
        details: errorText,
      }, { status: 500 });
    }

    const sent = await res.json().catch(() => ({}));

    await base44.asServiceRole.entities.EmailLog.create({
      type: 'scope',
      quote_id: quoteId,
      quote_number: quote.quote_number || '',
      customer_name: quote.customer_name || '',
      recipient_email: toList.join(', '),
      recipients: toList.join(', '),
      subject,
      sent_by_email: user.email,
      status: 'success',
      resend_email_id: sent?.id || '',
      details: JSON.stringify({ trade, installer_name: installerName, attachment: pdfFileName }),
    });

    return Response.json({
      success: true,
      resend_email_id: sent?.id || '',
      message: `Scope PDF sent to ${toList.join(', ')}`,
    });
  } catch (error) {
    console.error('sendInstallerScopePDF error:', error);
    return Response.json({ error: error?.message || String(error) }, { status: 500 });
  }
});