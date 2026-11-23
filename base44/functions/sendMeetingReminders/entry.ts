import { createClientFromRequest } from 'npm:@base44/sdk@0.8.43';
import { EMAIL_RE, deliverReminderEmails, longDate } from '../../shared/meetingInvites.ts';

const MEETING_TIMEZONE = 'America/Toronto';
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

// Turns a meeting's local calendar date + HH:MM start time into a real instant.
function meetingStart(dateStr: string, timeStr: string): Date | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim());
  const timeMatch = /^(\d{1,2}):(\d{2})/.exec((timeStr || '').trim());
  if (!dateMatch || !timeMatch) return null;
  const asUtc = Date.UTC(
    Number(dateMatch[1]), Number(dateMatch[2]) - 1, Number(dateMatch[3]),
    Number(timeMatch[1]), Number(timeMatch[2]),
  );
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: MEETING_TIMEZONE, hour12: false,
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(asUtc));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value || 0);
  const hour = get('hour') === 24 ? 0 : get('hour');
  const zonedAsUtc = Date.UTC(get('year'), get('month') - 1, get('day'), hour, get('minute'));
  // asUtc was built from wall-clock numbers, so the gap is the zone's offset.
  return new Date(asUtc - (zonedAsUtc - asUtc));
}

// Scheduled job: emails every invitee of each upcoming virtual meeting a single
// reminder 15 minutes before it starts, sent exactly once per meeting.
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (user.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 });

    const body = await req.json().catch(() => ({}));
    const dryRun = Boolean(body?.dry_run);

    const apiKey = Deno.env.get('RESEND_API_KEY');
    if (!apiKey) return Response.json({ error: 'Email service is not configured' }, { status: 500 });

    const now = Date.now();
    const from = new Date(now - 24 * HOUR_MS).toISOString().slice(0, 10);
    const to = new Date(now + 48 * HOUR_MS).toISOString().slice(0, 10);
    const found = await base44.asServiceRole.entities.CalendarMeeting
      .filter({ meeting_date: { $gte: from, $lte: to } });
    const meetings = (Array.isArray(found) ? found : found?.items || []).slice(0, 200);

    const reminders = [];
    for (const meeting of meetings) {
      if (!meeting.meeting_link || !meeting.start_time) continue;
      const invitees = Array.from(new Set(
        (Array.isArray(meeting.invitee_emails) ? meeting.invitee_emails : [])
          .map((e) => String(e || '').trim().toLowerCase())
          .filter((e) => EMAIL_RE.test(e)),
      ));
      if (!invitees.length) continue;

      const start = meetingStart(meeting.meeting_date, meeting.start_time);
      if (!start) continue;
      const untilStart = start.getTime() - now;
      if (untilStart <= 0) continue; // already under way or finished

      // One reminder inside the final 15 minutes; the sent marker keeps it from
      // going out again on the next poll.
      const windows: Array<'15m'> = [];
      if (!meeting.reminder_15m_sent_at && untilStart <= 15 * MINUTE_MS) windows.push('15m');

      for (const window of windows) {
        if (dryRun) {
          reminders.push({ meeting_id: meeting.id, window, sent: 0, failed: 0, dry_run: true });
          continue;
        }
        const delivery = await deliverReminderEmails(apiKey, invitees, meeting, window);
        const sent = delivery.filter((d) => d.status === 'sent').length;
        const failed = delivery.length - sent;
        if (sent > 0) {
          await base44.asServiceRole.entities.CalendarMeeting
            .update(meeting.id, { reminder_15m_sent_at: new Date().toISOString() })
            .catch(() => null);
        }
        reminders.push({ meeting_id: meeting.id, window, sent, failed });

        try {
          await base44.asServiceRole.entities.EmailLog.create({
            type: 'general',
            recipient_email: invitees.join(', ').slice(0, 500),
            recipients: invitees.join(', ').slice(0, 500),
            subject: `15-minute reminder: ${meeting.title} (${longDate(meeting.meeting_date)})`,
            sent_by_email: user.email || 'system',
            status: sent > 0 ? 'success' : 'failed',
            details: `virtual_meeting_reminder|meeting_id=${meeting.id}|window=${window}|sent=${sent}|failed=${failed}`,
          });
        } catch (_) {
          // logging is best-effort
        }
      }
    }

    return Response.json({ checked: meetings.length, reminders });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}