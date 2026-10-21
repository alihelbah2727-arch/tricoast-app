import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

/**
 * Aggregated dashboard data for the AI Lead Calling page. Returns summary
 * counts + the filtered call queue. Access: admin/sales_manager/data_admin.
 *
 * Payload: { date_from?, date_to?, store_number?, region?, consultant_email?,
 *            renovation_type?, call_status?, qualification_outcome?, appointment_status? }
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user || !['admin', 'sales_manager', 'data_admin'].includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }
    const filters = await req.json().catch(() => ({}));

    const [queues, logs] = await Promise.all([
      base44.asServiceRole.entities.AICallQueue.list('-created_date', 500),
      base44.asServiceRole.entities.AICallLog.list('-created_date', 500),
    ]);

    // Fetch the leads for every queue row so we can surface the booked
    // site-visit date on the dashboard (one batched call, not a get per row).
    const leadIds = [...new Set(queues.map((q) => q.lead_id).filter(Boolean))];
    const leadMap: Record<string, any> = {};
    let leadRowCount = 0;
    if (leadIds.length) {
      const leadRes = await base44.asServiceRole.entities.Lead.filter(
        { id: { $in: leadIds } },
        { limit: 500 },
      );
      const leadRows: any[] = leadRes.items || leadRes;
      leadRowCount = (leadRows || []).length;
      for (const l of leadRows) leadMap[l.id] = l;
    }

    // TEMP DIAGNOSTICS
    const diag: Record<string, any> = { leadIds: leadIds.slice(0, 3) };
    try {
      const g = await base44.asServiceRole.entities.Lead.get(leadIds[0]);
      diag.getOne = { ok: true, name: g?.customer_name, svd: g?.site_visit_date };
    } catch (e) { diag.getOne = 'ERR ' + e.message; }
    try {
      const r = await base44.asServiceRole.entities.Lead.filter({ customer_name: 'DAVID SCHNEIDER' }, { limit: 5 });
      const items = r.items || r;
      diag.filterByName = (items || []).length;
    } catch (e) { diag.filterByName = 'ERR ' + e.message; }
    try {
      const r = await base44.asServiceRole.entities.AICallQueue.filter({ id: { $in: queues.slice(0, 3).map((x) => x.id) } }, { limit: 10 });
      const items = r.items || r;
      diag.filterQueueById = (items || []).length;
    } catch (e) { diag.filterQueueById = 'ERR ' + e.message; }
    try {
      const r = await base44.asServiceRole.entities.Lead.filter({ id: { $in: leadIds.slice(0, 1) } });
      const items = r.items || r;
      diag.filterLeadSingleId = (items || []).length;
    } catch (e) { diag.filterLeadSingleId = 'ERR ' + e.message; }

    const today = new Date().toISOString().split('T')[0];

    // Summary cards.
    const summary = {
      waiting_to_call: queues.filter((q) => q.status === 'queued').length,
      in_progress: queues.filter((q) => q.status === 'calling').length,
      calls_today: logs.filter((l) => (l.start_time || '').startsWith(today)).length,
      answered: logs.filter((l) => l.call_status === 'answered').length,
      qualified: logs.filter((l) => ['Hot Lead', 'Qualified'].includes(l.qualification_outcome)).length,
      appointments_booked: logs.filter((l) => l.appointment_requested).length,
      callbacks_required: queues.filter((q) => q.last_outcome === 'callback_requested').length,
      failed_calls: queues.filter((q) => q.status === 'failed').length,
      do_not_call: queues.filter((q) => q.do_not_call).length,
      qualification_rate: 0,
      booking_rate: 0,
      average_call_duration: 0,
    };
    const answeredCount = summary.answered || 1;
    summary.qualification_rate = Math.round((summary.qualified / answeredCount) * 100);
    summary.booking_rate = Math.round((summary.appointments_booked / answeredCount) * 100);
    const durations = logs.map((l) => Number(l.duration_seconds) || 0).filter((d) => d > 0);
    summary.average_call_duration = durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;

    // Queue filtering.
    let filtered = queues;
    if (filters.store_number) filtered = filtered.filter((q) => q.store_number === filters.store_number);
    if (filters.region) filtered = filtered.filter((q) => q.region === filters.region);
    if (filters.consultant_email) filtered = filtered.filter((q) => q.assigned_to_email === filters.consultant_email);
    if (filters.renovation_type) filtered = filtered.filter((q) => q.renovation_type === filters.renovation_type);
    if (filters.call_status) filtered = filtered.filter((q) => q.status === filters.call_status);
    if (filters.qualification_outcome) filtered = filtered.filter((q) => q.last_outcome === filters.qualification_outcome);
    if (filters.date_from) filtered = filtered.filter((q) => (q.created_date || '') >= filters.date_from);
    if (filters.date_to) filtered = filtered.filter((q) => (q.created_date || '') <= filters.date_to + 'T23:59:59');
    if (filters.appointment_status === 'booked') filtered = filtered.filter((q) => q.last_outcome === 'qualified');

    // Enrich each queue row with its latest call log summary.
    const queueRows = filtered.map((q) => {
      const lastLog = logs.find((l) => l.id === q.last_call_id) || logs.find((l) => l.queue_id === q.id);
      return {
        id: q.id,
        lead_id: q.lead_id,
        customer_name: q.customer_name,
        phone: q.phone,
        store_number: q.store_number,
        store_name: q.store_name,
        region: q.region,
        renovation_type: q.renovation_type,
        assigned_to_email: q.assigned_to_email,
        assigned_to_name: q.assigned_to_name,
        priority: q.priority,
        status: q.status,
        attempts: q.attempts,
        max_attempts: q.max_attempts,
        scheduled_call_at: q.scheduled_call_at,
        last_outcome: q.last_outcome,
        last_call_id: q.last_call_id,
        last_summary: lastLog?.summary || '',
        last_score: lastLog?.qualification_score || 0,
        last_duration_seconds: lastLog?.duration_seconds || 0,
        created_date: q.created_date,
        do_not_call: q.do_not_call,
        site_visit_date: leadMap[q.lead_id]?.site_visit_date || null,
        site_visit_start_time: leadMap[q.lead_id]?.site_visit_start_time || null,
        site_visit_end_time: leadMap[q.lead_id]?.site_visit_end_time || null,
        site_visit_time_window: leadMap[q.lead_id]?.site_visit_time_window || null,
        _debug: {
          leadIdCount: leadIds.length,
          leadRowCount: leadRowCount,
          leadMapKeys: Object.keys(leadMap).length,
          thisLeadId: q.lead_id || null,
          hasThisLead: !!leadMap[q.lead_id],
        },
      };
    });

    // Live in-progress calls: drive from queue rows that are genuinely in a
    // `calling` state (the same source the in_progress summary count uses) so
    // the live panel never shows stale call logs whose status never reached a
    // terminal state. The matching AICallLog (if any) supplies the transcript,
    // sentiment, recording, and call_status shown on each live card.
    const activeQueues = queues.filter((q) => q.status === 'calling');
    const logByVapiId = new Map(logs.map((l) => [l.vapi_call_id, l]));
    const logByQueueId = new Map(logs.map((l) => [l.queue_id, l]));
    const logById = new Map(logs.map((l) => [l.id, l]));
    const live_calls = activeQueues.map((q) => {
      const log = (q.locked_by_call_id && logByVapiId.get(q.locked_by_call_id))
        || (q.last_call_id && logById.get(q.last_call_id))
        || (q.id && logByQueueId.get(q.id))
        || null;
      const lines = (log?.transcript_text || '')
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      return {
        id: log?.id || q.id,
        vapi_call_id: log?.vapi_call_id || q.locked_by_call_id || '',
        lead_id: q.lead_id,
        queue_id: q.id,
        customer_name: q.customer_name || '',
        phone: q.phone || '',
        renovation_type: q.renovation_type || '',
        consultant_name: q.assigned_to_name || log?.consultant_name || '',
        consultant_email: q.assigned_to_email || log?.consultant_email || '',
        start_time: log?.start_time || q.locked_at || q.created_date,
        customer_sentiment: log?.customer_sentiment || '',
        call_status: log?.call_status || 'ringing',
        recording_url: log?.recording_url || '',
        transcript_lines: lines.slice(-2),
      };
    });

    return Response.json({ summary, queue: queueRows, live_calls, _diag: diag });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});