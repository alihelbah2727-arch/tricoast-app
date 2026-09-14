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
        created_date: q.created_date,
        do_not_call: q.do_not_call,
      };
    });

    // Live in-progress calls: AICallLog records in an active call state,
    // enriched with lead/queue context and the last few transcript lines for
    // the live-monitoring panel.
    const ACTIVE_STATUSES = ['queued', 'ringing', 'answered'];
    const queueById = new Map(queues.map((q) => [q.id, q]));
    const live_calls = logs
      .filter((l) => ACTIVE_STATUSES.includes(l.call_status))
      .sort((a, b) => new Date(b.start_time || b.created_date).getTime() - new Date(a.start_time || a.created_date).getTime())
      .slice(0, 12)
      .map((l) => {
        const q = l.queue_id ? queueById.get(l.queue_id) : null;
        const lines = (l.transcript_text || '')
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean);
        return {
          id: l.id,
          vapi_call_id: l.vapi_call_id,
          lead_id: l.lead_id,
          queue_id: l.queue_id || q?.id || null,
          customer_name: q?.customer_name || '',
          phone: q?.phone || '',
          renovation_type: q?.renovation_type || l.store_number || '',
          consultant_name: l.consultant_name || q?.assigned_to_name || '',
          consultant_email: l.consultant_email || q?.assigned_to_email || '',
          start_time: l.start_time || l.created_date,
          customer_sentiment: l.customer_sentiment || '',
          call_status: l.call_status,
          recording_url: l.recording_url || '',
          transcript_lines: lines.slice(-2),
        };
      });

    return Response.json({ summary, queue: queueRows, live_calls });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
});