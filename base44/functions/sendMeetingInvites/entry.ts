import { createClientFromRequest } from 'npm:@base44/sdk@0.8.43';
import { EMAIL_RE, deliverMeetingEmails } from '../../shared/meetingInvites.ts';
import { ensureMeetingRsvps } from '../../shared/meetingRsvp.ts';

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const title = String(body.title || '').trim();
    const meetingDate = String(body.meeting_date || '').slice(0, 10);
    const startTime = String(body.start_time || '').trim();
    const endTime = String(body.end_time || '').trim();
    const description = String(body.description || '').trim();
    const rawInvitees = Array.isArray(body.invitee_emails) ? body.invitee_emails : [];

    if (!title) return Response.json({ error: 'Meeting title is required' }, { status: 400 });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(meetingDate)) {
      return Response.json({ error: 'A valid meeting date is required' }, { status: 400 });
    }

    const organizerEmail = (user.email || '').trim().toLowerCase();
    const invitees = Array.from(new Set(
      rawInvitees
        .map((e: any) => String(e || '').trim().toLowerCase())
        .filter((e: string) => EMAIL_RE.test(e) && e !== organizerEmail),
    ));

    // An ordinary event keeps every invitation field but gets no video link.
    const eventType = String(body.event_type || '') === 'Event' ? 'Event' : 'Virtual';
    const room = eventType === 'Virtual'
      ? `TriCoast-${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`
      : '';

    const meeting = await base44.entities.CalendarMeeting.create({
      title,
      description,
      meeting_date: meetingDate,
      start_time: startTime,
      end_time: endTime,
      event_type: eventType,
      meeting_link: room ? `https://meet.jit.si/${room}` : '',
      ...(room ? { meeting_provider: 'Jitsi Meet' } : {}),
      organizer_email: user.email || '',
      organizer_name: user.full_name || user.email || '',
      invitee_emails: invitees,
      invite_status: invitees.length ? 'Pending' : 'Sent',
    });

    if (!invitees.length) {
      return Response.json({ meeting, delivery: [] });
    }

    const apiKey = Deno.env.get('RESEND_API_KEY');
    if (!apiKey) {
      const failed = await base44.entities.CalendarMeeting.update(meeting.id, {
        invite_status: 'Failed',
        invite_error: 'Email service is not configured (RESEND_API_KEY missing).',
      }).catch(() => meeting);
      return Response.json({ meeting: failed, delivery: [], error: 'Email service is not configured' });
    }

    // Give every invitee their own RSVP token before the invitation goes out, so
    // each email carries Accept / Decline links that answer for that person only.
    const rsvpTokens = await ensureMeetingRsvps(base44, meeting);
    const delivery = await deliverMeetingEmails(apiKey, invitees, meeting, undefined, rsvpTokens);
    const sentCount = delivery.filter((d) => d.status === 'sent').length;
    const failedCount = delivery.length - sentCount;
    const status = failedCount === 0 ? 'Sent' : sentCount > 0 ? 'Partial' : 'Failed';
    const errors = delivery.filter((d) => d.status === 'failed').map((d) => `${d.email}: ${d.error || 'failed'}`).join('; ');

    const updated = await base44.entities.CalendarMeeting.update(meeting.id, {
      invite_status: status,
      invite_sent_at: new Date().toISOString(),
      invite_error: errors ? errors.slice(0, 500) : '',
    }).catch(() => meeting);

    try {
      await base44.entities.EmailLog.create({
        type: 'general',
        recipient_email: invitees.join(', ').slice(0, 500),
        recipients: invitees.join(', ').slice(0, 500),
        subject: `Meeting invite: ${title}`,
        sent_by_email: user.email || 'system',
        status: failedCount === 0 ? 'success' : sentCount > 0 ? 'partial' : 'failed',
        details: `virtual_meeting_invite|meeting_id=${meeting.id}|sent=${sentCount}|failed=${failedCount}`,
        error_details: errors ? errors.slice(0, 400) : undefined,
      });
    } catch (_) {
      // logging is best-effort
    }

    return Response.json({ meeting: updated, delivery });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}