import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { parseInboundAddress } from '../../shared/replyToAddress.ts';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
const RESEND_RECEIVING_API_KEY = Deno.env.get('RESEND_RECEIVING_API_KEY') || RESEND_API_KEY;
const WEBHOOK_SECRET = Deno.env.get('RESEND_WEBHOOK_SECRET');

function base64urlToBytes(b64url: string): Uint8Array {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const bin = atob(b64 + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function verifySvix(rawBody: string, headers: Headers): Promise<boolean> {
  const id = headers.get('svix-id');
  const timestamp = headers.get('svix-timestamp');
  const signature = headers.get('svix-signature');
  if (!id || !timestamp || !signature || !WEBHOOK_SECRET) return false;

  const ts = parseInt(timestamp, 10);
  if (!Number.isFinite(ts)) return false;
  const ageMs = Math.abs(Date.now() - ts * 1000);
  if (ageMs > 5 * 60 * 1000) return false;

  const secretRaw = WEBHOOK_SECRET.startsWith('whsec_') ? WEBHOOK_SECRET.slice(6) : WEBHOOK_SECRET;
  let secretBytes: Uint8Array;
  try { secretBytes = base64urlToBytes(secretRaw); } catch { return false; }

  const signedPayload = new TextEncoder().encode(`${id}.${timestamp}.${rawBody}`);
  const key = await crypto.subtle.importKey('raw', secretBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sigBuf = await crypto.subtle.sign('HMAC', key, signedPayload);
  const expected = btoa(String.fromCharCode(...new Uint8Array(sigBuf)));

  const provided = signature.split(' ').map(s => (s.startsWith('v1,') ? s.slice(3) : s));
  return provided.includes(expected);
}

function pickEmail(raw?: string | null): string {
  if (!raw) return '';
  const m = String(raw).match(/<([^>]+)>/);
  return (m ? m[1] : String(raw)).trim();
}

async function fetchReceivedEmail(emailId: string): Promise<{ html: string; text: string } | null> {
  if (!emailId || !RESEND_RECEIVING_API_KEY) return null;
  try {
    const res = await fetch(`https://api.resend.com/emails/receiving/${emailId}`, {
      headers: { Authorization: `Bearer ${RESEND_RECEIVING_API_KEY}` },
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      console.error('fetchReceivedEmail failed', { status: res.status, emailId, errBody: errBody.slice(0, 300) });
      return null;
    }
    const json = await res.json();
    const body = (json && json.data) ? json.data : json;
    // HTML with base64-embedded images can exceed the entity field size limit.
    // Only keep HTML if it's small enough; the plain-text body is always stored.
    let html = body?.html || '';
    if (html.length > 40000) html = '';
    return { html, text: body?.text || '' };
  } catch (e) {
    console.error('fetchReceivedEmail error:', e?.message);
    return null;
  }
}

export default async function(req: Request): Promise<Response> {
  try {
    const rawBody = await req.text();
    if (!(await verifySvix(rawBody, req.headers))) {
      console.error('Signature verification failed', {
        hasSvixId: !!req.headers.get('svix-id'),
        hasSvixTimestamp: !!req.headers.get('svix-timestamp'),
        hasSvixSignature: !!req.headers.get('svix-signature'),
        hasSecret: !!WEBHOOK_SECRET,
        bodyLength: rawBody.length,
        bodyPreview: rawBody.slice(0, 200),
      });
      return Response.json({ error: 'Invalid signature' }, { status: 400 });
    }

    const event = JSON.parse(rawBody);
    if (event?.type !== 'email.received') {
      return Response.json({ ok: true, ignored: event?.type || 'unknown' });
    }

    const data = event.data || {};
    const emailId = data.email_id || data.id || '';
    const fromEmail = pickEmail(data.from);
    console.log('inboundEmail webhook data keys:', Object.keys(data), 'email_id:', data.email_id, 'id:', data.id);
    const toAddrs: string[] = Array.isArray(data.to) ? data.to : (data.to ? [data.to] : []);

    let match = null;
    for (const addr of toAddrs) {
      const parsed = parseInboundAddress(addr);
      if (parsed) { match = parsed; break; }
    }

    const body = await fetchReceivedEmail(emailId);
    const subject = data.subject || '';

    const base44 = createClientFromRequest(req);

    let quoteId = '';
    let quoteNumber = '';
    let customerName = '';
    let repEmail = '';

    if (match?.type === 'quote' && match.id) {
      quoteId = match.id;
      try {
        const quotes = await base44.asServiceRole.entities.Quote.filter({ id: match.id });
        const q = quotes[0];
        if (q) {
          quoteNumber = q.quote_number || '';
          customerName = q.customer_name || '';
          repEmail = q.sales_rep_email || '';
        }
      } catch (e) {
        console.error('quote lookup error:', e?.message);
      }
    }

    // Fallback: the reply-to address may have omitted the quote ID (e.g. older
    // buildReplyTo versions that only encoded the sender). Try to recover by
    // extracting a quote number (TC-YYYYMMDD-NNNN) from the subject line and
    // looking up the Quote by quote_number.
    if (!quoteId && subject) {
      const qnMatch = subject.match(/TC-\d+(-\d+)?/i);
      if (qnMatch) {
        try {
          const quotes = await base44.asServiceRole.entities.Quote.filter({ quote_number: qnMatch[0] }, null, 1);
          const q = quotes[0];
          if (q) {
            quoteId = q.id;
            quoteNumber = q.quote_number || qnMatch[0];
            customerName = q.customer_name || '';
            repEmail = q.sales_rep_email || '';
          }
        } catch (e) {
          console.error('quote number fallback lookup error:', e?.message);
        }
      }
    }

    // Idempotency — skip if we already logged this exact reply
    if (data.message_id) {
      try {
        const existing = await base44.asServiceRole.entities.EmailLog.filter(
          { in_reply_to_message_id: data.message_id, reply_from: fromEmail },
          null,
          1
        );
        if (existing && existing.length > 0) return Response.json({ ok: true, duplicate: true });
      } catch (_) { /* proceed */ }
    }

    const toDisplay = toAddrs.map(pickEmail).filter(Boolean).join(', ');

    const logBase = {
      type: 'inbound' as const,
      direction: 'inbound' as const,
      status: 'success' as const,
      subject,
      recipients: fromEmail || toDisplay,
      recipient_email: repEmail || fromEmail,
      sent_by_email: fromEmail,
      reply_from: fromEmail,
      inbound_to: toDisplay,
      body_text: body?.text || '',
      matched_entity_type: match?.type || '',
      matched_entity_id: match?.id || '',
      in_reply_to_message_id: data.message_id || '',
      resend_email_id: emailId || '',
      quote_id: quoteId,
      quote_number: quoteNumber,
      customer_name: customerName,
      details: `Inbound reply from ${fromEmail}${match ? ` (matched: ${match.type}:${match.id})` : ''}`,
    };

    try {
      await base44.asServiceRole.entities.EmailLog.create({
        ...logBase,
        body_html: body?.html || '',
      });
    } catch (createErr) {
      // body_html may still exceed field limit (base64 images); retry without it
      console.error('EmailLog create with html failed, retrying text-only:', createErr?.message);
      await base44.asServiceRole.entities.EmailLog.create(logBase);
    }

    // Forward a copy of the customer's reply to the original sender's inbox.
    let forwardTo = match?.sender || '';
    if (!forwardTo && match?.type === 'quote' && repEmail) forwardTo = repEmail;

    // Create an in-app notification so the rep sees the reply in their notification bell.
    if (forwardTo && forwardTo !== fromEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(forwardTo)) {
      try {
        await base44.asServiceRole.entities.Notification.create({
          user_email: forwardTo,
          type: 'customer_reply',
          message: `Customer ${fromEmail} replied to your email${quoteNumber ? ` — Quote ${quoteNumber}` : ''}${subject ? `: "${subject.replace(/^Re:\s*/i, '')}"` : ''}`,
          quote_id: quoteId,
          quote_number: quoteNumber,
          read: false,
        });
      } catch (e) {
        console.error('notification create error:', e?.message);
      }
    }

    if (forwardTo && forwardTo !== fromEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(forwardTo) && RESEND_API_KEY) {
      try {
        const escapeHtml = (s) => s.split('').map((ch) => ch === '&' ? '&' + 'amp;' : ch === '<' ? '&' + 'lt;' : ch === '>' ? '&' + 'gt;' : ch).join('');
        const replyBody = body?.html || escapeHtml(body?.text || '').replace(/\n/g, '<br/>');
        const meta = [
          `<b>From:</b> ${fromEmail || '(unknown)'}`,
          subject ? `<b>Subject:</b> ${subject}` : '',
          customerName ? `<b>Customer:</b> ${customerName}` : '',
          quoteNumber ? `<b>Quote:</b> ${quoteNumber}` : '',
        ].filter(Boolean).join('<br/>');
        const fwdHtml = `<div style="font-family:Arial,sans-serif;color:#333;line-height:1.5;max-width:680px;margin:0 auto;">
  <p>A customer replied to an email you sent through Tri Coast OS. The reply is also saved in Email Logs.</p>
  <p>${meta}</p>
  <hr style="border:none;border-top:1px solid #ddd;margin:16px 0;"/>
  <div>${replyBody}</div>
</div>`;
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: 'Tri Coast Reply Capture <noreply@tricoast-os.com>',
            to: forwardTo,
            reply_to: fromEmail || undefined,
            subject: `FW: ${subject || '(no subject)'}`,
            html: fwdHtml,
          }),
        });
      } catch (e) {
        console.error('forward error:', e?.message);
      }
    }

    return Response.json({ ok: true });
  } catch (error) {
    console.error('inboundEmail error:', error?.message);
    return Response.json({ error: error?.message || 'Internal error' }, { status: 500 });
  }
}