import { createClientFromRequest } from 'npm:@base44/sdk@0.8.43';
import { EMAIL_RE, longDate, deliverMeetingEmails } from '../../shared/meetingInvites.ts';
import { ensureMeetingRsvps } from '../../shared/meetingRsvp.ts';

// Emails everyone invited to a meeting that its date moved, from the same
// template as the original invite (previous date struck, new date highlighted).
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const meetingId = String(body.meeting_id || '').trim();
    const previousDate = String(body.previous_date || '').slice(0, 10);
    if (!meetingId) return Response.json({ error: 'meeting_id is required' }, { status: 400 });

    const meeting = await base44.entities.CalendarMeeting.get(meetingId)
      .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!meeting) return Response.json({ error: 'Meeting not found' }, { status: 404 });
    if (!previousDate || previousDate === meeting.meeting_date) {
      return Response.json({ meeting, delivery: [], sent: 0, failed: 0, skipped: 'date unchanged' });
    }

    const organizerEmail = (meeting.organizer_email || user.email || '').trim().toLowerCase();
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

    // Same RSVP tokens as the original invite — responses already given stay, and
    // the new date can be answered straight from this email.
    const rsvpTokens = await ensureMeetingRsvps(base44, meeting);
    const delivery = await deliverMeetingEmails(apiKey, invitees, meeting, previousDate, rsvpTokens);
    const sentCount = delivery.filter((d) => d.status === 'sent').length;
    const failedCount = delivery.length - sentCount;
    const errors = delivery.filter((d) => d.status === 'failed')
      .map((d) => `${d.email}: ${d.error || 'failed'}`).join('; ');

    const updated = await base44.entities.CalendarMeeting.update(meeting.id, {
      invite_status: failedCount === 0 ? 'Sent' : sentCount > 0 ? 'Partial' : 'Failed',
      invite_sent_at: new Date().toISOString(),
      invite_error: errors ? errors.slice(0, 500) : '',
    }).catch(() => meeting);

    try {
      await base44.entities.EmailLog.create({
        type: 'general',
        recipient_email: invitees.join(', ').slice(0, 500),
        recipients: invitees.join(', ').slice(0, 500),
        subject: `Meeting moved: ${meeting.title} (${longDate(previousDate)} → ${longDate(meeting.meeting_date)})`,
        sent_by_email: user.email || 'system',
        status: sentCount > 0 ? 'success' : 'failed',
        details: `virtual_meeting_rescheduled|meeting_id=${meeting.id}|sent=${sentCount}|failed=${failedCount}`,
        error_details: errors ? errors.slice(0, 400) : undefined,
      });
    } catch (_) {
      // logging is best-effort
    }

    return Response.json({ meeting: updated, delivery, sent: sentCount, failed: failedCount });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}