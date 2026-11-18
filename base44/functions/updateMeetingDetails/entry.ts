import { createClientFromRequest } from 'npm:@base44/sdk@0.8.43';
import { EMAIL_RE, deliverMeetingEmails } from '../../shared/meetingInvites.ts';
import { ensureMeetingRsvps } from '../../shared/meetingRsvp.ts';

// Organizer edit of a virtual meeting. Details and the attendee list can change;
// only attendees newly added to the list are emailed, and existing RSVP tokens /
// responses are kept for everyone who stays. Removing someone drops their RSVP
// record so their old Accept / Decline link stops resolving.
export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const meetingId = String(body.meeting_id || '').trim();
    if (!meetingId) return Response.json({ error: 'meeting_id is required' }, { status: 400 });

    const meeting = await base44.asServiceRole.entities.CalendarMeeting.get(meetingId)
      .catch((e) => (e.status === 404 ? null : Promise.reject(e)));
    if (!meeting) return Response.json({ error: 'Meeting not found' }, { status: 404 });

    const organizerEmail = String(meeting.organizer_email || '').trim().toLowerCase();
    const userEmail = String(user.email || '').trim().toLowerCase();
    const canEdit = userEmail && (userEmail === organizerEmail || user.role === 'admin');
    if (!canEdit) return Response.json({ error: 'Only the organizer can edit this meeting' }, { status: 403 });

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

    const invitees = Array.from(new Set(
      rawInvitees
        .map((e: any) => String(e || '').trim().toLowerCase())
        .filter((e: string) => EMAIL_RE.test(e) && e !== organizerEmail),
    ));

    const previous = Array.from(new Set(
      (Array.isArray(meeting.invitee_emails) ? meeting.invitee_emails : [])
        .map((e: any) => String(e || '').trim().toLowerCase())
        .filter(Boolean),
    ));
    const added = invitees.filter((e) => !previous.includes(e));
    const removed = previous.filter((e) => !invitees.includes(e));

    let updated = await base44.asServiceRole.entities.CalendarMeeting.update(meetingId, {
      title,
      description,
      meeting_date: meetingDate,
      start_time: startTime,
      end_time: endTime,
      invitee_emails: invitees,
    });

    // Someone taken off the list no longer has a meeting to answer for.
    for (const email of removed) {
      await base44.asServiceRole.entities.MeetingRsvp
        .deleteMany({ meeting_id: meetingId, invitee_email: email })
        .catch(() => null);
    }

    if (!added.length) {
      return Response.json({ meeting: updated, added, removed, delivery: [] });
    }

    const apiKey = Deno.env.get('RESEND_API_KEY');
    if (!apiKey) {
      const flagged = await base44.asServiceRole.entities.CalendarMeeting.update(meetingId, {
        invite_status: 'Failed',
        invite_error: 'Email service is not configured (RESEND_API_KEY missing).',
      }).catch(() => updated);
      return Response.json({
        meeting: flagged,
        added,
        removed,
        delivery: [],
        error: 'Email service is not configured',
      });
    }

    // Existing tokens (and the responses given with them) are reused; only the
    // new invitees get a freshly issued token.
    const rsvpTokens = await ensureMeetingRsvps(base44, updated);
    const delivery = await deliverMeetingEmails(apiKey, added, updated, undefined, rsvpTokens);
    const sentCount = delivery.filter((d) => d.status === 'sent').length;
    const failedCount = delivery.length - sentCount;
    const status = failedCount === 0 ? 'Sent' : sentCount > 0 ? 'Partial' : 'Failed';
    const errors = delivery
      .filter((d) => d.status === 'failed')
      .map((d) => `${d.email}: ${d.error || 'failed'}`)
      .join('; ');

    updated = await base44.asServiceRole.entities.CalendarMeeting.update(meetingId, {
      invite_status: status,
      invite_sent_at: new Date().toISOString(),
      invite_error: errors ? errors.slice(0, 500) : '',
    }).catch(() => updated);

    try {
      await base44.asServiceRole.entities.EmailLog.create({
        type: 'general',
        recipient_email: added.join(', ').slice(0, 500),
        recipients: added.join(', ').slice(0, 500),
        subject: `Meeting updated: ${title}`,
        sent_by_email: user.email || 'system',
        status: failedCount === 0 ? 'success' : sentCount > 0 ? 'partial' : 'failed',
        details: `virtual_meeting_update|meeting_id=${meetingId}|sent=${sentCount}|failed=${failedCount}`,
        error_details: errors ? errors.slice(0, 400) : undefined,
      });
    } catch (_) {
      // logging is best-effort
    }

    return Response.json({ meeting: updated, added, removed, delivery });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
}