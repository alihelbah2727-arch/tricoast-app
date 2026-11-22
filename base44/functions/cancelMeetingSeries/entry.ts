import { createClientFromRequest } from 'npm:@base44/sdk@0.8.43';
import { EMAIL_RE, longDate, deliverSeriesCancellationEmails } from '../../shared/meetingInvites.ts';

// Cancels a recurring series: every occurrence still ahead of today is removed and
// each invitee gets one cancellation email listing the dates that were called off.
// Past occurrences (and the RSVP history already given) are left untouched.
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const meetingId = String(body.meeting_id || '').trim();
    const reason = String(body.reason || '').trim();
    if (!meetingId) return Response.json({ error: 'meeting_id is required' }, { status: 400 });

    const meeting = await base44.asServiceRole.entities.CalendarMeeting.get(meetingId)
      .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!meeting) return Response.json({ error: 'Meeting not found' }, { status: 404 });

    const organizerEmail = String(meeting.organizer_email || '').trim().toLowerCase();
    const callerEmail = String(user.email || '').trim().toLowerCase();
    if (callerEmail !== organizerEmail && user.role !== 'admin') {
      return Response.json({ error: 'Only the organizer can cancel this series' }, { status: 403 });
    }

    const seriesId = String(meeting.series_id || '').trim();
    const today = new Date().toISOString().slice(0, 10);

    let upcoming: any[] = [];
    if (seriesId) {
      const rows = await base44.asServiceRole.entities.CalendarMeeting
        .filter({ series_id: seriesId })
        .then((page: any) => (Array.isArray(page) ? page : page?.items || []))
        .catch(() => []);
      upcoming = rows
        .filter((m: any) => String(m.meeting_date || '') >= today)
        .sort((a: any, b: any) => String(a.meeting_date).localeCompare(String(b.meeting_date)));
    } else if (String(meeting.meeting_date || '') >= today) {
      upcoming = [meeting];
    }

    if (!upcoming.length) {
      return Response.json({ cancelled: 0, sent: 0, failed: 0, dates: [] });
    }

    const recipients = Array.from(new Set(
      upcoming
        .flatMap((m: any) => (Array.isArray(m.invitee_emails) ? m.invitee_emails : []))
        .map((e: any) => String(e || '').trim().toLowerCase())
        .filter((e: string) => EMAIL_RE.test(e) && e !== organizerEmail),
    ));

    let delivery: any[] = [];
    if (recipients.length) {
      const apiKey = Deno.env.get('RESEND_API_KEY');
      if (!apiKey) return Response.json({ error: 'Email service is not configured' }, { status: 500 });
      delivery = await deliverSeriesCancellationEmails(apiKey, recipients, upcoming, reason);
    }

    const ids = upcoming.map((m: any) => m.id);
    for (const id of ids) {
      await base44.asServiceRole.entities.MeetingRsvp.deleteMany({ meeting_id: id }).catch(() => null);
    }
    // Only the upcoming occurrences go; meetings that already happened stay.
    for (const id of ids) {
      await base44.asServiceRole.entities.CalendarMeeting.delete(id).catch(() => null);
    }

    const sentCount = delivery.filter((d) => d.status === 'sent').length;
    const failedCount = delivery.length - sentCount;

    try {
      await base44.asServiceRole.entities.EmailLog.create({
        type: 'general',
        recipient_email: recipients.join(', ').slice(0, 500),
        recipients: recipients.join(', ').slice(0, 500),
        subject: `Meeting series cancelled: ${meeting.title}`,
        sent_by_email: user.email || 'system',
        status: failedCount === 0 ? 'success' : sentCount > 0 ? 'partial' : 'failed',
        details: `virtual_meeting_series_cancelled|series_id=${seriesId}|meetings=${ids.length}|sent=${sentCount}|failed=${failedCount}`,
      });
    } catch (_) {
      // logging is best-effort
    }

    return Response.json({
      cancelled: ids.length,
      sent: sentCount,
      failed: failedCount,
      dates: upcoming.map((m: any) => m.meeting_date),
      cancelled_label: upcoming.map((m: any) => longDate(m.meeting_date)),
    });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}