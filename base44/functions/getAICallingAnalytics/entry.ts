import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

/**
 * Aggregated analytics for the AI Lead Calling page: call-volume trend,
 * outcome mix, best-calling-time heatmap (hour × weekday answer rate), and a
 * consultant leaderboard. Access: admin/sales_manager/data_admin.
 *
 * Payload: { date_from?, date_to?, store_number?, region?, renovation_type?,
 *            consultant_email? }
 */
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch(() => null);
    if (!user || !['admin', 'sales_manager', 'data_admin'].includes(user.role)) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }
    const filters = await req.json().catch(() => ({}));

    const [logs, queues] = await Promise.all([
      base44.asServiceRole.entities.AICallLog.list('-created_date', 500),
      base44.asServiceRole.entities.AICallQueue.list('-created_date', 500),
    ]);

    // Join region/renovation_type from the queue row (the log only stores store_number).
    const queueById = new Map(queues.map((q) => [q.id, q]));
    const enriched = logs.map((l) => {
      const q = l.queue_id ? queueById.get(l.queue_id) : null;
      return {
        id: l.id,
        start_time: l.start_time,
        call_status: l.call_status,
        qualification_outcome: l.qualification_outcome,
        duration_seconds: Number(l.duration_seconds) || 0,
        appointment_requested: !!l.appointment_requested,
        consultant_email: l.consultant_email || (q ? q.assigned_to_email : '') || '',
        consultant_name: l.consultant_name || (q ? q.assigned_to_name : '') || '',
        store_number: l.store_number || (q ? q.store_number : '') || '',
        region: q ? q.region || '' : '',
        renovation_type: q ? q.renovation_type || '' : '',
      };
    });

    // Apply filters.
    let f = enriched;
    if (filters.date_from) f = f.filter((l) => (l.start_time || '') >= filters.date_from);
    if (filters.date_to) f = f.filter((l) => (l.start_time || '') <= filters.date_to + 'T23:59:59');
    if (filters.store_number) f = f.filter((l) => l.store_number === filters.store_number);
    if (filters.region) f = f.filter((l) => l.region === filters.region);
    if (filters.renovation_type) f = f.filter((l) => l.renovation_type === filters.renovation_type);
    if (filters.consultant_email) f = f.filter((l) => l.consultant_email === filters.consultant_email);

    // Volume by day — last 14 days that have any calls.
    const byDay = new Map<string, { date: string; calls: number; answered: number; qualified: number }>();
    for (const l of f) {
      if (!l.start_time) continue;
      const day = l.start_time.slice(0, 10);
      const row = byDay.get(day) || { date: day, calls: 0, answered: 0, qualified: 0 };
      row.calls++;
      if (l.call_status === 'answered') row.answered++;
      if (['Hot Lead', 'Qualified'].includes(l.qualification_outcome || '')) row.qualified++;
      byDay.set(day, row);
    }
    const volume_by_day = Array.from(byDay.values()).sort((a, b) => a.date.localeCompare(b.date)).slice(-14);

    // Outcome mix.
    const byOutcome = new Map<string, number>();
    for (const l of f) {
      const k = l.qualification_outcome || (l.call_status === 'answered' ? 'Unclassified' : l.call_status || 'unknown');
      byOutcome.set(k, (byOutcome.get(k) || 0) + 1);
    }
    const outcome_mix = Array.from(byOutcome.entries())
      .map(([outcome, count]) => ({ outcome, count }))
      .sort((a, b) => b.count - a.count);

    // Hourly volume (0-23) — calls and answer rate by hour of day (lead local time = log UTC, kept simple).
    const byHour = Array.from({ length: 24 }, (_, h) => ({ hour: h, calls: 0, answered: 0, rate: 0 }));
    for (const l of f) {
      if (!l.start_time) continue;
      const h = new Date(l.start_time).getUTCHours();
      byHour[h].calls++;
      if (l.call_status === 'answered') byHour[h].answered++;
    }
    for (const r of byHour) r.rate = r.calls ? Math.round((r.answered / r.calls) * 100) : 0;
    const hourly_volume = byHour;

    // Best-calling-time heatmap: hour (0-23) × weekday (0=Sun..6=Sat), answer rate.
    // Only cells with >= 3 calls are considered reliable; others return null rate.
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const heat: Record<string, any> = {};
    for (const l of f) {
      if (!l.start_time) continue;
      const d = new Date(l.start_time);
      const h = d.getUTCHours();
      const wd = d.getUTCDay();
      const key = `${h}-${wd}`;
      const cell = heat[key] || { hour: h, day: wd, day_name: days[wd], calls: 0, answered: 0 };
      cell.calls++;
      if (l.call_status === 'answered') cell.answered++;
      heat[key] = cell;
    }
    const heatmap = Object.values(heat).map((c: any) => ({
      hour: c.hour,
      day: c.day,
      day_name: c.day_name,
      calls: c.calls,
      answered: c.answered,
      rate: c.calls >= 3 ? Math.round((c.answered / c.calls) * 100) : null,
    }));

    // Consultant leaderboard.
    const byCons = new Map<string, { email: string; name: string; calls: number; answered: number; qualified: number; booked: number }>();
    for (const l of f) {
      const key = l.consultant_email || '—';
      const row = byCons.get(key) || { email: key, name: l.consultant_name || key, calls: 0, answered: 0, qualified: 0, booked: 0 };
      row.calls++;
      if (l.call_status === 'answered') row.answered++;
      if (['Hot Lead', 'Qualified'].includes(l.qualification_outcome || '')) row.qualified++;
      if (l.appointment_requested) row.booked++;
      byCons.set(key, row);
    }
    const consultant_leaderboard = Array.from(byCons.values())
      .map((r) => ({
        ...r,
        qual_rate: r.answered ? Math.round((r.qualified / r.answered) * 100) : 0,
        book_rate: r.answered ? Math.round((r.booked / r.answered) * 100) : 0,
      }))
      .sort((a, b) => b.qualified - a.qualified);

    return Response.json({
      volume_by_day,
      outcome_mix,
      hourly_volume,
      heatmap,
      consultant_leaderboard,
      total_calls: f.length,
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}