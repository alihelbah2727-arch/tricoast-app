import { createClientFromRequest } from 'npm:@base44/sdk@0.8.43';
import { EMAIL_RE, longDate, deliverCancellationEmails } from '../../shared/meetingInvites.ts';

// Emails everyone invited to a meeting that it has been cancelled. Called right
// before the meeting record is deleted, so the invitee list is still available.
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const meetingId = String(body.meeting_id || '').trim();
    const reason = String(body.reason || '').trim();
    if (!meetingId) return Response.json({ error: 'meeting_id is required' }, { status: 400 });

    const meeting = await base44.entities.CalendarMeeting.get(meetingId)
      .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!meeting) return Response.json({ error: 'Meeting not found' }, { status: 404 });

    // Only the organizer or an admin may cancel a meeting's invitation.
    const organizerEmail = (meeting.organizer_email || '').trim().toLowerCase();
    const callerEmail = (user.email || '').trim().toLowerCase();
    if (callerEmail !== organizerEmail && user.role !== 'admin') {
      return Response.json({ error: 'Only the organizer or an admin can cancel this meeting' }, { status: 403 });
    }

    const invitees = Array.from(new Set(
      (Array.isArray(meeting.invitee_emails) ? meeting.invitee_emails : [])
        .map((e: any) => String(e || '').trim().toLowerCase())
        .filter((e: string) => EMAIL_RE.test(e) && e !== organizerEmail),
    ));
    if (!invitees.length) {
      return Response.json({ meeting, delivery: [], sent: 0, failed: 0 });
    }

    const apiKey = Deno.env.get('RESEND_API_KEY');
    if (!apiKey) {
      return Response.json({ error: 'Email service is not configured' }, { status: 500 });
    }

    const delivery = await deliverCancellationEmails(apiKey, invitees, meeting, reason);
    const sentCount = delivery.filter((d) => d.status === 'sent').length;
    const failedCount = delivery.length - sentCount;
    const errors = delivery.filter((d) => d.status === 'failed')
      .map((d) => `${d.email}: ${d.error || 'failed'}`).join('; ');

    try {
      await base44.entities.EmailLog.create({
        type: 'general',
        recipient_email: invitees.join(', ').slice(0, 500),
        recipients: invitees.join(', ').slice(0, 500),
        subject: `Meeting cancelled: ${meeting.title} (${longDate(meeting.meeting_date)})`,
        sent_by_email: user.email || 'system',
        status: sentCount > 0 ? 'success' : 'failed',
        details: `virtual_meeting_cancelled|meeting_id=${meeting.id}|sent=${sentCount}|failed=${failedCount}`,
        error_details: errors ? errors.slice(0, 400) : undefined,
      });
    } catch (_) {
      // logging is best-effort
    }

    return Response.json({ delivery, sent: sentCount, failed: failedCount });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}