import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

// Re-fetches the body of an inbound reply email from Resend's Receiving API
// using the stored resend_email_id, and persists it back onto the EmailLog.
// Used by the Scheduling/Purchasing communications thread when a reply was
// captured with an empty body (Resend receiving fetch failed at capture time).

const RESEND_RECEIVING_API_KEY =
  Deno.env.get('RESEND_RECEIVING_API_KEY') || Deno.env.get('RESEND_API_KEY');

const ALLOWED_ROLES = new Set([
  'admin',
  'sales_manager',
  'finance',
  'contract_admin',
  'data_admin',
  'scheduling',
  'project_manager',
  'po_orderer',
  'purchasing',
]);

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { emailLogId } = await req.json();
    if (!emailLogId) {
      return Response.json({ error: 'Missing emailLogId' }, { status: 400 });
    }

    const logs = await base44.asServiceRole.entities.EmailLog.filter({ id: emailLogId });
    const log = logs?.[0];
    if (!log) return Response.json({ error: 'Not found' }, { status: 404 });
    if (log.direction !== 'inbound') {
      return Response.json({ error: 'Not an inbound reply' }, { status: 400 });
    }

    // Authorization: the requester must be permitted to read this log (mirrors
    // the EmailLog read RLS — own email match or an allowed role).
    const allowed =
      log.sent_by_email === user.email ||
      log.recipient_email === user.email ||
      ALLOWED_ROLES.has(user.role);
    if (!allowed) return Response.json({ error: 'Forbidden' }, { status: 403 });

    // If we already have a body, return it without hitting Resend again.
    if (log.body_text && log.body_text.trim()) {
      return Response.json({
        body_text: log.body_text,
        body_html: log.body_html || '',
        cached: true,
      });
    }

    if (!log.resend_email_id) {
      return Response.json({ error: 'No message id stored to re-fetch' }, { status: 404 });
    }
    if (!RESEND_RECEIVING_API_KEY) {
      return Response.json({ error: 'Receiving API key not configured' }, { status: 500 });
    }

    const res = await fetch(
      `https://api.resend.com/emails/receiving/${log.resend_email_id}`,
      { headers: { Authorization: `Bearer ${RESEND_RECEIVING_API_KEY}` } },
    );
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      return Response.json(
        { error: `Resend fetch failed: ${res.status}`, details: errBody.slice(0, 200) },
        { status: 502 },
      );
    }
    const json = await res.json();
    const body = json && json.data ? json.data : json;
    const rawText = (body?.text || '').trim();
    let html = body?.html || '';
    if (html.length > 40000) html = '';

    // Resend sometimes returns an empty text body but a populated HTML body —
    // derive a readable plain-text version from the HTML so the communications
    // thread has something to display.
    let text = rawText;
    if (!text && html) {
      text = html
        .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
        .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&/g, '&')
        .replace(/</g, '<')
        .replace(/>/g, '>')
        .replace(/&#39;/g, "'")
        .replace(/"/g, '"')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }

    if (text) {
      try {
        await base44.asServiceRole.entities.EmailLog.update(log.id, {
          body_text: text,
          body_html: html,
        });
      } catch (e) {
        console.error('update EmailLog body failed:', e?.message);
      }
    }

    return Response.json({ body_text: text, body_html: html });
  } catch (error) {
    console.error('fetchInboundReplyBody error:', error?.message);
    return Response.json({ error: error?.message || 'Internal error' }, { status: 500 });
  }
}