import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

/**
 * Returns a short-lived, publicly-playable signed URL for an AI call recording.
 *
 * Vapi stores HIPAA-mode recordings in a private bucket; the `recording_url`
 * stored on the AICallLog is a bare R2 URL that returns 400 when opened
 * directly. Vapi's authenticated `GET /call/{id}/mono-recording` endpoint
 * responds with a 302 redirect to a short-lived signed URL that browsers can
 * play in an <audio> tag. This function performs that authenticated hop
 * server-side so the private API key never reaches the client.
 *
 * Payload: { call_log_id }
 * Access: admin / sales_manager / data_admin only (recordings are gated).
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { call_log_id } = await req.json().catch(() => ({}));
    if (!call_log_id) return Response.json({ error: 'call_log_id required' }, { status: 400 });

    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const isPrivileged = ['admin', 'sales_manager', 'data_admin'].includes(user.role);

    const log = await base44.asServiceRole.entities.AICallLog.get(call_log_id);
    if (!log) return Response.json({ error: 'Call log not found' }, { status: 404 });

    // The consultant who owns the lead may hear their own lead's calls.
    if (!isPrivileged) {
      const lead = log.lead_id
        ? await base44.asServiceRole.entities.Lead.get(log.lead_id).catch(() => null)
        : null;
      const email = String(user.email || '').toLowerCase();
      const ownsLead = !!lead && [lead.assigned_to_email, lead.coverage_rep_email]
        .filter(Boolean)
        .some((e: string) => String(e).toLowerCase() === email);
      if (!ownsLead) return Response.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (!log.vapi_call_id) return Response.json({ error: 'No Vapi call id on this log' }, { status: 404 });

    const apiKey = process.env.VAPI_API_KEY;
    if (!apiKey) return Response.json({ error: 'VAPI_API_KEY not configured' }, { status: 500 });

    const r = await fetch(`https://api.vapi.ai/call/${log.vapi_call_id}/mono-recording`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      redirect: 'manual',
    });
    const signedUrl = r.headers.get('location');
    if (!signedUrl) {
      return Response.json({ error: `Vapi returned no signed URL (status ${r.status})` }, { status: 502 });
    }
    return Response.json({ url: signedUrl });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});