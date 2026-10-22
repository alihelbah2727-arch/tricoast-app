import { createClient } from 'npm:@base44/sdk@0.8.31';
import { markDeliveryOutcome } from '../../shared/emailQueue.ts';

const encoder = new TextEncoder();

/**
 * Resend delivery-status webhook.
 *
 * Setup: Resend dashboard -> Webhooks -> Add Webhook, subscribe to
 * email.sent / email.delivered / email.bounced / email.failed / email.suppressed,
 * and use <app backend URL>/resendEmailStatusWebhook as the endpoint. The signing
 * secret goes in the RESEND_WEBHOOK_SECRET app secret.
 *
 * This is what turns a queued email's status from Sent into Delivered (or
 * Failed). Delivery can never be undone, so a Delivered row is terminal.
 *
 * email.suppressed matters: Resend ACCEPTS a send to an address on its
 * suppression list and answers with a 200 + message id, exactly like a normal
 * send, but never delivers it. Without this event the row would sit at "Sent"
 * forever and the OS would keep claiming a scope reached the contractor. The
 * event's data.suppressed.message carries the provider's reason.
 */

function secretMatchesQuery(secret, url) {
  const provided = url.searchParams.get('secret') || url.searchParams.get('token') || '';
  return !!provided && provided === secret;
}

// Svix signature: HMAC-SHA256 over "<id>.<timestamp>.<body>" with the base64
// secret (after the whsec_ prefix), compared against any of the space-separated
// signatures the provider sends.
async function verifySignature({ secret, headers, rawBody }) {
  const id = headers.get('svix-id');
  const timestamp = headers.get('svix-timestamp');
  const signatureHeader = headers.get('svix-signature');
  if (!id || !timestamp || !signatureHeader) return false;

  const rawSecret = secret.startsWith('whsec_') ? secret.slice(6) : secret;
  let keyBytes;
  try {
    keyBytes = Uint8Array.from(atob(rawSecret), (c) => c.charCodeAt(0));
  } catch (_) {
    return false;
  }

  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(`${id}.${timestamp}.${rawBody}`));
  const expected = btoa(String.fromCharCode(...new Uint8Array(mac)));

  return signatureHeader.split(' ').some((part) => {
    const value = part.includes(',') ? part.split(',')[1] : part;
    return value === expected;
  });
}

function mapOutcome(type) {
  if (type === 'email.delivered') return 'delivered';
  if (type === 'email.bounced' || type === 'email.failed' || type === 'email.complained') return 'failed';
  // A suppressed send was accepted but dropped by the provider — never delivered.
  if (type === 'email.suppressed') return 'failed';
  if (type === 'email.sent') return 'sent';
  return null;
}

export default async function (req) {
  if (req.method !== 'POST') {
    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  }

  try {
    const secret = Deno.env.get('RESEND_WEBHOOK_SECRET');
    if (!secret) {
      return Response.json({ error: 'RESEND_WEBHOOK_SECRET not configured' }, { status: 500 });
    }

    const rawBody = await req.text();
    const url = new URL(req.url);
    const authenticated = (await verifySignature({ secret, headers: req.headers, rawBody }))
      || secretMatchesQuery(secret, url);

    if (!authenticated) {
      return Response.json({ error: 'Invalid webhook signature' }, { status: 401 });
    }

    let event;
    try {
      event = JSON.parse(rawBody);
    } catch (_) {
      return Response.json({ error: 'Invalid JSON payload' }, { status: 400 });
    }

    const outcome = mapOutcome(event?.type);
    if (!outcome) {
      return Response.json({ ok: true, skipped: event?.type || 'unknown' });
    }

    const data = event.data || {};
    const base44 = createClient({ serviceRoleKey: true });
    const detail = outcome === 'failed'
      ? (data.bounce?.message
        || data.suppressed?.message
        || data.reason || data.error || event.type)
      : event.type;

    const result = await markDeliveryOutcome(base44.asServiceRole, {
      resendEmailId: data.email_id || data.id,
      outcome,
      detail,
    });

    return Response.json({ ok: true, type: event.type, ...result });
  } catch (error) {
    console.error('resendEmailStatusWebhook error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}