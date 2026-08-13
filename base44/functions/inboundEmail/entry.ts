import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import { parseInboundAddress } from '../../shared/replyToAddress.ts';

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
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
  if (!emailId || !RESEND_API_KEY) return null;
  try {
    const res = await fetch(`https://api.resend.com/emails/receiving/${emailId}`, {
      headers: { Authorization: `Bearer ${RESEND_API_KEY}` },
    });
    if (!res.ok) return null;
    const json = await res.json();
    const body = (json && json.data) ? json.data : json;
    return { html: body?.html || '', text: body?.text || '' };
  } catch (e) {
    console.error('fetchReceivedEmail error:', e?.message);
    return null;
  }
}

export default async function(req: Request): Promise<Response> {
  try {
    const rawBody = await req.text();
    if (!(await verifySvix(rawBody, req.headers))) {
      return Response.json({ error: 'Invalid signature' }, { status: 400 });
    }

    const event = JSON.parse(rawBody);
    if (event?.type !== 'email.received') {
      return Response.json({ ok: true, ignored: event?.type || 'unknown' });
    }

    const data = event.data || {};
    const emailId = data.email_id;
    const fromEmail = pickEmail(data.from);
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

    await base44.asServiceRole.entities.EmailLog.create({
      type: 'inbound',
      direction: 'inbound',
      status: 'success',
      subject,
      recipients: fromEmail || toDisplay,
      recipient_email: repEmail || fromEmail,
      sent_by_email: fromEmail,
      reply_from: fromEmail,
      inbound_to: toDisplay,
      body_text: body?.text || '',
      body_html: body?.html || '',
      matched_entity_type: match?.type || '',
      matched_entity_id: match?.id || '',
      in_reply_to_message_id: data.message_id || '',
      quote_id: quoteId,
      quote_number: quoteNumber,
      customer_name: customerName,
      details: `Inbound reply from ${fromEmail}${match ? ` (matched: ${match.type}:${match.id})` : ''}`,
    });

    return Response.json({ ok: true });
  } catch (error) {
    console.error('inboundEmail error:', error?.message);
    return Response.json({ error: error?.message || 'Internal error' }, { status: 500 });
  }
}