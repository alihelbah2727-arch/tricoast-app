import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

/**
 * Returns the Vapi real-time "Call Listen" WebSocket URL for a live, in-progress
 * AI call, plus the current call status. The listenUrl streams raw call audio
 * over a WebSocket (Vapi's Call Listen feature), enabling live listen-in.
 *
 * Resolves the Vapi call id from either an AICallLog id (call_log_id) or an
 * AICallQueue id (queue_id) — for live calls the queue's `locked_by_call_id`
 * is the active Vapi call. Then GETs /call/{id} to read the `monitor` object.
 *
 * The monitor object only exists when the assistant's monitor plan is enabled
 * in the Vapi dashboard; if absent we return monitorEnabled=false so the client
 * can surface a clear message instead of a silently-greyed button.
 *
 * Payload: { call_log_id?, queue_id? }
 * Access: admin / sales_manager / data_admin only (live audio is gated).
 */
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const { call_log_id, queue_id } = await req.json().catch(() => ({}));
    if (!call_log_id && !queue_id) {
      return Response.json({ error: 'call_log_id or queue_id required' }, { status: 400 });
    }

    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const isPrivileged = ['admin', 'sales_manager', 'data_admin'].includes(user.role);
    if (!isPrivileged) return Response.json({ error: 'Forbidden' }, { status: 403 });

    let vapiCallId = '';
    let resolvedCallLogId = call_log_id || '';
    const safeGet = async (entity, id) => entity.get(id).catch(() => null);
    // Live calls carry the active Vapi id on the queue's locked_by_call_id, so
    // resolve from the queue first (c.id on the live card can be a queue id when
    // no AICallLog exists yet).
    if (queue_id) {
      const q = await safeGet(base44.asServiceRole.entities.AICallQueue, queue_id);
      if (q?.locked_by_call_id) vapiCallId = q.locked_by_call_id;
      if (q?.last_call_id) resolvedCallLogId = q.last_call_id;
      if (!vapiCallId && q?.last_call_id) {
        const log = await safeGet(base44.asServiceRole.entities.AICallLog, q.last_call_id);
        if (log?.vapi_call_id) vapiCallId = log.vapi_call_id;
      }
    }
    if (!vapiCallId && call_log_id) {
      const log = await safeGet(base44.asServiceRole.entities.AICallLog, call_log_id);
      if (log?.vapi_call_id) vapiCallId = log.vapi_call_id;
    }
    if (!vapiCallId) {
      return Response.json({ error: 'No Vapi call id found for this call', monitorEnabled: false }, { status: 404 });
    }

    const apiKey = process.env.VAPI_API_KEY;
    if (!apiKey) return Response.json({ error: 'VAPI_API_KEY not configured' }, { status: 500 });

    const r = await fetch(`https://api.vapi.ai/call/${vapiCallId}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!r.ok) {
      const body = await r.text().catch(() => '');
      return Response.json({ error: `Vapi returned ${r.status}`, detail: body.slice(0, 300), monitorEnabled: false }, { status: 502 });
    }
    const call = await r.json();
    const monitor = call?.monitor || null;
    const endedStates = ['ended', 'forwarding', 'queueing', 'batch-ended'];
    return Response.json({
      vapi_call_id: vapiCallId,
      call_log_id: resolvedCallLogId || '',
      status: call?.status || '',
      is_live: call?.status ? !endedStates.includes(call.status) : false,
      monitorEnabled: !!(monitor?.listenUrl),
      listenUrl: monitor?.listenUrl || '',
      controlUrl: monitor?.controlUrl || '',
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}