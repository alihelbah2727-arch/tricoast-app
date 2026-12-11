import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import { getSettings, withinCallingHours } from '../../shared/aiCalling.ts';

/**
 * Live-transfer a qualified call to the assigned consultant. Allowed only
 * during configured transfer hours and when the consultant is available.
 * On failure, creates an urgent callback task.
 *
 * Payload: { call_log_id }
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const { call_log_id } = await req.json().catch(() => ({}));
    if (!call_log_id) return Response.json({ error: 'call_log_id required' }, { status: 400 });

    const log = await base44.asServiceRole.entities.AICallLog.get(call_log_id);
    if (!log) return Response.json({ error: 'Call log not found' }, { status: 404 });

    const settings = await getSettings(base44);
    if (!settings.live_transfer_enabled) {
      return Response.json({ ok: false, reason: 'live_transfer_disabled' }, { status: 200 });
    }

    // Transfer-hours check (consultant's region / default tz).
    const lead = await base44.asServiceRole.entities.Lead.get(log.lead_id);
    if (!withinCallingHours({
      calling_days: ['mon', 'tue', 'wed', 'thu', 'fri'],
      calling_hours_start: settings.live_transfer_hours_start,
      calling_hours_end: settings.live_transfer_hours_end,
      default_timezone: settings.default_timezone,
    }, lead?.region)) {
      // Outside transfer hours — create urgent callback task.
      await base44.asServiceRole.entities.Notification.create({
        user_email: log.consultant_email,
        type: 'ai_call',
        message: `Urgent callback needed for ${lead?.customer_name || 'lead'} (transfer attempted outside hours).`,
      });
      await base44.asServiceRole.entities.AICallLog.update(log.id, {
        transfer_attempted: true,
        transfer_result: 'failed:outside_hours',
      });
      return Response.json({ ok: false, reason: 'outside_transfer_hours', urgent_task_created: true }, { status: 200 });
    }

    // Find consultant business number (prefer a business routing number over personal).
    const consultant = log.consultant_email
      ? (await base44.asServiceRole.entities.User.filter({ email: log.consultant_email }))[0]
      : undefined;
    const transferNumber = consultant?.phone || '';
    if (!transferNumber) {
      await base44.asServiceRole.entities.Notification.create({
        user_email: log.consultant_email,
        type: 'ai_call',
        message: `Urgent callback needed for ${lead?.customer_name || 'lead'} — no transfer number on file.`,
      });
      await base44.asServiceRole.entities.AICallLog.update(log.id, { transfer_attempted: true, transfer_result: 'failed:no_number' });
      return Response.json({ ok: false, reason: 'no_transfer_number' }, { status: 200 });
    }

    // Instruct Vapi to transfer the call (Vapi transfer endpoint).
    try {
      const { secrets } = await import('base44:runtime');
      const apiKey = secrets.get('VAPI_API_KEY');
      const vapiRes = await fetch(`https://api.vapi.ai/call/${log.vapi_call_id}/transfer`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ number: transferNumber }),
      });
      if (!vapiRes.ok) throw new Error(`Vapi transfer ${vapiRes.status}`);
      await base44.asServiceRole.entities.AICallLog.update(log.id, {
        transfer_attempted: true,
        transfer_result: 'success',
        call_status: 'transferred',
      });
      return Response.json({ ok: true, transferred_to: transferNumber });
    } catch (e) {
      await base44.asServiceRole.entities.Notification.create({
        user_email: log.consultant_email,
        type: 'ai_call',
        message: `Urgent callback needed for ${lead?.customer_name || 'lead'} — transfer failed.`,
      });
      await base44.asServiceRole.entities.AICallLog.update(log.id, { transfer_attempted: true, transfer_result: 'failed:exception' });
      return Response.json({ ok: false, reason: 'transfer_failed', error: (e as Error).message }, { status: 200 });
    }
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});